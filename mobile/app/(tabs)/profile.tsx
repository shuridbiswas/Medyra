import { useCallback, useState } from "react";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import {
  Button,
  EmptyState,
  Loading,
  Panel,
  Screen,
  SettingsGroup,
  SettingsRow,
  SETTINGS_ICONS,
  NETWORK_ICONS,
  COMMUNITY_ICONS,
  Text,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { ProfileView } from "../../src/features/profile/profile-view";
import { fetchOwnProfile, type FullProfile } from "../../src/features/profile/api";
import { PostCard, type PostCardPost } from "../../src/features/feed/post-card";
import { fetchPostsByAuthor } from "../../src/features/feed/api";
import { listCommunities, type Community } from "../../src/features/communities/api";
import { myConnections, type DirectoryMember } from "../../src/features/network/api";

/** Messaging and mentorship are on the website only; this app does not have those screens. */
const WEB = "https://medyra.ca";

/**
 * The member's own profile: who they are, then everything that is theirs -- the communities they
 * joined, the people they are connected to, and their own posts.
 *
 * Two of those live on the website and not here, and the rows say so rather than pretending:
 * messaging and mentorship have no screens in this app. The mentoring row counts connections who
 * ticked the self-reported flag, which is not a credential and is worded so nobody reads it as
 * one.
 */
export default function MyProfile() {
  const session = useSession();
  const router = useRouter();
  const [data, setData] = useState<FullProfile | null>(null);
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [connections, setConnections] = useState<DirectoryMember[]>([]);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    const [profile, authored, mine, linked] = await Promise.all([
      fetchOwnProfile(viewerId),
      fetchPostsByAuthor(viewerId, viewerId),
      listCommunities({ viewerId, scope: "mine" }),
      myConnections(viewerId),
    ]);
    setData(profile);
    setPosts(authored);
    setCommunities(mine.items);
    setConnections(linked);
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

  // Self-reported, and said as such on the row: nothing here checks that anyone can mentor.
  const mentoringConnections = connections.filter((m) => m.open_to_mentor).length;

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
              label="Settings"
              variant="quiet"
              haptic={false}
              onPress={() => router.push("/settings")}
            />
          </View>
        }
      />

      <SettingsGroup title="Yours">
        <SettingsRow
          leading={COMMUNITY_ICONS.community}
          label="Communities"
          value={communities.length === 0 ? "None yet" : String(communities.length)}
          navigates
          onPress={() => router.push("/communities")}
        />
        <SettingsRow
          leading={NETWORK_ICONS.connections}
          label="Connections"
          value={connections.length === 0 ? "None yet" : String(connections.length)}
          navigates
          onPress={() => router.push("/network")}
        />
        <SettingsRow
          leading={SETTINGS_ICONS.saved}
          label="Saved"
          detail="Posts you kept to read again"
          navigates
          onPress={() => router.push("/saved")}
        />
      </SettingsGroup>

      <SettingsGroup
        title="On the website"
        footer="Messaging and mentorship do not have screens in this app yet. These open medyra.ca in your browser, where you are signed in separately."
      >
        <SettingsRow
          leading={NETWORK_ICONS.messages}
          label="Messages"
          external
          onPress={() => void Linking.openURL(`${WEB}/messages`)}
        />
        <SettingsRow
          leading={NETWORK_ICONS.mentorship}
          label="Mentorship"
          detail={
            mentoringConnections === 0
              ? "Find a mentor, or offer to mentor"
              : mentoringConnections === 1
                ? "1 of your connections says they are open to mentoring"
                : `${mentoringConnections} of your connections say they are open to mentoring`
          }
          external
          onPress={() => void Linking.openURL(`${WEB}/mentorship`)}
        />
      </SettingsGroup>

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
            checks your evidence. It confirms student status only — not a licence, a right to
            practise, or anything you post — and Medyra works the same without it.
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
