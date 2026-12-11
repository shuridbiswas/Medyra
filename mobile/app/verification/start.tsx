import { useEffect, useMemo, useState } from "react";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Linking } from "react-native";
import {
  Button,
  Card,
  ErrorNotice,
  Loading,
  Panel,
  Screen,
  SettingsGroup,
  SettingsRow,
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

      <TextField
        label={text(t.institution, lang)}
        placeholder={lang === "fr" ? "Rechercher" : "Search"}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      {/*
        Picking one institution out of twenty-odd proper names is a list, not a filter. Chips
        wrapped it into a wall of pills with no reading order; rows with a checkmark are what iOS
        uses to choose one of many, and they keep the two kinds of institution apart.
      */}
      {groups.universities.length > 0 ? (
        <SettingsGroup title={text(t.universities, lang)} choice>
          {groups.universities.map((i) => (
            <SettingsRow
              key={i.id}
              label={i.name}
              selected={institutionId === i.id}
              onPress={() => setInstitutionId(i.id)}
            />
          ))}
        </SettingsGroup>
      ) : null}

      {groups.colleges.length > 0 ? (
        <SettingsGroup title={text(t.colleges, lang)} choice>
          {groups.colleges.map((i) => (
            <SettingsRow
              key={i.id}
              label={i.name}
              selected={institutionId === i.id}
              onPress={() => setInstitutionId(i.id)}
            />
          ))}
        </SettingsGroup>
      ) : null}

      {groups.universities.length === 0 && groups.colleges.length === 0 ? (
        <Panel>
          <Text variant="small" tone="muted">
            {lang === "fr" ? "Aucun établissement trouvé." : "No institution matched."}
          </Text>
        </Panel>
      ) : null}

      {detail ? (
        <>
          {detail.programs.length === 0 ? (
            <SettingsGroup title={text(t.program, lang)} footer={text(t.noPrograms, lang)}>
              <SettingsRow label={text(t.noProgram, lang)} selected />
            </SettingsGroup>
          ) : (
            <SettingsGroup title={text(t.program, lang)} choice>
              <SettingsRow
                label={text(t.noProgram, lang)}
                selected={programId === null}
                onPress={() => setProgramId(null)}
              />
              {detail.programs.map((p) => (
                <SettingsRow
                  key={p.id}
                  label={p.official_name}
                  selected={programId === p.id}
                  onPress={() => setProgramId(p.id)}
                />
              ))}
            </SettingsGroup>
          )}

          {/* The labels are sentences, so this is a choice list and never a segmented control. */}
          <SettingsGroup
            title={text(t.method, lang)}
            choice
            footer={METHOD_HELP[method] ? text(METHOD_HELP[method]!, lang) : undefined}
          >
            {available.map((m) => (
              <SettingsRow
                key={m}
                label={text(METHOD_LABEL[m]!, lang)}
                selected={method === m}
                onPress={() => setMethod(m)}
              />
            ))}
          </SettingsGroup>

          <EmailStepNote institution={detail.institution} lang={lang} />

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
  // Stands on the canvas now that the method list is a group rather than a card, so it brings
  // its own surface instead of borrowing one.
  return (
    <Panel>
      <Text variant="label" tone="heading">
        {text(t.schoolEmail, lang)}
      </Text>
      <Text variant="tiny" tone="muted">
        {hasDomain ? text(t.emailOnWebOnly, lang) : text(t.noEmailStep, lang)}
      </Text>
      <Text variant="tiny" tone="muted">
        {text(t.schoolEmailHelp, lang)}
      </Text>
    </Panel>
  );
}

