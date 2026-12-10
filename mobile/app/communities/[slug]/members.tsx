import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../../../src/theme";
import { Button, EmptyState, Loading, Panel, Screen, Text } from "../../../src/components/ui";
import { useSession } from "../../../src/lib/session";
import { MemberRow } from "../../../src/features/network/member-row";
import { ROLE_LABEL } from "../../../src/features/communities/options";
import {
  fetchCommunity,
  fetchCommunityMembers,
  type Community,
  type CommunityMemberEntry,
} from "../../../src/features/communities/api";

/**
 * A community's members.
 *
 * Reachable only for a community the viewer belongs to, or a public one. For a private community
 * they are not in, this says so rather than showing an empty list -- row level security would
 * return nothing, and an empty list reads as "it has no members".
 *
 * Roles are shown because they say who to ask; changing one is a moderator action and lives on
 * the website.
 */
export default function CommunityMembers() {
  const session = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = params.slug;

  const [community, setCommunity] = useState<Community | null>(null);
  const [entries, setEntries] = useState<CommunityMemberEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId || !slug) return;
    const found = await fetchCommunity(viewerId, slug);
    setCommunity(found);
    if (found && (found.visibility === "public" || found.role !== null)) {
      setEntries(await fetchCommunityMembers(found.id));
    } else {
      setEntries([]);
    }
    setLoading(false);
  }, [viewerId, slug]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Loading members" />;

  if (!community) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Members" }} />
        <EmptyState
          title="Community not found"
          body="It may have been closed, or the link may be wrong."
          action={<Button label="All communities" onPress={() => router.replace("/communities")} />}
        />
      </Screen>
    );
  }

  const hidden = community.visibility === "private" && community.role === null;

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Stack.Screen options={{ title: "Members" }} />
      <Text variant="title" tone="heading">
        {community.name}
      </Text>

      {hidden ? (
        <Panel>
          <Text variant="label" tone="heading">
            Members only
          </Text>
          <Text variant="small" tone="muted">
            The member list of a private community is visible to its members.
          </Text>
        </Panel>
      ) : entries.length === 0 ? (
        <EmptyState title="No members to show" body="Pull down to try again." />
      ) : (
        <View style={styles.list}>
          {entries.map((entry) => (
            <View key={entry.member.id} style={styles.entry}>
              <Text variant="tiny" tone="muted">
                {ROLE_LABEL[entry.role] ?? "Member"} · joined {entry.joined_at.slice(0, 10)}
              </Text>
              <MemberRow member={entry.member} />
            </View>
          ))}
          <Text variant="tiny" tone="muted">
            Changing a role, removing a member or banning someone is done on the website.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  entry: { gap: space.xs },
});
