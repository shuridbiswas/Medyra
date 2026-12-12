import { useCallback, useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import {
  Button,
  ChipChoice,
  EmptyState,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  Segmented,
  SettingsGroup,
  SettingsRow,
  Text,
  TextField,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { MemberRow } from "../../src/features/network/member-row";
import { FIELDS } from "../../src/features/onboarding/options";
import { listCommunities, type Community } from "../../src/features/communities/api";
import {
  MEMBER_GROUPS,
  MENTORSHIP_FILTERS,
  type MemberGroup,
  type MentorshipFilter,
} from "../../src/features/network/options";
import {
  DIRECTORY_PAGE_SIZE,
  acceptConnection,
  dropRequest,
  incomingRequests,
  myConnections,
  requestConnection,
  searchMembers,
  sentRequests,
  suggestedMembers,
  type DirectoryMember,
  type PendingRequest,
} from "../../src/features/network/api";

type Tab = "discover" | "requests" | "connections";

/**
 * The network tab: the directory with filters, requests in both directions, and existing
 * connections.
 *
 * Only members who chose to be listed appear in the directory (`directory_listed`), and members
 * the viewer has blocked are filtered out of it. Counts and lists come from rows every time;
 * nothing is cached, because a stale connection state is the kind of error that makes somebody
 * send a request twice.
 *
 * The mentorship filters read self-reported flags. The panel under them says so -- nothing in
 * Medyra verifies that someone is able to mentor, and a filter that looks like a credential
 * would be a lie by layout.
 *
 * With nothing typed and no filter set, an empty directory page is a waste of a screen, so it
 * shows suggestions instead: members in the same field and communities open to join. Both are
 * real rows read under the same policies -- see `suggestedMembers` for what is and is not
 * inferred -- and either may legitimately come back empty.
 */
export default function Network() {
  const session = useSession();
  const [tab, setTab] = useState<Tab>("discover");

  const [q, setQ] = useState("");
  const [field, setField] = useState<string | null>(null);
  const [group, setGroup] = useState<MemberGroup | null>(null);
  const [mentorship, setMentorship] = useState<MentorshipFilter | null>(null);

  const [members, setMembers] = useState<DirectoryMember[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);

  const [incoming, setIncoming] = useState<PendingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<PendingRequest[]>([]);
  const [connections, setConnections] = useState<DirectoryMember[]>([]);

  const [suggestedPeople, setSuggestedPeople] = useState<DirectoryMember[]>([]);
  const [suggestedCommunities, setSuggestedCommunities] = useState<Community[]>([]);

  const [loading, setLoading] = useState(true);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;
  const router = useRouter();
  // "Browsing" is the state the tab opens in: nothing typed, no filter chosen.
  const browsing = q.trim().length === 0 && !field && !group && !mentorship;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    if (tab === "discover") {
      const result = await searchMembers({ q, field, group, mentorship, viewerId, page: 0 });
      setMembers(result.members);
      setTotal(result.total);
      setPage(0);
    } else if (tab === "requests") {
      const [inc, out] = await Promise.all([incomingRequests(viewerId), sentRequests(viewerId)]);
      setIncoming(inc);
      setOutgoing(out);
    } else {
      setConnections(await myConnections(viewerId));
    }
    setLoading(false);
  }, [tab, q, field, group, mentorship, viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!viewerId || tab !== "discover" || !browsing) return;
    let active = true;
    void Promise.all([
      suggestedMembers({ viewerId }),
      listCommunities({ viewerId }),
    ]).then(([people, communities]) => {
      if (!active) return;
      setSuggestedPeople(people);
      // Only ones they could actually join; a community they are already in is not a suggestion.
      setSuggestedCommunities(
        communities.items.filter((c) => c.role === null && !c.requestPending).slice(0, 5),
      );
    });
    return () => {
      active = false;
    };
  }, [viewerId, tab, browsing]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  const me = viewerId;

  async function loadMore() {
    const next = page + 1;
    setMore(true);
    const result = await searchMembers({ q, field, group, mentorship, viewerId: me, page: next });
    setMore(false);
    if (result.members.length === 0) return;
    setMembers((previous) => {
      const seen = new Set(previous.map((m) => m.id));
      return [...previous, ...result.members.filter((m) => !seen.has(m.id))];
    });
    setPage(next);
  }

  const pendingLabel = `Requests${incoming.length > 0 ? ` (${incoming.length})` : ""}`;

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Text variant="title" tone="heading">
        Your network
      </Text>

      <Segmented
        label="Part of your network"
        options={[
          { value: "discover", label: "Discover" },
          { value: "requests", label: pendingLabel },
          { value: "connections", label: "Connections" },
        ]}
        value={tab}
        onChange={(value) => setTab(value as Tab)}
      />

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

      {tab === "discover" ? (
        <View style={styles.block}>
          <TextField
            label="Search by name or username"
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ChipChoice
            label="Field"
            options={[{ value: "", label: "Every field" }, ...FIELDS]}
            selected={[field ?? ""]}
            onSelect={(value) => setField(value === "" ? null : value)}
          />
          <ChipChoice
            label="Member type"
            options={[
              { value: "", label: "Everyone" },
              ...MEMBER_GROUPS.map((g) => ({ value: g.value, label: g.label })),
            ]}
            selected={[group ?? ""]}
            onSelect={(value) => setGroup(value === "" ? null : (value as MemberGroup))}
          />
          <ChipChoice
            label="Mentorship"
            options={[
              { value: "", label: "Anyone" },
              ...MENTORSHIP_FILTERS.map((m) => ({ value: m.value, label: m.label })),
            ]}
            selected={[mentorship ?? ""]}
            onSelect={(value) =>
              setMentorship(value === "" ? null : (value as MentorshipFilter))
            }
          />
          {mentorship ? (
            <Panel>
              <Text variant="tiny" tone="muted">
                Mentorship interest is self-reported: members tick it themselves. Medyra does not
                verify experience, expertise or an employer, and nobody here is a clinical
                supervisor.
              </Text>
            </Panel>
          ) : null}

          {/*
            Suggestions sit above the directory while nothing is being searched for. They are
            left out entirely when either comes back empty rather than shown as an empty box:
            a member with no field set, or who is already in everything, should see the
            directory, not two headings explaining that there is nothing to say.
          */}
          {browsing && suggestedPeople.length > 0 ? (
            <SettingsGroup
              title="People you may know"
              footer="Members in the same field as you that you have not connected with yet."
            >
              {suggestedPeople.map((member) => (
                <SettingsRow
                  key={member.id}
                  label={[member.first_name, member.last_name].filter(Boolean).join(" ")}
                  {...(member.headline ? { detail: member.headline } : {})}
                  navigates
                  onPress={() => router.push(`/member/${member.username}`)}
                />
              ))}
            </SettingsGroup>
          ) : null}

          {browsing && suggestedCommunities.length > 0 ? (
            <SettingsGroup
              title="Communities to join"
              footer="Open to join, or to ask to join. Medyra does not moderate a community for it."
            >
              {suggestedCommunities.map((community) => (
                <SettingsRow
                  key={community.id}
                  label={community.name}
                  detail={
                    community.memberCount === null
                      ? "Private community"
                      : community.memberCount === 1
                        ? "1 member"
                        : `${community.memberCount} members`
                  }
                  navigates
                  onPress={() => router.push(`/communities/${community.slug}`)}
                />
              ))}
            </SettingsGroup>
          ) : null}

          {loading ? (
            <Loading />
          ) : members.length === 0 ? (
            <EmptyState
              title="No members found"
              body="Try a different name, or clear the filters. Only members who chose to be listed appear here."
            />
          ) : (
            <>
              <Text variant="tiny" tone="muted">
                {total === 1 ? "1 member" : `${total} members`}
              </Text>
              {members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  action={
                    <Button
                      label={sent.has(member.id) ? "Requested" : "Connect"}
                      variant="secondary"
                      disabled={sent.has(member.id)}
                      onPress={async () => {
                        const result = await requestConnection(me, member.id);
                        if (result.ok) setSent((previous) => new Set(previous).add(member.id));
                        else setNotice(result.message);
                      }}
                    />
                  }
                />
              ))}
              {members.length < total && members.length >= DIRECTORY_PAGE_SIZE ? (
                <Button
                  label="Show more"
                  variant="secondary"
                  block
                  busy={more}
                  onPress={loadMore}
                />
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {tab === "requests" ? (
        <View style={styles.block}>
          {loading ? (
            <Loading />
          ) : (
            <>
              <Text variant="heading" tone="heading">
                Waiting for you
              </Text>
              {incoming.length === 0 ? (
                <EmptyState
                  title="No requests"
                  body="When somebody asks to connect with you, it will appear here."
                />
              ) : (
                incoming.map((request) => (
                  <MemberRow
                    key={request.id}
                    member={request.member}
                    action={
                      <View style={styles.pair}>
                        <Button
                          label="Accept"
                          onPress={async () => {
                            const result = await acceptConnection(request.id, me);
                            if (result.ok) await load();
                            else setNotice(result.message);
                          }}
                        />
                        <Button
                          label="Decline"
                          variant="quiet"
                          haptic={false}
                          onPress={async () => {
                            const result = await dropRequest(request.id, me, "incoming");
                            if (result.ok) await load();
                            else setNotice(result.message);
                          }}
                        />
                      </View>
                    }
                  />
                ))
              )}

              <Text variant="heading" tone="heading">
                Sent by you
              </Text>
              {outgoing.length === 0 ? (
                <Text variant="small" tone="muted">
                  You have no requests waiting for an answer.
                </Text>
              ) : (
                outgoing.map((request) => (
                  <MemberRow
                    key={request.id}
                    member={request.member}
                    action={
                      <Button
                        label="Withdraw"
                        variant="quiet"
                        haptic={false}
                        onPress={async () => {
                          const result = await dropRequest(request.id, me, "sent");
                          if (result.ok) await load();
                          else setNotice(result.message);
                        }}
                      />
                    }
                  />
                ))
              )}
              <Text variant="tiny" tone="muted">
                Withdrawing removes the request. The other member is not told either way.
              </Text>
            </>
          )}
        </View>
      ) : null}

      {tab === "connections" ? (
        <View style={styles.block}>
          {loading ? (
            <Loading />
          ) : connections.length === 0 ? (
            <EmptyState
              title="No connections yet"
              body="Find people in Discover and send a request. A connection has to be accepted by both sides."
            />
          ) : (
            <>
              <Text variant="tiny" tone="muted">
                {connections.length === 1 ? "1 connection" : `${connections.length} connections`}
              </Text>
              {connections.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                />
              ))}
            </>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.md },
  pair: { gap: space.xs },
});
