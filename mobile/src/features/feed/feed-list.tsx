import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useTheme } from "../../theme";
import { EmptyState, ErrorNotice, Text } from "../../components/ui";
import { SafetyNotice } from "../../components/safety-notice";
import { withBadges } from "../verification/api";
import { PostCard, type PostCardPost } from "./post-card";
import {
  deletePost,
  fetchFeed,
  savedPostIds,
  setLiked,
  setSaved,
  type PostCategory,
} from "./api";
import { feedRevision, subscribeToFeed } from "./revision";

type Status = "first-load" | "ready" | "failed";

/**
 * The feed itself: one keyset-paginated list, used by the home tab.
 *
 * Paging is `created_at desc, id desc` with the same opaque `"<created_at>|<id>"` cursor the web
 * uses, so the two platforms walk the list identically and a post cannot be skipped or repeated
 * when new ones arrive mid-scroll.
 *
 * Likes and saves are optimistic: a phone round trip is long enough that waiting for it feels
 * broken. Every failure rolls the row back and shows the server's number -- the count on screen
 * is never this app's opinion.
 */
export function FeedList({
  viewerId,
  category,
  header,
}: {
  viewerId: string;
  category: PostCategory | null;
  header?: React.ReactElement;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("first-load");
  const [refreshing, setRefreshing] = useState(false);
  /*
    Home is the one screen with no native header (`headerShown: false`), so nothing else reserves
    the status bar for it and the list would start at the very top of the display -- under the
    clock and, on these phones, under the Dynamic Island. That was survivable while the top row
    held an avatar and a greeting. It is not now that the bell is up there: a button under the
    island is a button that cannot be tapped.
  */
  const insets = useSafeAreaInsets();
  const [loadingMore, setLoadingMore] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const decorate = useCallback(
    async (page: PostCardPost[]): Promise<PostCardPost[]> => {
      const [saved, badged] = await Promise.all([
        savedPostIds(page.map((p) => p.id), viewerId),
        withBadges(page.map((p) => ({ id: p.author.id }))),
      ]);
      const badges = new Map(badged.map((b) => [b.id, b.badge]));
      return page.map((p) => ({
        ...p,
        saved: saved.has(p.id),
        badge: badges.get(p.author.id) ?? null,
      }));
    },
    [viewerId],
  );

  const load = useCallback(
    async (mode: "first" | "refresh") => {
      if (mode === "refresh") setRefreshing(true);
      const page = await fetchFeed({ viewerId, category, cursor: null });
      const decorated = await decorate(page.posts);
      setPosts(decorated);
      setCursor(page.nextCursor);
      // An empty first page is a real answer, not a failure: a new project has no posts.
      setStatus("ready");
      setRefreshing(false);
    },
    [viewerId, category, decorate],
  );

  // Re-read when something has written a post. See `revision.ts` for why this is a signal
  // rather than a reload on focus.
  const revision = useSyncExternalStore(subscribeToFeed, feedRevision, feedRevision);

  useEffect(() => {
    setStatus("first-load");
    void load("first");
  }, [load, revision]);

  async function loadMore() {
    if (loadingMore || cursor === null) return;
    setLoadingMore(true);
    const page = await fetchFeed({ viewerId, category, cursor });
    const decorated = await decorate(page.posts);
    // Guards against a duplicate if a post moved between pages.
    setPosts((previous) => {
      const seen = new Set(previous.map((p) => p.id));
      return [...previous, ...decorated.filter((p) => !seen.has(p.id))];
    });
    setCursor(page.nextCursor);
    setLoadingMore(false);
  }

  const patch = (id: string, change: Partial<PostCardPost>) =>
    setPosts((previous) => previous.map((p) => (p.id === id ? { ...p, ...change } : p)));

  async function toggleLike(post: PostCardPost) {
    const next = !post.likedByViewer;
    patch(post.id, { likedByViewer: next, likeCount: post.likeCount + (next ? 1 : -1) });
    const result = await setLiked(post.id, next, viewerId);
    if (!result.ok) {
      patch(post.id, { likedByViewer: post.likedByViewer, likeCount: post.likeCount });
      setNotice(result.message);
    }
  }

  async function toggleSave(post: PostCardPost) {
    const next = !post.saved;
    patch(post.id, { saved: next });
    const result = await setSaved(post.id, next, viewerId);
    if (!result.ok) {
      patch(post.id, { saved: post.saved });
      setNotice(result.message);
    }
  }

  /**
   * Deleting a post also removes its comments, likes, saves and notifications by trigger, and
   * none of that comes back -- so it asks first. One accidental tap on a phone should not be
   * able to take a thread down.
   */
  function remove(post: PostCardPost) {
    Alert.alert("Delete this post?", "Its comments and likes go with it. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deletePost(post.id, viewerId).then((result) => {
            if (result.ok) setPosts((previous) => previous.filter((p) => p.id !== post.id));
            else setNotice(result.message);
          });
        },
      },
    ]);
  }

  if (status === "first-load") {
    return (
      <View style={styles.center}>
        {header}
        <ActivityIndicator color={theme.color.accent} />
      </View>
    );
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(post) => post.id}
      contentContainerStyle={[styles.list, { paddingTop: insets.top + space.lg }]}
      refreshing={refreshing}
      onRefresh={() => void load("refresh")}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}
        </View>
      }
      renderItem={({ item }) => (
        <PostCard
          post={item}
          viewerId={viewerId}
          onToggleLike={toggleLike}
          onToggleSave={toggleSave}
          onEdit={(post) => router.push({ pathname: "/compose", params: { id: post.id } })}
          onDelete={remove}
        />
      )}
      ListEmptyComponent={
        <EmptyState
          title={category ? "Nothing here yet" : "The feed is quiet"}
          body={
            category
              ? "No posts in this category yet. Try another, or start the conversation yourself."
              : "Be the first to post. Share a question, something you learned, or a milestone."
          }
        />
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {loadingMore ? <ActivityIndicator color={theme.color.accent} /> : null}
          {cursor === null && posts.length > 0 ? (
            <Text variant="tiny" tone="muted" center>
              That's everything for now.
            </Text>
          ) : null}
          <SafetyNotice compact />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, gap: space.md, paddingBottom: space.xxxl },
  header: { gap: space.md },
  center: { flex: 1, padding: space.lg, gap: space.xl },
  footer: { paddingTop: space.lg, gap: space.lg },
});
