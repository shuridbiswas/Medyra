import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { space, useTheme } from "../../src/theme";
import { Button, Card, Chip, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { VerificationChip } from "../../src/components/verification-chip";
import { getBadges, type MemberBadge } from "../../src/features/verification/api";
import {
  fetchMyCredentials,
  fetchMyRequests,
  type Credential,
  type VerificationRequest,
} from "../../src/features/student-verification/api";
import { isOpen, type RequestStatus } from "../../src/features/student-verification/machine";
import {
  NEXT_STEP,
  STATUS_LABEL,
  parseLang,
  t,
  text,
} from "../../src/features/student-verification/content";

/**
 * The introduction and status screen: what verification is, what it is not, where your open
 * request stands, and what you currently hold.
 *
 * The badge shown here comes from `verified_badges()` like everywhere else -- not from the
 * request's status. An `APPROVED` request whose credential has since expired or been revoked
 * shows "Not Verified", because that is the truth and the database decides it on every read.
 */
export default function VerificationHome() {
  const session = useSession();
  const router = useRouter();
  const theme = useTheme();
  const params = useLocalSearchParams<{ lang?: string }>();
  const lang = parseLang(params.lang);

  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [badge, setBadge] = useState<MemberBadge | null>(null);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const [mine, held, badges] = await Promise.all([
      fetchMyRequests(viewerId),
      fetchMyCredentials(viewerId),
      getBadges([viewerId]),
    ]);
    setRequests(mine);
    setCredentials(held);
    setBadge(badges.get(viewerId) ?? null);
    setLoading(false);
  }, [viewerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Loading verification" />;

  const open = requests.find((r) => isOpen(r.status as RequestStatus));
  const live = credentials.filter((c) => !c.revoked_at && !c.expired_at);
  const other = lang === "en" ? "fr" : "en";

  return (
    <Screen>
      <Stack.Screen options={{ title: text(t.title, lang) }} />

      <Card>
        <View style={styles.titleRow}>
          <Text variant="title" tone="heading" style={styles.grow}>
            {text(t.title, lang)}
          </Text>
          <Button
            label={other === "fr" ? "FR" : "EN"}
            variant="quiet"
            haptic={false}
            onPress={() => router.setParams({ lang: other })}
          />
        </View>
        <VerificationChip badge={badge} />
        <Text variant="small" tone="muted">
          {text(t.intro, lang)}
        </Text>
      </Card>

      {open ? (
        <Card>
          <Text variant="heading" tone="heading">
            {text(t.openRequest, lang)}
          </Text>
          <Chip label={text(STATUS_LABEL[open.status as RequestStatus], lang)} tone="brand" />
          <Text variant="small" tone="muted">
            {open.institution?.name ?? ""}
          </Text>
          {NEXT_STEP[open.status as RequestStatus] ? (
            <Text variant="body">{text(NEXT_STEP[open.status as RequestStatus]!, lang)}</Text>
          ) : null}
          <Button
            label={text(t.continueTo, lang)}
            block
            onPress={() =>
              router.push({ pathname: "/verification/request/[id]", params: { id: open.id, lang } })
            }
          />
        </Card>
      ) : (
        <Card>
          <Text variant="heading" tone="heading">
            {live.length > 0 ? text(t.renew, lang) : text(t.start, lang)}
          </Text>
          <Text variant="small" tone="muted">
            {live.length > 0 ? text(t.renewHelp, lang) : text(t.notStudentNote, lang)}
          </Text>
          <Button
            label={live.length > 0 ? text(t.renew, lang) : text(t.start, lang)}
            block
            onPress={() => router.push({ pathname: "/verification/start", params: { lang } })}
          />
        </Card>
      )}

      <Card>
        <Text variant="heading" tone="heading">
          {text(t.currentCredentials, lang)}
        </Text>
        {live.length === 0 ? (
          <Text variant="small" tone="muted">
            {text(t.noCredentials, lang)}
          </Text>
        ) : (
          live.map((c) => (
            <View key={c.id} style={styles.row}>
              <Text variant="bodyStrong">{text(t.validUntil, lang)}</Text>
              <Text variant="body" tone="muted">
                {c.expires_at.slice(0, 10)}
              </Text>
            </View>
          ))
        )}
        <Text variant="tiny" tone="muted">
          {text(t.scopeNote, lang)}
        </Text>
      </Card>

      <Button
        label={text(t.history, lang)}
        variant="secondary"
        block
        onPress={() => router.push({ pathname: "/verification/history", params: { lang } })}
      />

      <Panel>
        <Text variant="tiny" tone="muted">
          {lang === "fr"
            ? "La vérification est examinée par une personne. Rien n'est approuvé automatiquement, et Medyra ne vérifie pas le droit d'exercer."
            : "Verification is reviewed by a person. Nothing is approved automatically, and Medyra does not verify a right to practise."}
        </Text>
      </Panel>

      <Button
        label={
          lang === "fr" ? "Ouvrir la vérification sur le site web" : "Open verification on the website"
        }
        variant="quiet"
        haptic={false}
        onPress={() => void Linking.openURL(`https://medyra.ca/verification/student?lang=${lang}`)}
      />
      <Text variant="tiny" tone="muted" style={{ color: theme.color.muted }}>
        {lang === "fr"
          ? "L'étape du courriel scolaire n'existe que sur le site web, et elle n'est offerte pour aucun établissement aujourd'hui."
          : "The school email step exists only on the website, and is not offered for any institution today."}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  grow: { flex: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.lg },
});
