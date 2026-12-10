import { useCallback, useEffect, useState } from "react";
import { Redirect } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSession, signOut } from "../src/lib/session";
import { SafetyNotice } from "../src/components/safety-notice";
import { PostCard } from "../src/features/feed/post-card";
import { fetchFeed, POST_CATEGORIES, type FeedPost, type PostCategory } from "../src/features/feed/api";
import { color, radius, space, text } from "../src/theme";

/** Stands in for "no category filter" in `loadedFor`, which cannot be null twice over. */
const ALL = "all";

export default function Feed() {
  const session = useSession();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [category, setCategory] = useState<PostCategory | null>(null);
  /** Which filter the posts in state belong to, so "loading" is derived rather than set in an effect. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(
    async (chosen: PostCategory | null) => {
      if (!viewerId) return;
      const page = await fetchFeed({ category: chosen, viewerId });
      setPosts(page.posts);
      setCursor(page.nextCursor);
    },
    [viewerId],
  );

  useEffect(() => {
    if (!viewerId) return;
    let active = true;
    void fetchFeed({ category, viewerId }).then((page) => {
      if (!active) return;
      setPosts(page.posts);
      setCursor(page.nextCursor);
      setLoadedFor(category ?? ALL);
    });
    return () => {
      active = false;
    };
  }, [category, viewerId]);

  const loading = loadedFor !== (category ?? ALL);

  if (session.state === "signed-out") return <Redirect href="/sign-in" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;
  if (session.state === "loading" || !viewerId) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={color.maroon600} />
      </View>
    );
  }

  async function loadMore() {
    if (loadingMore || !cursor || !viewerId) return;
    setLoadingMore(true);
    const page = await fetchFeed({ cursor, category, viewerId });
    // Guard against a duplicate if a post arrived at the boundary between pages.
    setPosts((current) => {
      const seen = new Set(current.map((p) => p.id));
      return [...current, ...page.posts.filter((p) => !seen.has(p.id))];
    });
    setCursor(page.nextCursor);
    setLoadingMore(false);
  }

  const greetingName = session.profile.first_name ?? session.profile.username ?? "there";

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.listContent}
      data={posts}
      keyExtractor={(post) => post.id}
      renderItem={({ item }) => <PostCard post={item} viewerId={viewerId} />}
      ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={color.maroon600}
          onRefresh={async () => {
            setRefreshing(true);
            await load(category);
            setRefreshing(false);
          }}
        />
      }
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={text.title}>Hello, {greetingName}</Text>
          <SafetyNotice />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            <Chip label="All" active={category === null} onPress={() => setCategory(null)} />
            {POST_CATEGORIES.map((c) => (
              <Chip
                key={c.value}
                label={c.label}
                active={category === c.value}
                onPress={() => setCategory(c.value)}
              />
            ))}
          </ScrollView>
          <Text style={text.tiny}>
            Posting, commenting and your profile are not in the app yet — use the website for
            those.
          </Text>
        </View>
      }
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator color={color.maroon600} style={{ marginTop: space.xl }} />
        ) : (
          <View style={styles.empty}>
            <Text style={text.heading}>Nothing here yet</Text>
            <Text style={text.small}>
              {category
                ? "No posts in this category. Try All."
                : "When members post, their posts will appear here."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {loadingMore ? <ActivityIndicator color={color.maroon600} /> : null}
          <Pressable
            onPress={signOut}
            accessibilityRole="button"
            style={({ pressed }) => [styles.signOut, pressed && styles.signOutPressed]}
          >
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>
      }
    />
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.chip, active && styles.chipOn, pressed && styles.chipPressed]}
    >
      <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: color.canvas },
  listContent: { padding: space.lg, paddingBottom: space.xxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.canvas },
  header: { gap: space.md, marginBottom: space.lg },
  chips: { gap: space.sm, paddingVertical: space.xs },
  chip: {
    borderColor: color.border,
    borderWidth: 1,
    backgroundColor: color.surface,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  chipOn: { backgroundColor: color.maroon700, borderColor: color.maroon700 },
  chipPressed: { opacity: 0.8 },
  chipText: { ...text.small, fontWeight: "600", color: color.maroon800 },
  chipTextOn: { color: color.surface },
  empty: {
    alignItems: "center",
    gap: space.sm,
    padding: space.xl,
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  footer: { paddingTop: space.xl, gap: space.lg, alignItems: "center" },
  signOut: { paddingVertical: space.md, paddingHorizontal: space.xl, borderRadius: radius.md },
  signOutPressed: { backgroundColor: color.maroon50 },
  signOutText: { ...text.small, fontWeight: "700", color: color.maroon700 },
});
