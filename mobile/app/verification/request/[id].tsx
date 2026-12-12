import { useCallback, useState } from "react";
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Alert, Linking, Pressable, StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../../../src/theme";
import {
  Button,
  Card,
  Chip,
  ErrorNotice,
  Icon,
  Loading,
  Panel,
  Screen,
  Text,
  TextField,
} from "../../../src/components/ui";
import { useSession } from "../../../src/lib/session";
import { RelativeTime } from "../../../src/components/relative-time";
import {
  addReference,
  evidencePaths,
  fetchPolicy,
  fetchRequest,
  submitVerification,
  uploadEvidence,
  withdrawVerification,
  type Evidence,
  type Policy,
  type ReviewEvent,
  type VerificationRequest,
} from "../../../src/features/student-verification/api";
import {
  EVIDENCE_SHAPE,
  MAX_EVIDENCE_ITEMS,
  canAddEvidence,
  canSubmit,
  canWithdraw,
  type Method,
  type RequestStatus,
} from "../../../src/features/student-verification/machine";
import {
  describeSize,
  pickDocumentFile,
  pickDocumentPhoto,
  type PickedDocument,
} from "../../../src/features/student-verification/document";
import {
  BEFORE_SENDING,
  METHOD_LABEL,
  NEXT_STEP,
  REASON_LABEL,
  STATUS_LABEL,
  parseLang,
  t,
  text,
  type Lang,
} from "../../../src/features/student-verification/content";

/**
 * One request: where it stands, the evidence on it, and the two things a member can still do --
 * submit it, or withdraw it.
 *
 * Four rules this screen exists to honour, none of which it is allowed to decide for itself:
 *
 * 1. **Nothing is sent without the acknowledgement.** The "Before you send anything" tick gates
 *    both the file and the reference, and `uploadEvidence` / `addReference` refuse without it as
 *    well, so a screen bug cannot store something unacknowledged.
 * 2. **The retention period is read, not written here.** `{days}` comes from
 *    `verification_policy`; an administrator can change it and the member must see the number
 *    actually in force.
 * 3. **The consent version is the policy's own.** `submit_student_verification` refuses a stale
 *    version, so consent is never recorded against wording nobody was shown.
 * 4. **Withdrawing says what really happened.** The function marks the files due and the client
 *    deletes the objects; if a delete fails, the member is told the record is withdrawn but the
 *    file has not gone yet. "Withdrawn" and "deleted" are different promises.
 */
export default function RequestScreen() {
  const session = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; lang?: string }>();
  const lang = parseLang(params.lang);
  const id = params.id;

  const [request, setRequest] = useState<VerificationRequest | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [loading, setLoading] = useState(true);

  const [acknowledged, setAcknowledged] = useState(false);
  const [consented, setConsented] = useState(false);
  const [reference, setReference] = useState("");
  const [picked, setPicked] = useState<Extract<PickedDocument, { ok: true }> | null>(null);
  const [busy, setBusy] = useState<null | "file" | "reference" | "submit" | "withdraw">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [good, setGood] = useState<string | null>(null);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!id) return;
    const [found, p] = await Promise.all([fetchRequest(id), fetchPolicy()]);
    if (found) {
      setRequest(found.request);
      setEvidence(found.evidence);
      setEvents(found.events);
    }
    setPolicy(p);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Loading your request" />;

  // A request that is not yours is not visible to you at all: row level security returns no row,
  // and this is the same screen a deleted request gives. That is on purpose.
  if (!request || !viewerId) {
    return (
      <Screen>
        <Stack.Screen options={{ title: text(t.title, lang) }} />
        <Card>
          <Text variant="heading" tone="heading">
            {lang === "fr" ? "Demande introuvable" : "Request not found"}
          </Text>
          <Text variant="small" tone="muted">
            {lang === "fr"
              ? "Cette demande n'existe pas ou ne vous appartient pas."
              : "This request does not exist, or is not yours."}
          </Text>
          <Button
            label={text(t.title, lang)}
            onPress={() => router.replace({ pathname: "/verification", params: { lang } })}
          />
        </Card>
      </Screen>
    );
  }

  const status = request.status as RequestStatus;
  const method = request.method as Method;
  const shape = EVIDENCE_SHAPE[method] ?? { file: true, reference: true };
  const days = policy?.evidence_retention_days ?? 90;
  const full = evidence.length >= MAX_EVIDENCE_ITEMS;
  const addable = canAddEvidence(status) && !full;

  async function choose(route: "file" | "photo") {
    setNotice(null);
    const result = route === "file" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (result === null) return;
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setPicked(result);
  }

  async function sendFile() {
    if (!picked || !viewerId || busy) return;
    setBusy("file");
    setNotice(null);
    const result = await uploadEvidence({
      userId: viewerId,
      requestId: request!.id,
      bytes: picked.bytes,
      declaredMime: picked.mime,
      acknowledged,
    });
    setBusy(null);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setPicked(null);
    setGood(lang === "fr" ? "Fichier ajouté." : "File added.");
    await load();
  }

  async function sendReference() {
    if (busy) return;
    setBusy("reference");
    setNotice(null);
    const result = await addReference({ requestId: request!.id, reference, acknowledged });
    setBusy(null);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setReference("");
    setGood(lang === "fr" ? "Référence ajoutée." : "Reference added.");
    await load();
  }

  async function send() {
    if (busy || !policy) return;
    setBusy("submit");
    setNotice(null);
    const result = await submitVerification({
      requestId: request!.id,
      consentVersion: policy.consent_version,
      consented,
    });
    setBusy(null);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setGood(
      lang === "fr"
        ? "Demande soumise. Un évaluateur l'examinera."
        : "Submitted. A reviewer will look at it.",
    );
    await load();
  }

  function confirmWithdraw() {
    Alert.alert(text(t.withdraw, lang), text(t.withdrawConfirm, lang), [
      { text: lang === "fr" ? "Annuler" : "Cancel", style: "cancel" },
      {
        text: text(t.withdraw, lang),
        style: "destructive",
        onPress: () => {
          setBusy("withdraw");
          void (async () => {
            const paths = await evidencePaths(request!.id);
            const result = await withdrawVerification({ requestId: request!.id, paths });
            setBusy(null);
            if (!result.ok) {
              setNotice(result.message);
              return;
            }
            setGood(
              result.value.filesDeleted
                ? lang === "fr"
                  ? "Demande retirée et fichiers supprimés."
                  : "Request withdrawn and your files were deleted."
                : lang === "fr"
                  ? "Demande retirée. La suppression des fichiers n'est pas confirmée; le personnel la terminera."
                  : "Request withdrawn. Deleting the files is not confirmed yet; staff will finish it.",
            );
            await load();
          })();
        },
      },
    ]);
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: text(t.status, lang) }} />

      <Card>
        <Chip label={text(STATUS_LABEL[status], lang)} tone="brand" />
        <Text variant="heading" tone="heading">
          {request.institution?.name ?? ""}
        </Text>
        <Row label={text(t.program, lang)} value={request.program?.official_name ?? text(t.noProgram, lang)} />
        <Row label={text(t.verificationMethod, lang)} value={text(METHOD_LABEL[method] ?? { en: method, fr: method }, lang)} />
        {NEXT_STEP[status] ? <Text variant="body">{text(NEXT_STEP[status]!, lang)}</Text> : null}
      </Card>

      {request.student_message ? (
        <Panel tone="tint">
          <Text variant="label" tone="onTint">
            {text(t.reviewerNote, lang)}
          </Text>
          <Text variant="small" tone="onTint">
            {request.student_message}
          </Text>
        </Panel>
      ) : null}

      {request.decision_reason_code && REASON_LABEL[request.decision_reason_code] ? (
        <Panel>
          <Text variant="label" tone="heading">
            {lang === "fr" ? "Décision" : "Decision"}
          </Text>
          <Text variant="small">{text(REASON_LABEL[request.decision_reason_code]!, lang)}</Text>
        </Panel>
      ) : null}

      {status === "APPROVED" && request.expires_at ? (
        <Card>
          <Row label={text(t.validUntil, lang)} value={request.expires_at.slice(0, 10)} />
          <Text variant="tiny" tone="muted">
            {text(t.scopeNote, lang)}
          </Text>
        </Card>
      ) : null}

      {/* Evidence already on the request. */}
      <Card>
        <Text variant="heading" tone="heading">
          {text(t.evidence, lang)}
        </Text>
        {evidence.length === 0 ? (
          <Text variant="small" tone="muted">
            {lang === "fr" ? "Rien d'ajouté pour le moment." : "Nothing added yet."}
          </Text>
        ) : (
          evidence.map((e) => <EvidenceRow key={e.id} item={e} lang={lang} />)
        )}
        {full ? (
          <Text variant="tiny" tone="muted">
            {lang === "fr"
              ? `Maximum de ${MAX_EVIDENCE_ITEMS} éléments atteint.`
              : `You have reached the limit of ${MAX_EVIDENCE_ITEMS} items.`}
          </Text>
        ) : null}
      </Card>

      {canAddEvidence(status) ? (
        <>
          <BeforeSending days={days} lang={lang} ticked={acknowledged} onToggle={setAcknowledged} />

          {!shape.file && !shape.reference ? (
            <Panel>
              <Text variant="small" tone="muted">
                {text(t.nothingToAdd, lang)}
              </Text>
            </Panel>
          ) : null}

          {shape.file && addable ? (
            <Card>
              <Text variant="heading" tone="heading">
                {text(t.upload, lang)}
              </Text>
              <View style={styles.pickRow}>
                <Button
                  label={text(t.chooseFile, lang)}
                  variant="secondary"
                  onPress={() => void choose("file")}
                />
                <Button
                  label={text(t.choosePhoto, lang)}
                  variant="secondary"
                  onPress={() => void choose("photo")}
                />
              </View>
              {picked ? (
                <Panel>
                  <Text variant="bodyStrong">{picked.name}</Text>
                  <Text variant="tiny" tone="muted">
                    {picked.mime} · {describeSize(picked.bytes.length)}
                  </Text>
                  <Button
                    label={text(t.add, lang)}
                    busy={busy === "file"}
                    disabled={!acknowledged}
                    onPress={sendFile}
                  />
                  <Button
                    label={lang === "fr" ? "Choisir autre chose" : "Choose something else"}
                    variant="quiet"
                    haptic={false}
                    onPress={() => setPicked(null)}
                  />
                </Panel>
              ) : null}
              <Text variant="tiny" tone="muted">
                {lang === "fr"
                  ? "Le fichier est vérifié sur l'appareil, puis envoyé dans un espace privé. Il n'est pas conservé dans la mémoire de l'application."
                  : "The file is checked on your device, then sent to private storage. The app keeps no copy."}
              </Text>
            </Card>
          ) : null}

          {shape.reference && addable ? (
            <Card>
              <Text variant="heading" tone="heading">
                {text(t.reference, lang)}
              </Text>
              <TextField
                label={text(t.reference, lang)}
                value={reference}
                onChangeText={setReference}
                autoCapitalize="none"
                maxLength={500}
                hint={text(t.referenceHelp, lang)}
              />
              <Button
                label={text(t.add, lang)}
                busy={busy === "reference"}
                disabled={!acknowledged || reference.trim().length < 4}
                onPress={sendReference}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      {canSubmit(status) ? (
        <Card>
          <Text variant="heading" tone="heading">
            {text(t.consentTitle, lang)}
          </Text>
          <Text variant="small">{text(t.consent, lang).replace("{days}", String(days))}</Text>
          <Tick
            label={text(t.consentCheck, lang)}
            ticked={consented}
            onToggle={setConsented}
          />
          {policy?.consent_version ? (
            <Text variant="tiny" tone="muted">
              {lang === "fr" ? "Version du consentement" : "Consent version"}: {policy.consent_version}
            </Text>
          ) : null}
          <Button
            label={text(t.submit, lang)}
            block
            busy={busy === "submit"}
            disabled={!consented || !policy?.consent_version}
            onPress={send}
          />
        </Card>
      ) : null}

      {events.length > 0 ? (
        <Card>
          <Text variant="heading" tone="heading">
            {text(t.history, lang)}
          </Text>
          {events.map((e) => (
            <View key={e.id} style={styles.row}>
              <Text variant="small" style={styles.grow}>
                {e.to_status && STATUS_LABEL[e.to_status as RequestStatus]
                  ? text(STATUS_LABEL[e.to_status as RequestStatus], lang)
                  : e.event}
              </Text>
              <RelativeTime iso={e.created_at} />
            </View>
          ))}
        </Card>
      ) : null}

      {notice ? <ErrorNotice message={notice} onRetry={() => setNotice(null)} /> : null}
      {good ? (
        <Panel>
          <Text variant="small" accessibilityLiveRegion="polite">
            {good}
          </Text>
        </Panel>
      ) : null}

      {canWithdraw(status) ? (
        <Button
          label={text(t.withdraw, lang)}
          variant="danger"
          block
          busy={busy === "withdraw"}
          onPress={confirmWithdraw}
        />
      ) : null}

      <Button
        label={
          lang === "fr" ? "Voir cette demande sur le site web" : "Open this request on the website"
        }
        variant="quiet"
        haptic={false}
        onPress={() =>
          void Linking.openURL(
            `https://medyra.ca/verification/student?request=${request!.id}&lang=${lang}`,
          )
        }
      />
    </Screen>
  );
}

/**
 * The statements a member must read before anything is sent. Rendered in full, every item, with
 * no "show more": these are the privacy and retention promises, and a collapsed list is a list
 * nobody read. `{days}` is substituted from the policy.
 */
function BeforeSending({
  days,
  lang,
  ticked,
  onToggle,
}: {
  days: number;
  lang: Lang;
  ticked: boolean;
  onToggle: (v: boolean) => void;
}) {
  return (
    <Card>
      <Text variant="heading" tone="heading">
        {text(BEFORE_SENDING.title, lang)}
      </Text>
      {BEFORE_SENDING.items.map((item) => (
        <View key={item.en.slice(0, 24)} style={styles.bullet}>
          <Text variant="small" tone="muted" style={styles.dot}>
            {"\u2022"}
          </Text>
          <Text variant="small" tone="muted" style={styles.grow}>
            {text(item, lang).replace("{days}", String(days))}
          </Text>
        </View>
      ))}
      <Tick label={text(BEFORE_SENDING.check, lang)} ticked={ticked} onToggle={onToggle} />
    </Card>
  );
}

/** A labelled checkbox. Reports itself as a checkbox so VoiceOver announces its state. */
function Tick({
  label,
  ticked,
  onToggle,
}: {
  label: string;
  ticked: boolean;
  onToggle: (v: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => onToggle(!ticked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked }}
      accessibilityLabel={label}
      style={styles.tickRow}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: ticked ? theme.color.primary : theme.color.borderStrong,
            backgroundColor: ticked ? theme.color.primary : "transparent",
          },
        ]}
      >
        {ticked ? <Icon sf="checkmark" md="check" size="sm" color={theme.color.onPrimary} /> : null}
      </View>
      <Text variant="small" style={styles.grow}>
        {label}
      </Text>
    </Pressable>
  );
}

function EvidenceRow({ item, lang }: { item: Evidence; lang: Lang }) {
  const theme = useTheme();
  const isFile = item.evidence_type !== "issuer_share_reference";
  return (
    <View style={styles.evidence}>
      <Icon
        sf={isFile ? "doc.text" : "link"}
        md={isFile ? "description" : "link"}
        size="md"
        color={theme.color.accent}
      />
      <View style={styles.grow}>
        <Text variant="bodyStrong">
          {isFile
            ? (item.mime_type ?? (lang === "fr" ? "Document" : "Document"))
            : (item.source_reference ?? "")}
        </Text>
        <Text variant="tiny" tone="muted">
          {item.size_bytes ? `${describeSize(item.size_bytes)} · ` : ""}
          {item.retention_delete_at
            ? `${lang === "fr" ? "Suppression prévue le" : "Due for deletion"} ${item.retention_delete_at.slice(0, 10)}`
            : ""}
        </Text>
      </View>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant="small" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.lg },
  value: { flexShrink: 1, textAlign: "right" },
  grow: { flex: 1 },
  pickRow: { flexDirection: "row", gap: space.sm },
  bullet: { flexDirection: "row", gap: space.sm },
  dot: { width: 12 },
  tickRow: { flexDirection: "row", gap: space.sm, alignItems: "flex-start", paddingTop: space.sm },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  evidence: { flexDirection: "row", gap: space.sm, alignItems: "center" },
});
