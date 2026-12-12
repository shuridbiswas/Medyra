import { useCallback, useState } from "react";
import {
  Redirect,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { Alert, Linking, StyleSheet, View } from "react-native";
import { space } from "../../../src/theme";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  Text,
  TextField,
} from "../../../src/components/ui";
import { useSession } from "../../../src/lib/session";
import { SafetyNotice } from "../../../src/components/safety-notice";
import { PostCard, type PostCardPost } from "../../../src/features/feed/post-card";
import { setLiked, setSaved, savedPostIds } from "../../../src/features/feed/api";
import { withBadges } from "../../../src/features/verification/api";
import { ROLE_LABEL, VISIBILITY_HINT, kindLabel } from "../../../src/features/communities/options";
import {
  fetchAnnouncements,
  fetchCommunity,
  fetchCommunityPosts,
  joinCommunity,
  leaveCommunity,
  requestToJoin,
  withdrawRequest,
  type Announcement,
  type Community,
} from "../../../src/features/communities/api";

const WEB = "https://medyra.ca";

/**
 * One community.
 *
 * The screen has three shapes, and which one it shows is decided by data the viewer is already
 * allowed to see -- never by trying a read and seeing it fail:
 *
 * - **A member** sees the posts, the announcements, the composer and the way out.
 * - **An outsider at a public community** sees the posts, because they are readable, and a Join
 *   button that works immediately.
 * - **An outsider at a private community** sees the name, description and rules -- all readable
 *   by every member so a private community can be found -- and nothing else. Not an empty feed,
 *   which would imply there is nothing inside: a line saying posts, announcements and the member
 *   list are members-only.
 *
 * Every refusal to join is the same sentence. A ban is private to the community's moderators, and
 * a message that distinguished "banned" from "closed" would publish it.
 */
export default function CommunityScreen() {
  const session = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = params.slug;

  const [community, setCommunity] = useState<Community | null>(null);
  const [posts, setPosts] = useState<PostCardPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId || !slug) return;
    const found = await fetchCommunity(viewerId, slug);
    setCommunity(found);
    if (found) {
      const readable = found.visibility === "public" || found.role !== null;
      if (readable) {
        const [page, notes] = await Promise.all([
          fetchCommunityPosts({ communityId: found.id, viewerId }),
          found.role ? fetchAnnouncements(found.id) : Promise.resolve([]),
        ]);
        const [saved, badged] = await Promise.all([
          savedPostIds(page.posts.map((p) => p.id), viewerId),
          withBadges(page.posts.map((p) => p.author)),
        ]);
        const byId = new Map(badged.map((a) => [a.id, a]));
        setPosts(
          page.posts.map((p) => ({
            ...p,
            saved: saved.has(p.id),
            badge: byId.get(p.author.id)?.badge ?? null,
          })),
        );
        setCursor(page.nextCursor);
        setAnnouncements(notes);
      } else {
        setPosts([]);
        setCursor(null);
        setAnnouncements([]);
      }
    }
    setLoading(false);
  }, [viewerId, slug]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  if (loading) return <Loading label="Loading community" />;
  const me = viewerId;

  if (!community) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Community" }} />
        <EmptyState
          title="Community not found"
          body="It may have been closed, or the link may be wrong."
          action={<Button label="All communities" onPress={() => router.replace("/communities")} />}
        />
      </Screen>
    );
  }

  const isPrivate = community.visibility === "private";
  const isMember = community.role !== null;
  const canRead = !isPrivate || isMember;

  async function act(run: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setBusy(true);
    setNotice(null);
    const result = await run();
    setBusy(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setMessage("");
    await load();
  }

  function confirmLeave() {
    Alert.alert(
      "Leave this community?",
      isPrivate
        ? "You will lose access to its posts, announcements and member list, and you would need a moderator's approval to rejoin."
        : "You can join a public community again at any time.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: () => void act(() => leaveCommunity(me, community!.id)),
        },
      ],
    );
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

  async function save(post: PostCardPost) {
    const next = !post.saved;
    setPosts((previous) => previous.map((p) => (p.id === post.id ? { ...p, saved: next } : p)));
    const result = await setSaved(post.id, next, me);
    if (!result.ok) {
      setPosts((previous) => previous.map((p) => (p.id === post.id ? post : p)));
      setNotice(result.message);
    }
  }

  async function loadMore() {
    if (!cursor) return;
    setMore(true);
    const page = await fetchCommunityPosts({ communityId: community!.id, viewerId: me, cursor });
    setMore(false);
    const [saved, badged] = await Promise.all([
      savedPostIds(page.posts.map((p) => p.id), me),
      withBadges(page.posts.map((p) => p.author)),
    ]);
    const byId = new Map(badged.map((a) => [a.id, a]));
    setPosts((previous) => {
      const seen = new Set(previous.map((p) => p.id));
      return [
        ...previous,
        ...page.posts
          .filter((p) => !seen.has(p.id))
          .map((p) => ({
            ...p,
            saved: saved.has(p.id),
            badge: byId.get(p.author.id)?.badge ?? null,
          })),
      ];
    });
    setCursor(page.nextCursor);
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Stack.Screen options={{ title: community.name }} />

      <Card>
        <Text variant="title" tone="heading">
          {community.name}
        </Text>
        <View style={styles.chips}>
          <Chip label={kindLabel(community.kind)} />
          <Chip label={isPrivate ? "Private" : "Public"} />
          {community.role ? <Chip label={ROLE_LABEL[community.role] ?? "Member"} tone="brand" /> : null}
        </View>
        {community.description ? <Text variant="body">{community.description}</Text> : null}
        <Text variant="tiny" tone="muted">
          {community.memberCount === null
            ? "Members are visible to members only"
            : community.memberCount === 1
              ? "1 member"
              : `${community.memberCount} members`}
        </Text>
        <Text variant="tiny" tone="muted">
          {VISIBILITY_HINT[community.visibility] ?? ""}
        </Text>
      </Card>

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

      {/* Joining, asking, withdrawing, leaving. */}
      {!isMember ? (
        <Card>
          {isPrivate ? (
            community.requestPending ? (
              <>
                <Text variant="bodyStrong">Your request is waiting</Text>
                <Text variant="small" tone="muted">
                  A moderator decides. You are told when it is accepted; a decline is not
                  announced.
                </Text>
                <Button
                  label="Withdraw request"
                  variant="quiet"
                  haptic={false}
                  busy={busy}
                  onPress={() => void act(() => withdrawRequest(me, community.id))}
                />
              </>
            ) : (
              <>
                <Text variant="bodyStrong">Ask to join</Text>
                <TextField
                  label="Message to the moderators (optional)"
                  value={message}
                  onChangeText={setMessage}
                  multiline
                  maxLength={500}
                  hint="Only this community's moderators read it. Do not include patient information."
                />
                <Button
                  label="Ask to join"
                  block
                  busy={busy}
                  onPress={() => void act(() => requestToJoin(me, community.id, message))}
                />
              </>
            )
          ) : (
            <Button
              label="Join"
              block
              busy={busy}
              onPress={() => void act(() => joinCommunity(me, community.id))}
            />
          )}
        </Card>
      ) : null}

      {community.rules ? (
        <Card>
          <Text variant="heading" tone="heading">
            Rules
          </Text>
          <Text variant="small">{community.rules}</Text>
        </Card>
      ) : null}

      {isMember && announcements.length > 0 ? (
        <Card>
          <Text variant="heading" tone="heading">
            Announcements
          </Text>
          {announcements.map((note) => (
            <View key={note.id} style={styles.note}>
              <Text variant="bodyStrong">{note.title}</Text>
              <Text variant="small" tone="muted">
                {note.body}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {isMember ? (
        <Button
          label="Members"
          variant="secondary"
          block
          onPress={() =>
            router.push({ pathname: "/communities/[slug]/members", params: { slug: community.slug } })
          }
        />
      ) : null}

      {/* Posts, or an honest account of why there are none shown. */}
      {canRead ? (
        <View style={styles.list}>
          <Text variant="heading" tone="heading">
            Posts
          </Text>
          <SafetyNotice />
          {isMember ? (
            <Button
              label="Write a post here"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: "/compose", params: { community: community.id } })
              }
            />
          ) : null}
          {posts.length === 0 ? (
            <EmptyState
              title="No posts yet"
              body={
                isMember
                  ? "Be the first to write one."
                  : "Join to take part. You can read what is here either way."
              }
            />
          ) : (
            <>
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  viewerId={me}
                  onToggleLike={isMember ? like : undefined}
                  onToggleSave={save}
                />
              ))}
              {cursor ? (
                <Button
                  label="Show older posts"
                  variant="secondary"
                  block
                  busy={more}
                  onPress={loadMore}
                />
              ) : null}
            </>
          )}
        </View>
      ) : (
        <Panel>
          <Text variant="label" tone="heading">
            Members only
          </Text>
          <Text variant="small" tone="muted">
            The posts, announcements and member list of a private community are visible to its
            members. Nothing about what is inside is shown here, including how much there is.
          </Text>
        </Panel>
      )}

      {isMember && community.role !== "owner" ? (
        <Button label="Leave community" variant="danger" block busy={busy} onPress={confirmLeave} />
      ) : null}

      <Panel>
        <Text variant="tiny" tone="muted">
          {community.role === "owner" || community.role === "moderator"
            ? "Deciding who joins, setting roles, banning and removing posts are done on the website. The app does not carry moderator controls."
            : "Reporting a post or a community is on the website for now."}
        </Text>
        <Button
          label="Open this community on the website"
          variant="quiet"
          haptic={false}
          onPress={() => void Linking.openURL(`${WEB}/communities/${community.slug}`)}
        />
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  list: { gap: space.md },
  note: { gap: 2, paddingTop: space.xs },
});
