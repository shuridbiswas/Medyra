import { useCallback, useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import {
  Button,
  ChipChoice,
  EmptyState,
  ErrorNotice,
  Loading,
  Screen,
  Text,
  TextField,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { MemberRow } from "../../src/features/network/member-row";
import { FIELDS } from "../../src/features/onboarding/options";
import {
  acceptConnection,
  incomingRequests,
  myConnections,
  removeConnection,
  requestConnection,
  searchMembers,
  type DirectoryMember,
  type PendingRequest,
} from "../../src/features/network/api";

type Tab = "discover" | "requests" | "connections";

/**
 * The network tab: the directory, requests waiting for an answer, and existing connections.
 *
 * Only members who chose to be listed appear in the directory (`directory_listed`), and members
 * the viewer has blocked are filtered out. Counts and lists come from rows every time; nothing is
 * cached, because a stale connection state is the kind of error that makes somebody send a
 * request twice.
 */
export default function Network() {
  const session = useSession();
  const [tab, setTab] = useState<Tab>("discover");
  const [q, setQ] = useState("");
  const [field, setField] = useState<string | null>(null);
  const [mentorsOnly, setMentorsOnly] = useState(false);
  const [members, setMembers] = useState<DirectoryMember[]>([]);
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [connections, setConnections] = useState<DirectoryMember[]>([]);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    if (tab === "discover") {
      const result = await searchMembers({ q, field, mentorsOnly, viewerId });
      setMembers(result.members);
    } else if (tab === "requests") {
      setRequests(await incomingRequests(viewerId));
    } else {
      setConnections(await myConnections(viewerId));
    }
    setLoading(false);
  }, [tab, q, field, mentorsOnly, viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  const me = session.user.id;

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Text variant="title" tone="heading">
        Your network
      </Text>

      <ChipChoice
        options={[
          { value: "discover", label: "Discover" },
          { value: "requests", label: `Requests${requests.length > 0 ? ` (${requests.length})` : ""}` },
          { value: "connections", label: "Connections" },
        ]}
        selected={[tab]}
        onSelect={(value) => setTab(value as Tab)}
        label="Network section"
      />

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}

      {tab === "discover" ? (
        <View style={styles.block}>
          <TextField
            label="Search members"
            value={q}
            onChangeText={setQ}
            placeholder="Name or username"
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => void load()}
          />
          <ChipChoice
            options={[{ value: "", label: "Every field" }, ...FIELDS]}
            selected={[field ?? ""]}
            onSelect={(value) => setField(value === "" ? null : value)}
            scroll
            label="Field"
          />
          <Button
            label={mentorsOnly ? "Showing members open to mentoring" : "Only members open to mentoring"}
            variant={mentorsOnly ? "primary" : "secondary"}
            onPress={() => setMentorsOnly((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: mentorsOnly }}
          />

          {loading ? (
            <Loading />
          ) : members.length === 0 ? (
            <EmptyState
              title="No members found"
              body="Try a different name, or clear the filters. Only members who chose to be listed appear here."
            />
          ) : (
            members.map((member) => (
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
            ))
          )}
        </View>
      ) : null}

      {tab === "requests" ? (
        <View style={styles.block}>
          {loading ? (
            <Loading />
          ) : requests.length === 0 ? (
            <EmptyState
              title="No requests"
              body="When somebody asks to connect with you, it will appear here."
            />
          ) : (
            requests.map((request) => (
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
                        const result = await removeConnection(me, request.member.id);
                        if (result.ok) await load();
                        else setNotice(result.message);
                      }}
                    />
                  </View>
                }
              />
            ))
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
            connections.map((member) => <MemberRow key={member.id} member={member} />)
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
