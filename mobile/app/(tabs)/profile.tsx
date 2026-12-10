import { useCallback, useState } from "react";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import { Button, EmptyState, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { ProfileView } from "../../src/features/profile/profile-view";
import { fetchOwnProfile, type FullProfile } from "../../src/features/profile/api";
import { PostCard, type PostCardPost } from "../../src/features/feed/post-card";
import { fetchPostsByAuthor } from "../../src/features/feed/api";

/** The member's own profile, with their real posts underneath. */
export default function MyProfile() {
  const session = useSession();
  const router = useRouter();
  const [data, setData] = useState<FullProfile | null>(null);
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    const [profile, authored] = await Promise.all([
      fetchOwnProfile(viewerId),
      fetchPostsByAuthor(viewerId, viewerId),
    ]);
    setData(profile);
    setPosts(authored);
    setLoading(false);
  }, [viewerId]);

  // Reloads when the member comes back from editing, so a saved change is never stale on screen.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading && !data) return <Loading label="Loading your profile" />;

  if (!data) {
    return (
      <Screen onRefresh={() => void load()}>
        <EmptyState title="Profile unavailable" body="We could not load your profile. Pull to try again." />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <ProfileView
        data={data}
        actions={
          <View style={styles.actions}>
            <Button
              label="Edit profile"
              variant="secondary"
              onPress={() => router.push("/profile/edit")}
              style={styles.grow}
            />
            <Button
              label="Saved"
              variant="quiet"
              haptic={false}
              onPress={() => router.push("/saved")}
            />
            <Button
              label="Settings"
              variant="quiet"
              haptic={false}
              onPress={() => router.push("/settings")}
            />
          </View>
        }
      />

      {/*
        The nudge to verify, shown only when there is no credential to show. It is phrased as an
        option, never as something the member is missing out on, and it says what the badge means
        so nobody reads it as a mark of trustworthiness.
      */}
      {data.badge && data.badge.credentials.length > 0 ? null : (
        <Panel>
          <Text variant="label" tone="heading">
            Verify your student status
          </Text>
          <Text variant="tiny" tone="muted">
            Optional, for current students at a Quebec university, CEGEP or college. A reviewer
            checks your evidence. It confirms student status only -- not a licence, a right to
            practise, or anything you post -- and Medyra works the same without it.
          </Text>
          <Button
            label="Learn about verification"
            variant="secondary"
            onPress={() => router.push("/verification")}
          />
        </Panel>
      )}

      <Text variant="heading" tone="heading">
        Your posts
      </Text>
      {posts.length === 0 ? (
        <EmptyState
          title="You haven't posted yet"
          body="Anything you share in the feed appears here."
          action={<Button label="Write a post" onPress={() => router.push("/compose")} />}
        />
      ) : (
        posts.map((post) => <PostCard key={post.id} post={post} viewerId={session.user.id} />)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: space.md, alignItems: "center" },
  grow: { flex: 1 },
});
