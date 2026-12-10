import { useCallback, useEffect, useState } from "react";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Alert, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import { Button, EmptyState, ErrorNotice, Loading, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { isMuted, setMuted as saveMuted } from "../../src/features/safety/api";
import { ProfileView } from "../../src/features/profile/profile-view";
import { fetchProfileByUsername, fullName, type FullProfile } from "../../src/features/profile/api";
import { PostCard, type PostCardPost } from "../../src/features/feed/post-card";
import { fetchPostsByAuthor } from "../../src/features/feed/api";
import {
  blockMember,
  connectionWith,
  isFollowing,
  removeConnection,
  requestConnection,
  setFollowing,
  type ConnectionState,
} from "../../src/features/network/api";

/**
 * Another member's profile.
 *
 * "Not found" and "not visible to you" are deliberately the same screen. Telling them apart
 * would reveal that an account exists and has blocked the viewer, which is the one thing a block
 * must never disclose.
 */
export default function MemberProfile() {
  const session = useSession();
  const { username } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const [data, setData] = useState<FullProfile | null>(null);
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [connection, setConnection] = useState<ConnectionState>({ kind: "none" });
  const [following, setFollowingState] = useState(false);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId || !username) return;
    setLoading(true);
    const profile = await fetchProfileByUsername(username, viewerId);
    setData(profile);
    if (profile && !profile.isSelf) {
      const [state, follows, authored, mute] = await Promise.all([
        connectionWith(viewerId, profile.profile.id),
        isFollowing(viewerId, profile.profile.id),
        fetchPostsByAuthor(profile.profile.id, viewerId),
        isMuted(viewerId, profile.profile.id),
      ]);
      setConnection(state);
      setFollowingState(follows);
      setPosts(authored);
      setMuted(mute);
    } else if (profile) {
      setPosts(await fetchPostsByAuthor(profile.profile.id, viewerId));
    }
    setLoading(false);
  }, [username, viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading && !data) return <Loading label="Loading profile" />;

  if (!data) {
    return (
      <Screen>
        <EmptyState
          title="Profile not available"
          body="This member may not exist, or their profile is not visible to you."
        />
      </Screen>
    );
  }

  const me = session.user.id;
  const them = data.profile.id;
  const name = fullName(data.profile);

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <Screen onRefresh={() => void load()} refreshing={loading}>
        {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

        <ProfileView
          data={data}
          actions={
            data.isSelf ? null : (
              <View style={styles.actions}>
                {connection.kind === "none" ? (
                  <Button
                    label="Connect"
                    style={styles.grow}
                    onPress={async () => {
                      const result = await requestConnection(me, them);
                      if (result.ok) setConnection({ kind: "pending-sent" });
                      else setNotice(result.message);
                    }}
                  />
                ) : null}
                {connection.kind === "pending-sent" ? (
                  <Button
                    label="Request sent"
                    variant="secondary"
                    style={styles.grow}
                    onPress={async () => {
                      const result = await removeConnection(me, them);
                      if (result.ok) setConnection({ kind: "none" });
                      else setNotice(result.message);
                    }}
                  />
                ) : null}
                {connection.kind === "pending-received" ? (
                  <Button
                    label="Answer in Network"
                    variant="secondary"
                    style={styles.grow}
                    disabled
                  />
                ) : null}
                {connection.kind === "connected" ? (
                  <Button label="Connected" variant="secondary" style={styles.grow} disabled />
                ) : null}

                <Button
                  label={following ? "Following" : "Follow"}
                  variant={following ? "secondary" : "quiet"}
                  haptic={false}
                  onPress={async () => {
                    const next = !following;
                    setFollowingState(next);
                    const result = await setFollowing(me, them, next);
                    if (!result.ok) {
                      setFollowingState(!next);
                      setNotice(result.message);
                    }
                  }}
                />
              </View>
            )
          }
        />

        {/*
          Safety actions, in the order of how much they do: report (asks a person to look), mute
          (hides them from you), block (cuts the connection both ways). None of the three is ever
          announced to the other member.
        */}
        {data.isSelf ? null : (
          <>
            <Button
              label="Report this profile"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: "/report", params: { target: "profile", id: them } })
              }
            />
            <Button
              label={muted ? "Unmute this member" : "Mute this member"}
              variant="secondary"
              onPress={async () => {
                const next = !muted;
                const result = await saveMuted(me, them, next);
                if (!result.ok) {
                  setNotice(result.message);
                  return;
                }
                setMuted(next);
                setNotice(
                  next
                    ? "Muted. You no longer see their content. They are not told, and nothing else changes."
                    : "Unmuted.",
                );
              }}
            />
            <Button
              label="Block this member"
              variant="danger"
              onPress={() =>
                Alert.alert(
                  "Block this member?",
                  "They can no longer see your posts or contact you, and you no longer see theirs. Existing connections and follows between you are removed. They are not told.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Block",
                      style: "destructive",
                      onPress: () => {
                        void (async () => {
                          const result = await blockMember(me, them);
                          if (result.ok) {
                            setNotice(
                              "Blocked. They can no longer see your posts or contact you, and existing connections and follows between you are removed.",
                            );
                            await load();
                          } else setNotice(result.message);
                        })();
                      },
                    },
                  ],
                )
              }
            />
          </>
        )}

        <Text variant="heading" tone="heading">
          Posts
        </Text>
        {posts.length === 0 ? (
          <EmptyState title="No posts" body="This member has not posted in the main feed." />
        ) : (
          posts.map((post) => <PostCard key={post.id} post={post} viewerId={me} />)
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: space.md, alignItems: "center" },
  grow: { flex: 1 },
});
