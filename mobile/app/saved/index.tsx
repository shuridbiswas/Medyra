import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useRouter } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import { Button, EmptyState, ErrorNotice, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { PostCard, type PostCardPost } from "../../src/features/feed/post-card";
import { setLiked, setSaved } from "../../src/features/feed/api";
import { withBadges } from "../../src/features/verification/api";
import { fetchSaved } from "../../src/features/saved/api";

const WEB = "https://medyra.ca";

/**
 * Everything the member has saved.
 *
 * Unsaving from here removes the row and the card at once, because that is what the member asked
 * for; the list is theirs alone, so there is nothing for anybody else to see go stale.
 *
 * Two honest counts rather than silent gaps: items of a type this app has no screen for (saved
 * forum questions and answers), and saved posts that are no longer visible -- deleted, or in a
 * private community the member has since left.
 */
export default function Saved() {
  const session = useSession();
  const router = useRouter();
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [elsewhere, setElsewhere] = useState(0);
  const [missing, setMissing] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const list = await fetchSaved(viewerId);
    const badged = await withBadges(list.posts.map((p) => p.author));
    const byId = new Map(badged.map((a) => [a.id, a]));
    setPosts(
      list.posts.map((p) => ({
        ...p,
        saved: true,
        badge: byId.get(p.author.id)?.badge ?? null,
      })),
    );
    setElsewhere(list.elsewhere);
    setMissing(list.missing);
    setLoading(false);
  }, [viewerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  const me = viewerId;

  async function unsave(post: PostCardPost) {
    const removed = posts;
    setPosts((previous) => previous.filter((p) => p.id !== post.id));
    const result = await setSaved(post.id, false, me);
    if (!result.ok) {
      setPosts(removed);
      setNotice(result.message);
    }
  }

  async function like(post: PostCardPost) {
    const next = !post.likedByViewer;
    setPosts((previous) =>
      previous.map((p) =>
        p.id === post.id
          ? { ...p, likedByViewer: next, likeCount: p.likeCount + (next ? 1 : -1) }
          : p,
      ),
    );
    const result = await setLiked(post.id, next, me);
    if (!result.ok) {
      setPosts((previous) => previous.map((p) => (p.id === post.id ? post : p)));
      setNotice(result.message);
    }
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Stack.Screen options={{ title: "Saved" }} />
      <Text variant="title" tone="heading">
        Saved
      </Text>
      <Text variant="small" tone="muted">
        Only you can see what you have saved. Nobody is told, and there is no count of how many
        times something has been saved.
      </Text>

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

      {loading ? (
        <Loading />
      ) : posts.length === 0 && elsewhere === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          body="Tap the bookmark on a post to keep it here."
          action={<Button label="Go to the feed" onPress={() => router.push("/")} />}
        />
      ) : (
        <View style={styles.list}>
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              viewerId={me}
              onToggleLike={like}
              onToggleSave={unsave}
            />
          ))}
        </View>
      )}

      {elsewhere > 0 ? (
        <Panel>
          <Text variant="small" tone="muted">
            {elsewhere === 1
              ? "You also have 1 saved forum question or answer."
              : `You also have ${elsewhere} saved forum questions and answers.`}{" "}
            The forum has no screen in this app yet.
          </Text>
          <Button
            label="Open saved items on the website"
            variant="secondary"
            onPress={() => void Linking.openURL(`${WEB}/saved`)}
          />
        </Panel>
      ) : null}

      {missing > 0 ? (
        <Text variant="tiny" tone="muted">
          {missing === 1
            ? "1 saved post is no longer available."
            : `${missing} saved posts are no longer available.`}{" "}
          A post can be deleted by its author, or be in a community you have left.
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
});
