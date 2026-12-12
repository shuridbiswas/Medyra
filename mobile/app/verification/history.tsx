import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { space, useTheme } from "../../src/theme";
import { Card, Chip, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { RelativeTime } from "../../src/components/relative-time";
import {
  fetchMyCredentials,
  fetchMyRequests,
  type Credential,
  type VerificationRequest,
} from "../../src/features/student-verification/api";
import { isOpen, type RequestStatus } from "../../src/features/student-verification/machine";
import {
  METHOD_LABEL,
  REASON_LABEL,
  STATUS_LABEL,
  parseLang,
  t,
  text,
  type Lang,
} from "../../src/features/student-verification/content";

/**
 * Every request the member has ever made, and every credential ever issued to them -- including
 * the expired and revoked ones.
 *
 * Showing the lapsed ones is deliberate. A member who was verified last term and is not now
 * should be able to see that plainly, with the date, rather than wonder where their badge went.
 */
export default function VerificationHistory() {
  const session = useSession();
  const params = useLocalSearchParams<{ lang?: string }>();
  const lang = parseLang(params.lang);

  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const [mine, held] = await Promise.all([
      fetchMyRequests(viewerId),
      fetchMyCredentials(viewerId),
    ]);
    setRequests(mine);
    setCredentials(held);
    setLoading(false);
  }, [viewerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Loading your history" />;

  return (
    <Screen>
      <Stack.Screen options={{ title: text(t.history, lang) }} />

      <Card>
        <Text variant="heading" tone="heading">
          {lang === "fr" ? "Demandes" : "Requests"}
        </Text>
        {requests.length === 0 ? (
          <Text variant="small" tone="muted">
            {text(t.noRequests, lang)}
          </Text>
        ) : (
          requests.map((r) => <RequestRow key={r.id} request={r} lang={lang} />)
        )}
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          {text(t.currentCredentials, lang)}
        </Text>
        {credentials.length === 0 ? (
          <Text variant="small" tone="muted">
            {text(t.noCredentials, lang)}
          </Text>
        ) : (
          credentials.map((c) => <CredentialRow key={c.id} credential={c} lang={lang} />)
        )}
      </Card>

      <Panel>
        <Text variant="tiny" tone="muted">
          {text(t.scopeNote, lang)}
        </Text>
      </Panel>
    </Screen>
  );
}

function RequestRow({ request, lang }: { request: VerificationRequest; lang: Lang }) {
  const router = useRouter();
  const theme = useTheme();
  const status = request.status as RequestStatus;
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/verification/request/[id]", params: { id: request.id, lang } })
      }
      accessibilityRole="button"
      accessibilityLabel={`${request.institution?.name ?? ""} — ${text(STATUS_LABEL[status], lang)}`}
      style={[styles.item, { borderColor: theme.color.border }]}
    >
      <View style={styles.grow}>
        <Text variant="bodyStrong">{request.institution?.name ?? ""}</Text>
        <Text variant="tiny" tone="muted">
          {text(METHOD_LABEL[request.method] ?? { en: request.method, fr: request.method }, lang)}
          {request.decision_reason_code && REASON_LABEL[request.decision_reason_code]
            ? ` · ${text(REASON_LABEL[request.decision_reason_code]!, lang)}`
            : ""}
        </Text>
        <RelativeTime iso={request.created_at} />
      </View>
      <Chip
        label={text(STATUS_LABEL[status], lang)}
        tone={isOpen(status) ? "brand" : "neutral"}
      />
    </Pressable>
  );
}

function CredentialRow({ credential, lang }: { credential: Credential; lang: Lang }) {
  const theme = useTheme();
  const dead = credential.revoked_at ?? credential.expired_at;
  const state = credential.revoked_at
    ? text(STATUS_LABEL.REVOKED, lang)
    : credential.expired_at
      ? text(STATUS_LABEL.EXPIRED, lang)
      : text(t.verified, lang);
  return (
    <View style={[styles.item, { borderColor: theme.color.border }]}>
      <View style={styles.grow}>
        <Text variant="bodyStrong">
          {text(
            METHOD_LABEL[credential.verification_method] ?? {
              en: credential.verification_method,
              fr: credential.verification_method,
            },
            lang,
          )}
        </Text>
        <Text variant="tiny" tone="muted">
          {text(t.lastVerified, lang)} {credential.verified_at.slice(0, 10)} ·{" "}
          {text(t.validUntil, lang)} {credential.expires_at.slice(0, 10)}
        </Text>
        {dead ? (
          <Text variant="tiny" tone="muted">
            {lang === "fr" ? "Terminé le" : "Ended"} {dead.slice(0, 10)}
            {credential.revocation_reason_code && REASON_LABEL[credential.revocation_reason_code]
              ? ` · ${text(REASON_LABEL[credential.revocation_reason_code]!, lang)}`
              : ""}
          </Text>
        ) : null}
      </View>
      <Chip label={state} tone={dead ? "neutral" : "brand"} />
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1, gap: 2 },
});
