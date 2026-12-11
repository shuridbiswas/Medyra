import { useCallback, useEffect, useState } from "react";
import { Link, Redirect } from "expo-router";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { space, useTheme } from "../../src/theme";
import {
  Button,
  Card,
  Chip,
  ChipChoice,
  EmptyState,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  Segmented,
  Text,
  TextField,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import {
  COMMUNITY_KINDS,
  COMMUNITY_PAGE_SIZE,
  kindLabel,
  type CommunityKind,
} from "../../src/features/communities/options";
import { listCommunities, type Community } from "../../src/features/communities/api";

const WEB = "https://medyra.ca";

/**
 * Community discovery: everything a member can find, and the ones they belong to.
 *
 * A private community is listed -- its name, description and rules are readable by every member
 * so it can be found and asked about -- but its member count shows as hidden rather than as a
 * number, because the member rows are not visible and reporting zero would be false.
 *
 * Creating a community and all moderation are on the website. They are not hidden buttons here;
 * the screen says where they are, because a second implementation of a moderator's permissions is
 * a second thing that can be wrong about who may do what.
 */
export default function Communities() {
  const session = useSession();
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<CommunityKind | null>(null);
  const [items, setItems] = useState<Community[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    const result = await listCommunities({ viewerId, q, kind, scope, page: 0 });
    setItems(result.items);
    setTotal(result.total);
    setPage(0);
    setLoading(false);
  }, [viewerId, q, kind, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  const me = viewerId;

  async function loadMore() {
    const next = page + 1;
    setMore(true);
    const result = await listCommunities({ viewerId: me, q, kind, scope, page: next });
    setMore(false);
    if (result.items.length === 0) return;
    setItems((previous) => {
      const seen = new Set(previous.map((c) => c.id));
      return [...previous, ...result.items.filter((c) => !seen.has(c.id))];
    });
    setPage(next);
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Text variant="title" tone="heading">
        Communities
      </Text>

      <Segmented
        label="Which communities"
        options={[
          { value: "all", label: "Discover" },
          { value: "mine", label: "Yours" },
        ]}
        value={scope}
        onChange={(value) => setScope(value as "all" | "mine")}
      />

      <TextField
        label="Search communities"
        value={q}
        onChangeText={setQ}
        autoCapitalize="none"
      />
      <ChipChoice
        label="Kind"
        options={[
          { value: "", label: "Any kind" },
          ...COMMUNITY_KINDS.map((k) => ({ value: k.value, label: k.label })),
        ]}
        selected={[kind ?? ""]}
        onSelect={(value) => setKind(value === "" ? null : (value as CommunityKind))}
      />

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState
          title={scope === "mine" ? "You have not joined a community" : "No communities found"}
          body={
            scope === "mine"
              ? "Find one in Discover. A public community you can join straight away; a private one needs a moderator's approval."
              : "Try a different search, or clear the filters."
          }
        />
      ) : (
        <View style={styles.list}>
          <Text variant="tiny" tone="muted">
            {total === 1 ? "1 community" : `${total} communities`}
          </Text>
          {items.map((community) => (
            <CommunityCard key={community.id} community={community} />
          ))}
          {items.length < total && items.length >= COMMUNITY_PAGE_SIZE ? (
            <Button label="Show more" variant="secondary" block busy={more} onPress={loadMore} />
          ) : null}
        </View>
      )}

      <Panel>
        <Text variant="label" tone="heading">
          On the website
        </Text>
        <Text variant="tiny" tone="muted">
          Creating a community, deciding who joins a private one, setting roles and removing posts
          are done on the website. The forum -- questions and answers, with an anonymous option --
          has no screen in the app yet either.
        </Text>
        <Button
          label="Open communities on the website"
          variant="secondary"
          onPress={() => void Linking.openURL(`${WEB}/communities`)}
        />
      </Panel>

      <Panel>
        <Text variant="tiny" tone="muted">
          Automated moderation is not active on Medyra. Only student status at a Quebec institution
          can be verified, by a person, and no professional licence is verified at all. Community
          advice does not replace professional care, and peer support is not therapy or crisis
          intervention.
        </Text>
      </Panel>
    </Screen>
  );
}

function CommunityCard({ community }: { community: Community }) {
  const theme = useTheme();
  const isPrivate = community.visibility === "private";
  return (
    <Link href={`/communities/${community.slug}`} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={`${community.name}, open community`}>
        <Card>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" tone="heading" style={styles.grow} numberOfLines={2}>
              {community.name}
            </Text>
            {community.role ? <Chip label="Joined" tone="brand" /> : null}
            {community.requestPending && !community.role ? <Chip label="Requested" /> : null}
          </View>
          {community.description ? (
            <Text variant="small" tone="muted" numberOfLines={3}>
              {community.description}
            </Text>
          ) : null}
          <View style={styles.chips}>
            <Chip label={kindLabel(community.kind)} />
            <Chip label={isPrivate ? "Private" : "Public"} />
            {community.institution ? <Chip label={community.institution} /> : null}
          </View>
          <Text variant="tiny" style={{ color: theme.color.muted }}>
            {community.memberCount === null
              ? "Members are visible to members only"
              : community.memberCount === 1
                ? "1 member"
                : `${community.memberCount} members`}
          </Text>
        </Card>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
  grow: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
});
