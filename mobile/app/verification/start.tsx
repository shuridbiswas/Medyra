import { useEffect, useMemo, useState } from "react";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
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
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import {
  fetchInstitution,
  fetchInstitutions,
  institutionHasDomain,
  startVerification,
  type Institution,
  type MethodRow,
  type Program,
} from "../../src/features/student-verification/api";
import {
  METHODS,
  isRequestableMethod,
  type Method,
  type MethodStatus,
} from "../../src/features/student-verification/machine";
import {
  METHOD_HELP,
  METHOD_LABEL,
  parseLang,
  t,
  text,
  type Lang,
} from "../../src/features/student-verification/content";

/**
 * Choosing an institution, a program and a method, then creating the request.
 *
 * Three decisions in one scrolling screen rather than three pushed screens: they are short, they
 * depend on each other (the methods offered follow the institution), and a member who picks the
 * wrong school should be able to see and change it without walking back through a stack.
 *
 * Only methods the registry actually records are offered. `isRequestableMethod` mirrors the check
 * inside `start_student_verification`, so a disabled option here would also have been refused
 * there -- the point is to not ask someone to follow a procedure that does not exist.
 */
export default function StartVerification() {
  const session = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ lang?: string }>();
  const lang = parseLang(params.lang);

  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    institution: Institution;
    methods: MethodRow[];
    programs: Program[];
  } | null>(null);
  const [programId, setProgramId] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("OFFICIAL_ATTESTATION_REVIEW");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchInstitutions().then((list) => {
      setInstitutions(list);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!institutionId) {
      setDetail(null);
      return;
    }
    setProgramId(null);
    void fetchInstitution(institutionId).then(setDetail);
  }, [institutionId]);

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const match = (i: Institution) =>
      term === "" ||
      i.name.toLowerCase().includes(term) ||
      (i.city ?? "").toLowerCase().includes(term) ||
      (i.name_en ?? "").toLowerCase().includes(term) ||
      (i.name_fr ?? "").toLowerCase().includes(term);
    const visible = institutions.filter(match);
    return {
      universities: visible.filter((i) => i.kind === "university"),
      colleges: visible.filter((i) => i.kind !== "university"),
    };
  }, [institutions, query]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Loading institutions" />;

  const available = detail
    ? METHODS.filter((m) =>
        isRequestableMethod(m, detail.methods as readonly { method: string; status: MethodStatus }[]),
      )
    : [];
  const instructions = detail
    ? lang === "fr"
      ? detail.institution.instructions_fr
      : detail.institution.instructions_en
    : null;

  async function create() {
    if (!institutionId || busy) return;
    setBusy(true);
    setError(null);
    const result = await startVerification({ institutionId, programId, method });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.replace({
      pathname: "/verification/request/[id]",
      params: { id: result.value, lang },
    });
  }

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: text(t.start, lang) }} />

      <Panel>
        <Text variant="label" tone="heading">
          {text(t.country, lang)}
        </Text>
        <Text variant="body">{text(t.countryValue, lang)}</Text>
        <Text variant="tiny" tone="muted">
          {text(t.notStudentNote, lang)}
        </Text>
      </Panel>

      <Card>
        <Text variant="heading" tone="heading">
          {text(t.institution, lang)}
        </Text>
        <TextField
          label={lang === "fr" ? "Rechercher" : "Search"}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {groups.universities.length > 0 ? (
          <>
            <Text variant="label" tone="muted">
              {text(t.universities, lang)}
            </Text>
            <ChipChoice
              options={groups.universities.map((i) => ({ value: i.id, label: i.name }))}
              selected={institutionId ? [institutionId] : []}
              onSelect={setInstitutionId}
            />
          </>
        ) : null}
        {groups.colleges.length > 0 ? (
          <>
            <Text variant="label" tone="muted">
              {text(t.colleges, lang)}
            </Text>
            <ChipChoice
              options={groups.colleges.map((i) => ({ value: i.id, label: i.name }))}
              selected={institutionId ? [institutionId] : []}
              onSelect={setInstitutionId}
            />
          </>
        ) : null}
        {groups.universities.length === 0 && groups.colleges.length === 0 ? (
          <Text variant="small" tone="muted">
            {lang === "fr" ? "Aucun établissement trouvé." : "No institution matched."}
          </Text>
        ) : null}
      </Card>

      {detail ? (
        <>
          <Card>
            <Text variant="heading" tone="heading">
              {text(t.program, lang)}
            </Text>
            {detail.programs.length === 0 ? (
              <Text variant="small" tone="muted">
                {text(t.noPrograms, lang)}
              </Text>
            ) : (
              <ChipChoice
                options={[
                  { value: "", label: text(t.noProgram, lang) },
                  ...detail.programs.map((p) => ({ value: p.id, label: p.official_name })),
                ]}
                selected={[programId ?? ""]}
                onSelect={(v) => setProgramId(v === "" ? null : v)}
              />
            )}
          </Card>

          <Card>
            <Text variant="heading" tone="heading">
              {text(t.method, lang)}
            </Text>
            <ChipChoice
              options={available.map((m) => ({ value: m, label: text(METHOD_LABEL[m]!, lang) }))}
              selected={[method]}
              onSelect={(v) => setMethod(v as Method)}
            />
            {METHOD_HELP[method] ? (
              <Text variant="small" tone="muted">
                {text(METHOD_HELP[method]!, lang)}
              </Text>
            ) : null}
            <EmailStepNote institution={detail.institution} lang={lang} />
          </Card>

          <Card>
            <Text variant="heading" tone="heading">
              {text(t.officialSource, lang)}
            </Text>
            <Text variant="small" tone="muted">
              {instructions ?? text(t.unconfirmedInstitution, lang)}
            </Text>
            {detail.institution.documents_url || detail.institution.registrar_url ? (
              <Button
                label={text(t.openSource, lang)}
                variant="secondary"
                onPress={() =>
                  void Linking.openURL(
                    detail.institution.documents_url ?? detail.institution.registrar_url ?? "",
                  )
                }
              />
            ) : null}
          </Card>
        </>
      ) : null}

      {error ? <ErrorNotice message={error} onRetry={() => setError(null)} /> : null}

      <Button
        label={text(t.start, lang)}
        block
        busy={busy}
        disabled={!institutionId}
        onPress={create}
      />
      <Text variant="tiny" tone="muted">
        {lang === "fr"
          ? "Commencer ne crée aucun badge. Vous ajouterez une preuve à l'étape suivante, et une personne l'examinera."
          : "Starting creates no badge. You add evidence next, and a person reviews it."}
      </Text>
    </Screen>
  );
}

/**
 * The school-email step, explained rather than offered.
 *
 * It is not available in the app at all (the challenge needs a server-only key), and it is not
 * available anywhere today because no institution has a confirmed domain. Saying which of those
 * applies is more useful than a greyed-out button, and the one thing this must never do is imply
 * that an email address could prove enrolment.
 */
function EmailStepNote({ institution, lang }: { institution: Institution; lang: Lang }) {
  const hasDomain = institutionHasDomain(institution);
  return (
    <View style={styles.note}>
      <Text variant="label" tone="heading">
        {text(t.schoolEmail, lang)}
      </Text>
      <Text variant="tiny" tone="muted">
        {hasDomain ? text(t.emailOnWebOnly, lang) : text(t.noEmailStep, lang)}
      </Text>
      <Text variant="tiny" tone="muted">
        {text(t.schoolEmailHelp, lang)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { gap: space.xs, paddingTop: space.sm },
});
