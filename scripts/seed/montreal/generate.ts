/**
 * Builds the Montreal dataset and writes it out for review. NOTHING IS SENT TO SUPABASE.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/seed/montreal/generate.ts
 *
 * Output goes to scripts/.montreal-dataset/ (git-ignored):
 *   dataset.json   every row, keyed by table
 *   PREVIEW.md     a readable summary with samples and the coverage matrix
 *   issues.txt     constraint violations, if any
 *
 * Every value is checked against the CHECK constraints in supabase/migrations before it is
 * written, so a dataset that validates here is one the database will accept. The generator is
 * deterministic: the same seed produces the same dataset.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { COHORT, TITLES, type CohortMember } from "./cohort.ts";
import { COMMUNITIES } from "./content.ts";
import { ALL_SETTINGS, SCHOOLS, schoolByKey, settingByKey, type Setting } from "./settings.ts";
import { buildActivity, type Actor } from "./activity.ts";

// ---------------------------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------------------------
const SEED = 20261206;
let state = SEED;
const rnd = () => {
  state = (state * 1103515245 + 12345) & 0x7fffffff;
  return state / 0x7fffffff;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length) % xs.length];
const some = <T>(xs: readonly T[], n: number): T[] => {
  const copy = [...xs];
  const out: T[] = [];
  while (out.length < n && copy.length) out.push(...copy.splice(Math.floor(rnd() * copy.length), 1));
  return out;
};
const chance = (p: number) => rnd() < p;
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

const NOW = new Date("2026-12-06T12:00:00Z");
const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString();
const daysAgo = (n: number, jitterHours = 0) =>
  new Date(NOW.getTime() - n * DAY - Math.floor(rnd() * jitterHours) * 3_600_000);
const dateOnly = (d: Date) => iso(d).slice(0, 10);

// ---------------------------------------------------------------------------------------------
// Helpers over the cohort
// ---------------------------------------------------------------------------------------------
const has = (m: CohortMember, f: string) => m.flags.includes(f);
const titleOf = (m: CohortMember): string => {
  if (!m.title) return "";
  const [ff, mm, en] = TITLES[m.title];
  return m.lang === "en" ? en : m.g === "f" ? ff : mm;
};
/**
 * Where a member works. An educator's workplace is a university or CEGEP, which lives in SCHOOLS
 * rather than ALL_SETTINGS, so fall back to it: without this an educator has no employer, no
 * experience row and no borough.
 */
const place = (m: CohortMember): Setting | null => {
  if (!m.setting) return null;
  const found = ALL_SETTINGS.find((s) => s.key === m.setting);
  if (found) return found;
  const school = SCHOOLS.find((s) => s.key === m.setting);
  if (!school) return null;
  return {
    key: school.key,
    name: (m.lang === "fr" ? school.nameFr : school.nameEn).slice(0, 120),
    kind: school.kind,
    sector: school.sector,
  };
};
const sectorOf = (m: CohortMember): string => {
  const p = place(m);
  if (p) return p.sector;
  if (m.school) return schoolByKey(m.school).sector;
  return "Montréal";
};
/** The coarse, member-chosen place: borough and city, never an address. Column limit is 80. */
const locationLabel = (m: CohortMember) => {
  const sector = sectorOf(m);
  return (sector === "Montréal" ? sector : `${sector}, Montréal`).slice(0, 80);
};

const FIELD_WORD: Record<string, { fr: string; en: string }> = {
  nursing: { fr: "sciences infirmières", en: "nursing" },
  medicine: { fr: "médecine", en: "medicine" },
  psychology: { fr: "psychologie", en: "psychology" },
  social_work: { fr: "travail social", en: "social work" },
  pharmacy: { fr: "pharmacie", en: "pharmacy" },
  physiotherapy: { fr: "physiothérapie", en: "physiotherapy" },
  occupational_therapy: { fr: "ergothérapie", en: "occupational therapy" },
  speech_language_pathology: { fr: "orthophonie", en: "speech-language pathology" },
  audiology: { fr: "audiologie", en: "audiology" },
  public_health: { fr: "santé publique", en: "public health" },
  other: { fr: "sciences de la santé", en: "health sciences" },
};
const fieldWord = (m: CohortMember) => FIELD_WORD[m.fields[0]][m.lang];

/**
 * Which Montreal schools plausibly teach each field. Without this the generator produced a nursing
 * master's from INRS, which runs no nursing programme. These lists are approximate -- they are not
 * taken from any official calendar -- and exist only so a fictional profile is not absurd.
 */
const FIELD_SCHOOLS: Record<string, { university: string[]; cegep: string[] }> = {
  nursing: {
    university: ["udem", "mcgill", "uqam"],
    cegep: ["ahuntsic", "maisonneuve", "rosemont", "vieux_montreal", "dawson", "john_abbott", "vanier", "bois_de_boulogne", "saint_laurent"],
  },
  medicine: { university: ["udem", "mcgill"], cegep: ["bois_de_boulogne", "maisonneuve", "dawson", "john_abbott"] },
  psychology: { university: ["udem", "mcgill", "uqam", "concordia"], cegep: ["bois_de_boulogne", "vieux_montreal", "dawson", "vanier", "maisonneuve"] },
  social_work: { university: ["udem", "mcgill", "uqam"], cegep: ["vieux_montreal", "marie_victorin", "andre_laurendeau", "dawson", "vanier"] },
  pharmacy: { university: ["udem"], cegep: ["bois_de_boulogne", "maisonneuve", "dawson"] },
  physiotherapy: { university: ["udem", "mcgill"], cegep: ["maisonneuve", "dawson", "john_abbott", "vanier"] },
  occupational_therapy: { university: ["udem", "mcgill"], cegep: ["maisonneuve", "dawson", "vanier"] },
  speech_language_pathology: { university: ["udem", "mcgill"], cegep: ["bois_de_boulogne", "vieux_montreal", "dawson"] },
  audiology: { university: ["udem", "mcgill"], cegep: ["bois_de_boulogne", "dawson"] },
  public_health: { university: ["udem", "mcgill", "uqam", "inrs"], cegep: ["bois_de_boulogne", "maisonneuve", "dawson"] },
  other: {
    university: ["udem", "mcgill", "uqam", "concordia", "polymtl", "ets", "inrs"],
    cegep: ["rosemont", "ahuntsic", "saint_laurent", "maisonneuve", "vanier", "john_abbott", "dawson", "vieux_montreal", "marie_victorin"],
  },
};
const schoolFor = (m: CohortMember, kind: "university" | "cegep") => {
  const pool = FIELD_SCHOOLS[m.fields[0]] ?? FIELD_SCHOOLS.other;
  const keys = pool[kind].length ? pool[kind] : FIELD_SCHOOLS.other[kind];
  return schoolByKey(pick(keys));
};

const SETTING_WORD: Record<string, { fr: string; en: string }> = {
  clsc: { fr: "en CLSC", en: "in a CLSC" },
  hospital: { fr: "en milieu hospitalier", en: "in a hospital" },
  chsld: { fr: "en CHSLD", en: "in long-term care" },
  gmf: { fr: "en GMF", en: "in a family medicine group" },
  rehab: { fr: "en réadaptation", en: "in rehabilitation" },
  youth_protection: { fr: "à la protection de la jeunesse", en: "in youth protection" },
  public_health: { fr: "en santé publique", en: "in public health" },
  community_org: { fr: "en milieu communautaire", en: "in a community organisation" },
  university: { fr: "à l'université", en: "at university" },
  cegep: { fr: "au cégep", en: "at a CEGEP" },
  research_centre: { fr: "en recherche", en: "in research" },
  private_practice: { fr: "en pratique privée", en: "in private practice" },
};

// ---------------------------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------------------------
const degree = (m: CohortMember): string => {
  const w = fieldWord(m);
  const fr = m.lang === "fr";
  switch (m.level) {
    case "dec":
      return fr ? "DEC en sciences de la nature" : "DEC in Health Science";
    case "dec_tech":
      return fr ? `DEC technique en ${w}` : `DEC in ${w} technology`;
    case "bac":
      if (m.fields[0] === "medicine") return fr ? "Doctorat en médecine" : "Doctor of Medicine (MD)";
      if (m.fields[0] === "pharmacy") return fr ? "Doctorat de premier cycle en pharmacie" : "Doctor of Pharmacy (PharmD)";
      return fr ? `Baccalauréat en ${w}` : `Bachelor's degree in ${w}`;
    case "mast":
      return fr ? `Maîtrise en ${w}` : `Master's degree in ${w}`;
    case "doc":
      return fr ? `Doctorat en ${w}` : `Doctoral degree in ${w}`;
    case "residency":
      return fr ? "Résidence en médecine" : "Residency in medicine";
    default:
      return fr ? `Études en ${w}` : `Studies in ${w}`;
  }
};

/**
 * The qualification a working member already holds. Fifty-one members have no study record of
 * their own in this dataset, and a profile with no credential at all is not a realistic one.
 * This is a self-reported field, never a verified claim.
 */
const WORKER_QUALIFICATION: Record<string, { fr: string; en: string }> = {
  dec_tech: { fr: "DEC technique", en: "College technical diploma (DEC)" },
  bac: { fr: "Baccalauréat", en: "Bachelor's degree" },
  mast: { fr: "Maîtrise", en: "Master's degree" },
  doc: { fr: "Doctorat", en: "Doctoral degree" },
};
/** Which level each job title normally requires in Quebec. */
const TITLE_LEVEL: Record<string, keyof typeof WORKER_QUALIFICATION> = {
  inf_aux: "dec_tech", inf_tech: "dec_tech", cepi: "bac", inf_clin: "bac", inf_soins_dom: "bac",
  inf_perinat: "bac", inf_scolaire: "bac", inf_urgence: "bac", inf_si: "bac", inf_bloc: "bac",
  inf_onco: "bac", inf_psy: "bac", inf_ped: "bac", aic: "bac", ips: "mast", cons_soins: "mast",
  pci: "bac", arh: "bac", ts: "bac", ts_hosp: "bac", tts: "dec_tech", interv_psy: "bac",
  tes: "dec_tech", psychoed: "mast", psy: "doc", neuropsy: "doc", dpj: "bac", org_comm: "bac",
  ergo: "mast", ergo_dom: "mast", physio: "mast", trp: "dec_tech", ortho: "mast", audio: "mast",
  pharm: "doc", atp: "dec_tech", resident: "doc", md_famille: "doc", inhalo: "dec_tech",
  tab: "dec_tech", tim: "dec_tech", nutri: "bac", pab: "dec_tech", appr: "mast", epidemio: "doc",
  coord_rech: "bac", prof_assoc: "doc", prof_cegep: "mast", charge_cours: "mast", prof_clin: "doc",
};
const workerQualification = (m: CohortMember): string | null => {
  if (!m.title) return null;
  const level = TITLE_LEVEL[m.title];
  if (!level) return null;
  const base = WORKER_QUALIFICATION[level][m.lang];
  const w = fieldWord(m);
  return (m.lang === "fr" ? `${base} en ${w}` : `${base} in ${w}`).slice(0, 120);
};

const headlineFor = (m: CohortMember): string | null => {
  if (has(m, "n")) return null;
  const fr = m.lang === "fr";
  const p = place(m);
  const t = titleOf(m);
  if (m.memberType === "undergraduate_student" || m.memberType === "graduate_student") {
    const school = m.school ? (fr ? schoolByKey(m.school).nameFr : schoolByKey(m.school).nameEn) : "";
    const base = fr
      ? `Étudiant${m.g === "f" ? "e" : ""} en ${fieldWord(m)}`
      : `${fieldWord(m).replace(/^./, (c) => c.toUpperCase())} student`;
    const withPlace = school ? (fr ? `${base} à ${school}` : `${base} at ${school}`) : base;
    return withPlace.slice(0, 120);
  }
  if (m.memberType === "recent_graduate") {
    const s = p ? (fr ? ` · ${p.name}` : ` · ${p.name}`) : "";
    return `${t}${s}`.slice(0, 120);
  }
  if (!p) return t.slice(0, 120);
  return `${t} · ${p.name}`.slice(0, 120);
};

const bioFor = (m: CohortMember): string | null => {
  if (has(m, "e")) return null;
  const fr = m.lang === "fr";
  const p = place(m);
  const w = fieldWord(m);
  const setting = p ? SETTING_WORD[p.kind][m.lang] : "";
  const parts: string[] = [];

  if (m.memberType === "undergraduate_student" || m.memberType === "graduate_student") {
    const yr = m.year ?? 1;
    parts.push(
      fr
        ? `${yr}e année en ${w}. J'apprends surtout en stage, et je viens ici pour poser des questions que je n'ose pas toujours poser sur le plancher.`
        : `Year ${yr} in ${w}. Most of what I learn comes from placements, and I am here to ask the questions I do not always ask on the floor.`,
    );
    if (has(m, "a") && p) {
      parts.push(fr ? `Je travaille en parallèle ${setting}.` : `I also work ${setting}.`);
    }
    if (has(m, "s")) {
      parts.push(
        fr
          ? "Je cherche quelqu'un de plus expérimenté à qui parler de la suite."
          : "I am looking for someone further along to talk to about what comes next.",
      );
    }
  } else if (m.memberType === "educator") {
    parts.push(
      fr
        ? `J'enseigne en ${w}. Je vois passer des cohortes entières qui arrivent en stage sans savoir à quoi s'attendre, et c'est surtout de ça que je parle ici.`
        : `I teach ${w}. I watch whole cohorts arrive on placement with no idea what to expect, and that is mostly what I talk about here.`,
    );
  } else if (m.memberType === "researcher") {
    parts.push(
      fr
        ? `Je travaille en recherche ${p ? `au ${p.name}` : ""}. Je m'intéresse à ce qui se passe entre les données et la pratique réelle.`.replace(/\s+/g, " ")
        : `I work in research${p ? ` at ${p.name}` : ""}. What interests me is the gap between the data and what actually happens in practice.`,
    );
  } else {
    parts.push(
      fr
        ? `${titleOf(m)} ${setting}. ${
            p?.kind === "clsc"
              ? "Le travail de première ligne est mal compris : on voit les gens chez eux, dans leur vraie vie, pas dans une chambre d'hôpital."
              : "J'aime mon milieu, même les jours où il est lourd."
          }`
        : `${titleOf(m)} ${setting}. ${
            p?.kind === "clsc"
              ? "First-line work is poorly understood: we see people at home, in their actual lives, not in a hospital room."
              : "I like where I work, even on the heavy days."
          }`,
    );
    if (has(m, "m")) {
      parts.push(
        fr
          ? `Ouvert${m.g === "f" ? "e" : ""} à accompagner des étudiants et des nouveaux diplômés. Je ne suis pas ${
              m.g === "f" ? "superviseure" : "superviseur"
            } clinique.`
          : "Open to supporting students and new graduates. I am not a clinical supervisor.",
      );
    }
    if (has(m, "a")) {
      parts.push(fr ? "Je poursuis des études à temps partiel." : "I am studying part-time alongside work.");
    }
  }
  return parts.join(" ").slice(0, 1000);
};

type Row = Record<string, unknown>;
const profiles: Row[] = [];
const onboarding: Row[] = [];
const education: Row[] = [];
const experience: Row[] = [];
const skills: Row[] = [];

const SKILL_POOL: Record<string, string[]> = {
  nursing: ["Évaluation clinique", "Soins de plaies", "Triage", "Enseignement au patient", "Pharmacologie", "Soins à domicile", "Documentation clinique"],
  medicine: ["Anamnèse", "Examen physique", "Raisonnement clinique", "Présentation de cas"],
  psychology: ["Entretien clinique", "Évaluation psychométrique", "Thérapie cognitivo-comportementale", "Rédaction de rapports"],
  social_work: ["Évaluation psychosociale", "Intervention de crise", "Défense des droits", "Travail en interdisciplinarité", "Référencement"],
  pharmacy: ["Revue de médication", "Conseil au patient", "Interactions médicamenteuses"],
  physiotherapy: ["Évaluation fonctionnelle", "Thérapie manuelle", "Prescription d'exercices", "Rééducation à la marche"],
  occupational_therapy: ["Évaluation à domicile", "Adaptation du domicile", "Aides techniques", "Autonomie fonctionnelle"],
  speech_language_pathology: ["Évaluation du langage", "Dysphagie", "Intervention précoce"],
  audiology: ["Audiométrie", "Appareillage auditif", "Dépistage néonatal"],
  public_health: ["Épidémiologie", "Analyse de données", "Promotion de la santé", "Évaluation de programme"],
  other: ["Travail d'équipe", "Communication", "Gestion du temps", "Prélèvements", "Assurance qualité"],
};
const INTEREST_POOL = [
  "Santé communautaire", "Équité en santé", "Santé mentale", "Gériatrie", "Pédiatrie", "Soins palliatifs",
  "Premières lignes", "Interdisciplinarité", "Mentorat", "Francisation", "Santé des migrants", "Soins à domicile",
];
const MENTOR_AREA_POOL = [
  "Transition études-travail", "Préparation aux stages", "Examen de l'OIIQ", "Choix de spécialité",
  "Premier emploi", "Épuisement professionnel", "Retour aux études", "Immigration et équivalences",
];

for (const m of COHORT) {
  const complete = !has(m, "i");
  const createdAt = iso(daysAgo(int(10, 400), 24));
  profiles.push({
    _slug: m.slug,
    username: complete ? m.slug.slice(0, 30) : null,
    first_name: m.first,
    last_name: m.last,
    headline: complete ? headlineFor(m) : null,
    bio: complete ? bioFor(m) : null,
    member_type: m.memberType,
    fields: m.fields,
    institution: m.school ? (m.lang === "fr" ? schoolByKey(m.school).nameFr : schoolByKey(m.school).nameEn).slice(0, 120) : place(m)?.name.slice(0, 120) ?? null,
    qualification: m.level ? degree(m).slice(0, 120) : workerQualification(m),
    specialty: m.title ? titleOf(m).slice(0, 120) : null,
    career_stage: m.stage,
    country: "CA",
    location_label: complete ? locationLabel(m) : null,
    profile_visibility: has(m, "p") ? "connections" : "members",
    directory_listed: !has(m, "u"),
    // These two live on profiles, not onboarding_preferences: they are member-visible by design,
    // which is what lets the product list self-reported mentors.
    looking_for_mentorship: has(m, "s"),
    open_to_mentor: has(m, "m"),
    onboarding_completed: complete,
    created_at: createdAt,
  });

  // Private answers. onboarding_preferences holds only these two columns; the mentorship flags
  // are on the profile above, and the email never leaves auth.users.
  onboarding.push({
    _slug: m.slug,
    city: sectorOf(m).slice(0, 80),
    purposes: some(
      ["build_network", "find_mentor", "become_mentor", "connect_students", "learn_share", "find_jobs", "join_communities"],
      int(2, 4),
    ),
  });

  // Education: the current programme, plus the one before it for anyone past CEGEP.
  if (m.school && m.level) {
    const sch = schoolByKey(m.school);
    const studying = m.memberType === "undergraduate_student" || m.memberType === "graduate_student";
    const startYear = studying ? 2026 - (m.year ?? 1) + 1 : int(2017, 2023);
    education.push({
      _slug: m.slug,
      institution: (m.lang === "fr" ? sch.nameFr : sch.nameEn).slice(0, 120),
      qualification: degree(m).slice(0, 120),
      field_of_study: fieldWord(m).slice(0, 120),
      start_year: startYear,
      end_year: studying ? null : startYear + (m.level === "mast" ? 2 : m.level === "dec_tech" ? 3 : 4),
      currently_studying: studying,
      description: null,
    });
    if (m.level === "bac" || m.level === "mast" || m.level === "doc" || m.level === "residency") {
      const cegep = schoolFor(m, "cegep");
      education.push({
        _slug: m.slug,
        institution: (m.lang === "fr" ? cegep.nameFr : cegep.nameEn).slice(0, 120),
        qualification: m.lang === "fr" ? "DEC en sciences de la nature" : "DEC in Health Science",
        field_of_study: null,
        start_year: startYear - 3,
        end_year: startYear - 1,
        currently_studying: false,
        description: null,
      });
    }
  }

  // Experience: the current job, a placement for students, and a previous job where defined.
  const p = place(m);
  /** Days since the current job began, so an earlier job can be placed before it. */
  let currentStartedDaysAgo: number | null = null;
  if (p && m.title) {
    const years = m.stage === "senior" ? int(12, 22) : m.stage === "mid_career" ? int(5, 12) : m.stage === "early_career" ? int(1, 5) : 1;
    currentStartedDaysAgo = years * 365 + int(0, 200);
    experience.push({
      _slug: m.slug,
      title: titleOf(m).slice(0, 120),
      organization: p.name.slice(0, 120),
      employment_type: m.memberType === "graduate_student" && m.level === "residency" ? "contract" : has(m, "a") ? "part_time" : pick(["full_time", "full_time", "part_time"]),
      start_date: dateOnly(daysAgo(currentStartedDaysAgo)),
      end_date: null,
      is_current: true,
      description: null,
    });
  }
  if (m.pastSetting && m.pastTitle) {
    const past = settingByKey(m.pastSetting);
    const [ff, mm, en] = TITLES[m.pastTitle];
    // It has to have ended before the current job started, or the profile contradicts itself.
    const endsBefore = (currentStartedDaysAgo ?? 400) + int(30, 200);
    const end = daysAgo(endsBefore);
    experience.push({
      _slug: m.slug,
      title: (m.lang === "en" ? en : m.g === "f" ? ff : mm).slice(0, 120),
      organization: past.name.slice(0, 120),
      employment_type: "full_time",
      start_date: dateOnly(new Date(end.getTime() - int(700, 1800) * DAY)),
      end_date: dateOnly(end),
      is_current: false,
      description: null,
    });
  }
  // A working member who is not currently studying still has a degree behind them, and it has to
  // have finished before their first job: an earlier version put a bachelor's in 2016 on someone
  // already working under the bachelor's-level title in 2010.
  if (!m.school && m.title) {
    const level = TITLE_LEVEL[m.title];
    const q = workerQualification(m);
    if (level && q) {
      const own = experience.filter((x) => x._slug === m.slug);
      const earliestJobYear = own.length
        ? Math.min(...own.map((x) => Number((x.start_date as string).slice(0, 4))))
        : 2026 - int(2, 20);
      const endYear = earliestJobYear - int(0, 2);
      const span = level === "dec_tech" ? 3 : level === "doc" ? 6 : level === "mast" ? 2 : 3;
      const sch = schoolFor(m, level === "dec_tech" ? "cegep" : "university");
      education.push({
        _slug: m.slug,
        institution: (m.lang === "fr" ? sch.nameFr : sch.nameEn).slice(0, 120),
        qualification: q,
        field_of_study: fieldWord(m).slice(0, 120),
        start_year: endYear - span,
        end_year: endYear,
        currently_studying: false,
        description: null,
      });
    }
  }

  if ((m.memberType === "undergraduate_student" || m.memberType === "graduate_student") && !has(m, "i") && chance(0.75)) {
    const host = pick(ALL_SETTINGS.filter((s) => s.kind === "clsc" || s.kind === "hospital"));
    const end = daysAgo(int(30, 500));
    experience.push({
      _slug: m.slug,
      title: (m.lang === "fr" ? `Stage en ${fieldWord(m)}` : `Placement in ${fieldWord(m)}`).slice(0, 120),
      organization: host.name.slice(0, 120),
      employment_type: "placement",
      start_date: dateOnly(new Date(end.getTime() - int(40, 120) * DAY)),
      end_date: dateOnly(end),
      is_current: false,
      description: null,
    });
  }

  // Tags
  if (!has(m, "i")) {
    for (const name of some(SKILL_POOL[m.fields[0]] ?? SKILL_POOL.other, int(2, 4))) {
      skills.push({ _slug: m.slug, name: name.slice(0, 40), kind: "skill" });
    }
    for (const name of some(INTEREST_POOL, int(1, 3))) {
      skills.push({ _slug: m.slug, name: name.slice(0, 40), kind: "interest" });
    }
    if (has(m, "m")) {
      for (const name of some(MENTOR_AREA_POOL, int(1, 3))) {
        skills.push({ _slug: m.slug, name: name.slice(0, 40), kind: "mentorship_area" });
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Chronology post-pass
// ---------------------------------------------------------------------------------------------
// A finished degree cannot end after the member's first real job starts. The worker path already
// places the degree from the job dates, but members who are still listed against a school -- the
// recent graduates -- get their years from the study path, which does not know the job. Rather
// than special-case them, shift any offending row back so the whole dataset obeys one rule.
for (const prof of profiles) {
  const slug = prof._slug as string;
  const jobs = experience.filter((x) => x._slug === slug && x.employment_type !== "placement");
  if (!jobs.length) continue;
  const firstJobYear = Math.min(...jobs.map((x) => Number((x.start_date as string).slice(0, 4))));
  for (const e of education) {
    if (e._slug !== slug || e.currently_studying) continue;
    const endYear = e.end_year as number | null;
    if (endYear === null || endYear <= firstJobYear) continue;
    const span = endYear - (e.start_year as number);
    e.end_year = firstJobYear;
    e.start_year = firstJobYear - span;
  }
}

// ---------------------------------------------------------------------------------------------
// Activity: what the members actually do
// ---------------------------------------------------------------------------------------------
// Only members who finished onboarding take part. `private.is_member()` requires it, so a member
// flagged incomplete cannot post, comment, like, join or message -- and should not appear to.
const actors: Actor[] = COHORT.filter((m) => !has(m, "i")).map((m) => ({
  slug: m.slug,
  lang: m.lang,
  g: m.g,
  memberType: m.memberType,
  stage: m.stage,
  field: m.fields[0],
  settingKind: place(m)?.kind ?? null,
  institutionSlug: m.school ? schoolByKey(m.school).slug : null,
  isStudent: m.memberType === "undergraduate_student" || m.memberType === "graduate_student" || m.stage === "student",
  mentor: has(m, "m"),
  seeking: has(m, "s"),
}));
const activity = buildActivity(actors, {
  pick,
  some,
  chance,
  int,
  daysAgoIso: (n: number) => iso(daysAgo(n, 24)),
});

// ---------------------------------------------------------------------------------------------
// Validation against the real CHECK constraints
// ---------------------------------------------------------------------------------------------
const MEMBER_TYPES = ["undergraduate_student", "graduate_student", "recent_graduate", "healthcare_professional", "social_services_professional", "educator", "researcher", "other"];
const FIELDS = ["nursing", "medicine", "psychology", "social_work", "pharmacy", "physiotherapy", "occupational_therapy", "speech_language_pathology", "audiology", "public_health", "other"];
const STAGES = ["student", "new_graduate", "early_career", "mid_career", "senior", "other"];
const EMPLOYMENT = ["full_time", "part_time", "contract", "internship", "placement", "volunteer", "self_employed", "other"];
const PURPOSES = ["build_network", "find_mentor", "become_mentor", "connect_students", "learn_share", "find_jobs", "join_communities"];
const RESERVED = ["admin", "administrator", "medoras", "medyra", "support", "help", "moderator", "mod", "staff", "team", "official", "security", "root", "system", "null", "undefined", "login", "signup", "home", "onboarding", "settings", "api", "auth", "edit", "profile", "profiles", "new", "me", "about", "contact", "privacy", "terms"];

const issues: string[] = [];
const bad = (what: string) => issues.push(what);
const len = (v: unknown) => (typeof v === "string" ? [...v].length : 0);

const seenUsernames = new Set<string>();
for (const p of profiles) {
  const who = p._slug as string;
  const u = p.username as string | null;
  if (u !== null) {
    if (!/^[a-z0-9_]{3,30}$/.test(u)) bad(`${who}: username "${u}" fails the format constraint`);
    if (RESERVED.includes(u)) bad(`${who}: username "${u}" is reserved`);
    if (seenUsernames.has(u)) bad(`${who}: username "${u}" is not unique`);
    seenUsernames.add(u);
  }
  if (len(p.first_name) < 1 || len(p.first_name) > 60) bad(`${who}: first_name length ${len(p.first_name)}`);
  if (len(p.last_name) > 60) bad(`${who}: last_name length ${len(p.last_name)}`);
  if (p.headline !== null && len(p.headline) > 120) bad(`${who}: headline length ${len(p.headline)}`);
  if (p.bio !== null && len(p.bio) > 1000) bad(`${who}: bio length ${len(p.bio)}`);
  if (p.institution !== null && len(p.institution) > 120) bad(`${who}: institution length ${len(p.institution)}`);
  if (p.qualification !== null && len(p.qualification) > 120) bad(`${who}: qualification length ${len(p.qualification)}`);
  if (p.specialty !== null && len(p.specialty) > 120) bad(`${who}: specialty length ${len(p.specialty)}`);
  if (p.location_label !== null && len(p.location_label) > 80) bad(`${who}: location_label length ${len(p.location_label)}`);
  if (!MEMBER_TYPES.includes(p.member_type as string)) bad(`${who}: member_type ${String(p.member_type)}`);
  const fs = p.fields as string[];
  if (fs.length < 1 || fs.length > 5) bad(`${who}: ${fs.length} fields`);
  for (const f of fs) if (!FIELDS.includes(f)) bad(`${who}: field ${f}`);
  if (!STAGES.includes(p.career_stage as string)) bad(`${who}: career_stage ${String(p.career_stage)}`);
  if (!/^[A-Z]{2}$/.test(p.country as string)) bad(`${who}: country ${String(p.country)}`);
  if (p.onboarding_completed && (u === null || p.member_type === null || fs.length < 1 || p.career_stage === null || p.country === null)) {
    bad(`${who}: marked complete without the essentials`);
  }
}
for (const o of onboarding) {
  const who = o._slug as string;
  if (len(o.city) > 80) bad(`${who}: onboarding city length ${len(o.city)}`);
  for (const pu of o.purposes as string[]) if (!PURPOSES.includes(pu)) bad(`${who}: purpose ${pu}`);
}
for (const e of education) {
  const who = e._slug as string;
  if (len(e.institution) < 1 || len(e.institution) > 120) bad(`${who}: education institution length ${len(e.institution)}`);
  if (len(e.qualification) < 1 || len(e.qualification) > 120) bad(`${who}: education qualification length ${len(e.qualification)}`);
  if (e.field_of_study !== null && len(e.field_of_study) > 120) bad(`${who}: field_of_study length`);
  const sy = e.start_year as number | null;
  const ey = e.end_year as number | null;
  if (sy !== null && (sy < 1940 || sy > 2100)) bad(`${who}: start_year ${sy}`);
  if (ey !== null && (ey < 1940 || ey > 2100)) bad(`${who}: end_year ${ey}`);
  if (sy !== null && ey !== null && ey < sy) bad(`${who}: end_year ${ey} before start_year ${sy}`);
  if (e.currently_studying && ey !== null) bad(`${who}: currently_studying with an end_year`);
}
for (const x of experience) {
  const who = x._slug as string;
  if (len(x.title) < 1 || len(x.title) > 120) bad(`${who}: experience title length ${len(x.title)} ("${String(x.title)}")`);
  if (len(x.organization) < 1 || len(x.organization) > 120) bad(`${who}: organization length ${len(x.organization)} ("${String(x.organization)}")`);
  if (x.employment_type !== null && !EMPLOYMENT.includes(x.employment_type as string)) bad(`${who}: employment_type ${String(x.employment_type)}`);
  const sd = x.start_date as string;
  const ed = x.end_date as string | null;
  if (sd < "1940-01-01" || sd > "2100-12-31") bad(`${who}: start_date ${sd}`);
  if (ed !== null && ed < sd) bad(`${who}: end_date ${ed} before start_date ${sd}`);
  if (x.is_current && ed !== null) bad(`${who}: is_current with an end_date`);
}
for (const s of skills) {
  const who = s._slug as string;
  const n = s.name as string;
  if (len(n) < 2 || len(n) > 40) bad(`${who}: tag "${n}" length ${len(n)}`);
  if (n !== n.trim()) bad(`${who}: tag "${n}" is not trimmed`);
  if (/[<>]/.test(n)) bad(`${who}: tag "${n}" contains markup`);
  if (!["skill", "interest", "mentorship_area"].includes(s.kind as string)) bad(`${who}: tag kind ${String(s.kind)}`);
}

// ---------------------------------------------------------------------------------------------
// Coverage matrix
// ---------------------------------------------------------------------------------------------
const tally = <T extends string>(xs: T[]) => {
  const out: Record<string, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return out;
};
const coverage = {
  members: COHORT.length,
  memberType: tally(COHORT.map((m) => m.memberType)),
  careerStage: tally(COHORT.map((m) => m.stage)),
  primaryField: tally(COHORT.map((m) => m.fields[0])),
  language: tally(COHORT.map((m) => m.lang)),
  settingKind: tally(COHORT.map((m) => place(m)?.kind ?? "none")),
  borough: tally(COHORT.map((m) => sectorOf(m))),
  schools: tally(COHORT.filter((m) => m.school).map((m) => m.school as string)),
  titles: tally(COHORT.filter((m) => m.title).map((m) => m.title as string)),
  flags: tally(COHORT.flatMap((m) => [...m.flags])),
};

// ---------------------------------------------------------------------------------------------
// Write it out
// ---------------------------------------------------------------------------------------------
const outDir = path.join(process.cwd(), "scripts", ".montreal-dataset");
mkdirSync(outDir, { recursive: true });

const dataset = {
  _meta: {
    generatedAt: iso(NOW),
    seed: SEED,
    applied: false,
    note: "Fictional members. Nothing here has been sent to Supabase. Organisation names are real-world context only.",
    counts: {
      profiles: profiles.length,
      onboarding_preferences: onboarding.length,
      profile_education: education.length,
      profile_experience: experience.length,
      profile_skills: skills.length,
      operations: activity.operations.length,
    },
    operationCounts: activity.counts,
  },
  coverage,
  profiles,
  onboarding_preferences: onboarding,
  profile_education: education,
  profile_experience: experience,
  profile_skills: skills,
  // Ordered operations rather than rows: most of this cannot be inserted directly. See activity.ts.
  operations: activity.operations,
};
writeFileSync(path.join(outDir, "dataset.json"), JSON.stringify(dataset, null, 2));
writeFileSync(path.join(outDir, "issues.txt"), issues.length ? issues.join("\n") + "\n" : "No constraint violations.\n");

// A readable preview.
const md: string[] = [];
md.push("# Montreal dataset — preview");
md.push("");
md.push(`Generated ${iso(NOW).slice(0, 10)} from seed ${SEED}. **Nothing has been written to Supabase.**`);
md.push("");
md.push("Every member is fictional. Hospital, CLSC and school names are real, used the same way");
md.push("`scripts/seed/people.ts` already uses them: as context for people who do not exist.");
md.push("");
md.push("## What is in it");
md.push("");
md.push("| Table | Rows |");
md.push("| --- | --- |");
for (const [k, v] of Object.entries(dataset._meta.counts)) md.push(`| \`${k}\` | ${v} |`);
md.push("");
md.push(`Constraint check: **${issues.length === 0 ? "all rows valid" : `${issues.length} problems, see issues.txt`}**`);
md.push("");
md.push("The real arbiter is `scripts/seed/montreal/schema-check.test.ts`, which runs the migrations in");
md.push("PGlite and performs every operation below as the member who performs it, with RLS on. The");
md.push("constraint list above is a transcription and can drift; that test cannot.");
md.push("");

const section = (title: string, obj: Record<string, number>) => {
  md.push(`### ${title}`);
  md.push("");
  const entries = Object.entries(obj).sort((a, b) => b[1] - a[1]);
  md.push(entries.map(([k, v]) => `\`${k}\` ${v}`).join(" · "));
  md.push("");
};
md.push("## Coverage");
md.push("");
section("Member type", coverage.memberType);
section("Career stage", coverage.careerStage);
section("Primary field", coverage.primaryField);
section("Work setting", coverage.settingKind);
section("Language", coverage.language);
section("Borough", coverage.borough);
section("Coverage flags", coverage.flags);

md.push("## Sample profiles");
md.push("");
const samples = ["veronique_lanthier", "ines_ferreira", "chelsea_odonnell", "ahmed_benkirane", "christopher_lavallee", "marie_soleil_dupuis_lafontaine"];
for (const slug of samples) {
  const p = profiles.find((x) => x._slug === slug);
  if (!p) continue;
  const m = COHORT.find((x) => x.slug === slug)!;
  md.push(`### ${p.first_name} ${p.last_name}  \`@${String(p.username)}\``);
  md.push("");
  md.push(`- **${String(p.headline ?? "(no headline)")}**`);
  md.push(`- ${String(p.member_type)} · ${String(p.career_stage)} · ${(p.fields as string[]).join(", ")} · ${String(p.location_label)}`);
  md.push(`- Qualification: ${String(p.qualification ?? "—")} | Title: ${String(p.specialty ?? "—")}`);
  md.push(`- Visibility: ${String(p.profile_visibility)}, listed in directory: ${String(p.directory_listed)}`);
  md.push(`- Flags: \`${m.flags || "none"}\``);
  md.push("");
  md.push(`> ${String(p.bio ?? "(no bio)")}`);
  md.push("");
  const ed = education.filter((e) => e._slug === slug);
  const ex = experience.filter((e) => e._slug === slug);
  const tg = skills.filter((e) => e._slug === slug);
  if (ed.length) {
    md.push("Education:");
    for (const e of ed) md.push(`- ${String(e.qualification)} — ${String(e.institution)} (${String(e.start_year)}–${e.end_year === null ? "present" : String(e.end_year)})`);
    md.push("");
  }
  if (ex.length) {
    md.push("Experience:");
    for (const e of ex) md.push(`- ${String(e.title)} — ${String(e.organization)} · ${String(e.employment_type)} · ${String(e.start_date)} → ${e.end_date === null ? "present" : String(e.end_date)}`);
    md.push("");
  }
  if (tg.length) {
    md.push(`Tags: ${tg.map((t) => `${String(t.name)} _(${String(t.kind)})_`).join(", ")}`);
    md.push("");
  }
}

md.push("## Workplaces used");
md.push("");
md.push(`${ALL_SETTINGS.filter((s) => s.kind === "clsc").length} CLSCs, ${ALL_SETTINGS.filter((s) => s.kind === "hospital").length} hospitals, and ${ALL_SETTINGS.filter((s) => !["clsc", "hospital"].includes(s.kind)).length} other settings (CHSLD, GMF, rehabilitation, youth protection, public health, community, research, private practice).`);
md.push("");
md.push("## Activity");
md.push("");
md.push("Most of this cannot be written as rows. The schema only lets a client create forum content,");
md.push("conversations, participants, join decisions, role changes, mentorship decisions and");
md.push("verification steps through `security definer` functions, so the dataset is an **ordered list");
md.push("of operations** -- who does what, when -- rather than a table dump. `notifications` is");
md.push("deliberately absent: it has no insert grant and every row comes from a trigger, so those");
md.push("appear on their own as these operations run.");
md.push("");
md.push("| Operation | Count |");
md.push("| --- | --- |");
for (const [k, v] of Object.entries(activity.counts).sort((a, b) => b[1] - a[1])) md.push(`| \`${k}\` | ${v} |`);
md.push("");
md.push(`Total: **${activity.operations.length} operations** by ${actors.length} participating members.`);
md.push("");

md.push("### Communities");
md.push("");
md.push("| Community | Kind | Visibility | Members |");
md.push("| --- | --- | --- | --- |");
for (const c of activity.communities) {
  const meta = COMMUNITIES.find((x) => x.slug === c.slug)!;
  md.push(`| ${meta.name.fr} | ${meta.kind} | ${c.visibility} | ${c.members.length} |`);
}
md.push("");
md.push("A private community cannot be joined directly, so its members arrive through a request and a");
md.push("moderator's decision. Some requests are left pending on purpose.");
md.push("");

md.push("### Sample feed posts");
md.push("");
for (const o of activity.operations.filter((x) => x.op === "insert" && x.table === "posts").slice(0, 4)) {
  if (o.op !== "insert") continue;
  const who = profiles.find((p) => p._slug === o.as);
  md.push(`**${String(who?.first_name)} ${String(who?.last_name)}** · \`${String(o.row.category)}\` · ${o.at.slice(0, 10)}${o.row.community_id === null ? "" : " · in a community"}`);
  md.push("");
  for (const line of String(o.row.body).split("\n")) md.push(line.trim() ? `> ${line}` : ">");
  md.push("");
}

md.push("### Sample forum question");
md.push("");
const firstQ = activity.operations.find((x) => x.op === "call" && x.fn === "ask_question");
if (firstQ && firstQ.op === "call") {
  const anon = firstQ.args[4] === true;
  md.push(`Topic \`${String(firstQ.args[0])}\` · kind \`${String(firstQ.args[1])}\` · ${anon ? "**anonymous**" : "signed"}`);
  md.push("");
  md.push(`**${String(firstQ.args[2])}**`);
  md.push("");
  md.push(`> ${String(firstQ.args[3])}`);
  md.push("");
}
const anonCount = activity.operations.filter((x) => x.op === "call" && (x.fn === "ask_question" || x.fn === "post_answer" || x.fn === "post_reply") && x.args.at(-1) === true).length;
md.push(`${anonCount} pieces of forum content are anonymous. For those the content row carries`);
md.push("`author_id = null` and the writer exists only in `forum_identity`, which the function writes");
md.push("in the same transaction. The dataset never records the writer anywhere else.");
md.push("");

md.push("### Mentorship and messaging");
md.push("");
md.push(`${activity.mentors.length} members list as mentors. Expertise, experience and organisation are self-declared;`);
md.push("every listing sets `acknowledged` (the schema refuses false), which is the mentor confirming");
md.push("the listing is not clinical supervision. Requests end in accepted, declined or still pending.");
md.push("");
md.push(`${activity.conversations.length} conversations. A first message to someone who is not a connection is a message`);
md.push("request: one in the set is accepted, one declined, one left pending.");
md.push("");

md.push("### Verification requests");
md.push("");
const svr = activity.operations.filter((x) => x.op === "call" && x.fn === "start_student_verification").length;
md.push(`${svr} students start a request, spread across draft, email step done, evidence attached and`);
md.push("submitted. **None is approved.** Approval is a reviewer's decision taken by a person in the");
md.push("app, and a dataset must not fabricate a credential. Every request uses the general");
md.push("`CURRENT_STUDENT` claim and `OFFICIAL_ATTESTATION_REVIEW`: the other methods are offered only");
md.push("where an institution's procedure has been checked, and the program claim needs a reviewed");
md.push("program row the registry does not have yet. The evidence digest is a placeholder; no file");
md.push("exists and none is ever fetched.");
md.push("");

md.push("## What is still not here");
md.push("");
md.push("- `notifications` (trigger-only, by design -- see above).");
md.push("- Moderation decisions. Six reports are filed and left in the queue; claiming, actioning and");
md.push("  suspending are staff actions, and the dataset does not pretend a reviewer has acted.");
md.push("- Approved verification credentials, for the same reason.");
md.push("- Community bans and post removals: the functions exist, but a removal with no real incident");
md.push("  behind it is noise in an append-only audit log.");
md.push("- Text reuse: comments come from 24 lines and forum replies from 6, each written in both");
md.push("  languages, so short acknowledgements repeat across the feed. Posts, forum questions and");
md.push("  forum answers are each used at most once per language, and no two members tell the same");
md.push("  story.");
md.push("");
md.push("## Still open");
md.push("");
md.push("Whether this set joins the existing 100-member cast in `scripts/seed/people.ts` or replaces it.");
md.push("It is built additively and no username, name or community slug collides either way.");
md.push("");
writeFileSync(path.join(outDir, "PREVIEW.md"), md.join("\n"));

console.log(`Members:        ${profiles.length}`);
console.log(`Education rows: ${education.length}`);
console.log(`Experience:     ${experience.length}`);
console.log(`Tags:           ${skills.length}`);
console.log(`Operations:     ${activity.operations.length}`);
console.log(`Issues:         ${issues.length}`);
if (issues.length) {
  console.log("");
  for (const i of issues.slice(0, 25)) console.log(`  ${i}`);
  if (issues.length > 25) console.log(`  ... and ${issues.length - 25} more`);
}
console.log(`\nWritten to ${outDir}`);
