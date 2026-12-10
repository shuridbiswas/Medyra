import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useRouter } from "expo-router";
import { Alert, Linking, StyleSheet, View } from "react-native";
import { space, useTheme } from "../../src/theme";
import {
  Button,
  Card,
  Chip,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  Text,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { POLICY_URL } from "../../src/lib/legal";
import { RelativeTime } from "../../src/components/relative-time";
import {
  fetchDataRequests,
  fetchMyNotices,
  fetchMyReports,
  requestAccountDeletion,
  type DataRequest,
  type MemberNotice,
  type MyReport,
} from "../../src/features/safety/api";
import { NOTICE_LABEL, reportReasonLabel } from "../../src/features/safety/options";

const WEB = "https://medyra.ca";

/**
 * Privacy and safety: the reports this member sent, the notices moderation sent them, the legal
 * pages, and deleting the account.
 *
 * **Account deletion is here, in the app, and not only a link.** Apple requires an app that
 * creates accounts to let people start deleting theirs from inside it, and a link out is not
 * that. What the app does is record the request -- the insert grant covers only
 * `(user_id, kind)`, so the timing and the status are the server's -- and then state the whole
 * process honestly: a request, a 30-day wait during which it can be cancelled, then an
 * administrator carries it out. It does not claim the data is gone the moment the button is
 * pressed, because it is not.
 *
 * Exporting data is a POST-only route on the website; the app links to it rather than
 * re-implementing an endpoint that streams a file.
 */
export default function PrivacySettings() {
  const session = useSession();
  const router = useRouter();
  const theme = useTheme();

  const [notices, setNotices] = useState<MemberNotice[]>([]);
  const [reports, setReports] = useState<MyReport[]>([]);
  const [requests, setRequests] = useState<DataRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const [n, r, d] = await Promise.all([
      fetchMyNotices(viewerId),
      fetchMyReports(viewerId),
      fetchDataRequests(viewerId),
    ]);
    setNotices(n);
    setReports(r);
    setRequests(d);
    setLoading(false);
  }, [viewerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  if (loading) return <Loading label="Loading your privacy settings" />;
  const me = viewerId;

  const pendingDeletion = requests.find(
    (r) => r.kind === "deletion" && r.status !== "completed" && r.status !== "cancelled",
  );

  function confirmDeletion() {
    Alert.alert(
      "Request account deletion?",
      "Medyra records your request now. Your account stays as it is for 30 days so you can change your mind, and after that an administrator deletes it. Your posts, comments and profile go with it. This cannot be undone once it has been carried out.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Request deletion",
          style: "destructive",
          onPress: () => {
            setBusy(true);
            void (async () => {
              const result = await requestAccountDeletion(me);
              setBusy(false);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              await load();
            })();
          },
        },
      ],
    );
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <Stack.Screen options={{ title: "Privacy and safety" }} />

      {error ? <ErrorNotice message={error} onRetry={() => setError(null)} /> : null}

      {notices.length > 0 ? (
        <Card>
          <Text variant="heading" tone="heading">
            Notices from Medyra
          </Text>
          {notices.map((notice) => (
            <View key={notice.id} style={styles.item}>
              <Chip label={NOTICE_LABEL[notice.kind] ?? "Notice"} tone="brand" />
              <Text variant="small">{notice.message}</Text>
              <RelativeTime iso={notice.created_at} />
            </View>
          ))}
          <Text variant="tiny" tone="muted">
            To appeal a decision, use the website.
          </Text>
        </Card>
      ) : null}

      <Card>
        <Text variant="heading" tone="heading">
          Blocking and muting
        </Text>
        <Text variant="small" tone="muted">
          Block someone from their profile: they can no longer connect with you, message you or
          see your posts, and you no longer see theirs. Muting is weaker -- it hides their content
          from you and changes nothing else. Neither is ever announced to them.
        </Text>
        <Button
          label="Manage blocked members on the website"
          variant="secondary"
          onPress={() => void Linking.openURL(`${WEB}/settings`)}
        />
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Reports you have sent
        </Text>
        {reports.length === 0 ? (
          <Text variant="small" tone="muted">
            You have not reported anything.
          </Text>
        ) : (
          reports.map((report) => (
            <View key={report.id} style={styles.item}>
              <Text variant="small">
                A {report.target_type} — {reportReasonLabel(report.reason)}
              </Text>
              <RelativeTime iso={report.created_at} />
            </View>
          ))
        )}
        <Text variant="tiny" tone="muted">
          A person reads every report. You are not told the outcome, and nothing automated reviews
          them -- Medyra has no automated or AI moderation.
        </Text>
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Your data
        </Text>
        <Text variant="small" tone="muted">
          You can download a copy of your data from the website. The app does not do it because
          the export is a file the browser downloads.
        </Text>
        <Button
          label="Download your data"
          variant="secondary"
          onPress={() => void Linking.openURL(`${WEB}/settings`)}
        />
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Delete your account
        </Text>
        {pendingDeletion ? (
          <>
            <Chip label={`Requested — ${pendingDeletion.status}`} tone="brand" />
            <Text variant="small">
              Your deletion request is recorded. Your account stays as it is for 30 days, then an
              administrator carries it out. To cancel it, use the website or write to support.
            </Text>
            <RelativeTime iso={pendingDeletion.created_at} />
          </>
        ) : (
          <>
            <Text variant="small">
              Medyra records your request, waits 30 days so you can change your mind, and then an
              administrator deletes the account. Your profile, posts and comments go with it.
            </Text>
            <Text variant="tiny" tone="muted">
              Some records are kept after that where the law requires it, such as a record that a
              verification decision was made. Those hold no document and no content.
            </Text>
            <Button
              label="Request account deletion"
              variant="danger"
              block
              busy={busy}
              onPress={confirmDeletion}
            />
          </>
        )}
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Policies
        </Text>
        <Button
          label="Community guidelines"
          variant="quiet"
          haptic={false}
          onPress={() => void Linking.openURL(POLICY_URL.guidelines)}
        />
        <Button
          label="Privacy policy"
          variant="quiet"
          haptic={false}
          onPress={() => void Linking.openURL(POLICY_URL.privacy)}
        />
        <Button
          label="Terms"
          variant="quiet"
          haptic={false}
          onPress={() => void Linking.openURL(POLICY_URL.terms)}
        />
        <Text variant="tiny" style={{ color: theme.color.muted }}>
          These pages are drafts that have not had legal review yet. They say so at the top.
        </Text>
      </Card>

      <Panel>
        <Text variant="label" tone="heading">
          Support
        </Text>
        <Text variant="tiny" tone="muted">
          For anything else -- a question about a decision, a privacy request, or a safety concern
          that needs a person -- write to support through the contact page.
        </Text>
        <Button
          label="Contact Medyra"
          variant="secondary"
          onPress={() => void Linking.openURL(`${WEB}/contact`)}
        />
      </Panel>

      <Panel>
        <Text variant="tiny" tone="muted">
          If someone may be in immediate danger, contact local emergency services. Medyra is not a
          crisis service and nobody here is monitoring for emergencies.
        </Text>
      </Panel>

      <Button
        label="Back to settings"
        variant="quiet"
        haptic={false}
        onPress={() => router.back()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { gap: space.xs, paddingTop: space.xs },
});
