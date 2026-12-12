import { useState } from "react";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import {
  Button,
  Card,
  ChipChoice,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  Text,
  TextField,
} from "../src/components/ui";
import { useSession } from "../src/lib/session";
import { submitReport } from "../src/features/safety/api";
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  REPORT_TARGETS,
  type ReportReason,
  type ReportTarget,
} from "../src/features/safety/options";

/**
 * Reporting a post, a comment or a profile. Presented as a form sheet by the root stack.
 *
 * What this screen promises and what it does not: it says the report reached Medyra's safety
 * team and that a person reads it. It does not say anything will be removed, does not give a
 * timeline, and never suggests anything automated looked at it -- there is no automated or AI
 * moderation on Medyra, and a reassuring sentence here would be a lie at the worst moment.
 *
 * It also tells the member what else they can do themselves (block, mute), because a report they
 * cannot see the result of is not much comfort on its own.
 */
export default function Report() {
  const session = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ target?: string; id?: string }>();

  const target = (params.target ?? "") as ReportTarget;
  const targetId = params.id ?? "";
  const valid = target in REPORT_TARGETS && targetId.length > 0;

  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;

  if (!valid) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Report" }} />
        <Card>
          <Text variant="heading" tone="heading">
            Nothing to report
          </Text>
          <Text variant="small" tone="muted">
            Open the post, comment or profile you want to report and use Report there.
          </Text>
          <Button label="Close" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  if (sent) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Report sent" }} />
        <Card>
          <Text variant="heading" tone="heading">
            Thank you. Your report was sent.
          </Text>
          <Text variant="small">
            A person on Medyra&apos;s safety team reads it. You will not be told the outcome, and
            the member is not told you reported them.
          </Text>
          <Text variant="small" tone="muted">
            Nothing automated looks at reports, so there is no instant action. If something needs
            to stop now, you can block the member yourself from their profile: they can no longer
            reach you, and you no longer see them.
          </Text>
        </Card>
        <Panel>
          <Text variant="tiny" tone="muted">
            If someone may be in immediate danger, contact local emergency services. Medyra is not
            a crisis service and nobody here is monitoring for emergencies.
          </Text>
        </Panel>
        <Button label="Done" block onPress={() => router.back()} />
      </Screen>
    );
  }

  const what = REPORT_TARGETS[target];

  async function send() {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    const result = await submitReport({ target, targetId, reason, details });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSent(true);
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: `Report this ${what}` }} />

      <Text variant="title" tone="heading">
        Report this {what}
      </Text>
      <Text variant="small" tone="muted">
        A person on Medyra&apos;s safety team reads every report. Reporting does not remove
        anything by itself, and the member is never told who reported them.
      </Text>

      <Card>
        <Text variant="heading" tone="heading">
          Why are you reporting it?
        </Text>
        <ChipChoice
          options={REPORT_REASONS.map((r) => ({ value: r.value, label: r.label }))}
          selected={reason ? [reason] : []}
          onSelect={(value) => setReason(value as ReportReason)}
        />
      </Card>

      <Card>
        <TextField
          label="Anything else we should know (optional)"
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={REPORT_DETAILS_MAX}
          hint="Do not include identifiable patient information here either."
        />
      </Card>

      {error ? <ErrorNotice message={error} onRetry={() => setError(null)} /> : null}

      <Button
        label="Send report"
        block
        busy={busy}
        disabled={!reason}
        onPress={send}
      />
      <Button label="Cancel" variant="quiet" haptic={false} onPress={() => router.back()} />

      <Panel>
        <Text variant="tiny" tone="muted">
          If someone may be in immediate danger, contact local emergency services. Medyra is not a
          crisis service, peer support is not therapy, and nobody here is monitoring for
          emergencies.
        </Text>
      </Panel>
    </Screen>
  );
}
