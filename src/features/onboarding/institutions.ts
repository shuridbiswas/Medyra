/**
 * Suggestions for the "where do you study or work" question. The answer stays free text in
 * `profiles.institution` (self-reported, never a verification claim), so anything missing here
 * can still be typed.
 */

/** Same names as the `academic_institutions` registry (institutions.test.ts compares them). */
export const UNIVERSITIES = [
  "Université de Montréal",
  "McGill University",
  "UQAM",
  "Concordia University",
  "Université de Sherbrooke",
  "Université Laval",
  "UQTR",
  "UQO",
  "INRS",
  "Polytechnique Montréal",
  "ÉTS",
  "HEC Montréal",
] as const;

export const COLLEGES = [
  "Dawson College",
  "Vanier College",
  "John Abbott College",
  "Collège Ahuntsic",
  "Cégep Édouard-Montpetit",
  "Collège de Maisonneuve",
  "Collège Montmorency",
  "Collège de Rosemont",
  "Collège de Bois-de-Boulogne",
  "Cégep de Saint-Laurent",
  "Cégep du Vieux Montréal",
] as const;

/**
 * Hospitals on the island of Montreal, including specialised and rehabilitation institutes.
 * Checked on official network and hospital pages on 2026-12-07, except the entries under
 * UNCONFIRMED_HOSPITALS.
 */
const CONFIRMED_HOSPITALS = [
  "Centre hospitalier de l'Université de Montréal (CHUM)",
  "CHU Sainte-Justine",
  "Montreal General Hospital (MUHC)",
  "Royal Victoria Hospital (MUHC)",
  "Montreal Children's Hospital (MUHC)",
  "Montreal Neurological Hospital (MUHC)",
  "Lachine Hospital (MUHC)",
  "Centre hospitalier de St. Mary",
  "Hôpital général du Lakeshore",
  "Hôpital de LaSalle",
  "Institut universitaire en santé mentale Douglas",
  "Hôpital Notre-Dame",
  "Hôpital de Verdun",
  "Hôpital chinois de Montréal",
  "Institut universitaire de gériatrie de Montréal",
  "Institut de réadaptation Gingras-Lindsay-de-Montréal",
  "Hôpital Maisonneuve-Rosemont",
  "Hôpital Santa Cabrini",
  "Institut universitaire en santé mentale de Montréal",
  "Hôpital du Sacré-Cœur-de-Montréal",
  "Hôpital Jean-Talon",
  "Hôpital Fleury",
  "Hôpital en santé mentale Albert-Prévost",
  "Hôpital en santé mentale Rivière-des-Prairies",
  "Institut de cardiologie de Montréal",
  "Institut national de psychiatrie légale Philippe-Pinel",
  "Centre de réadaptation Marie Enfant",
];

/** Not yet checked on an official page. Confirm these before launch. */
const UNCONFIRMED_HOSPITALS = [
  "Jewish General Hospital",
  "Shriners Hospital for Children",
  "Hôpital Marie-Clarac",
  "Hôpital de réadaptation Villa Medica",
  "Mount Sinai Hospital Montreal",
  "Catherine Booth Hospital",
  "Richardson Hospital",
];

export const MONTREAL_HOSPITALS: readonly string[] = [
  ...CONFIRMED_HOSPITALS,
  ...UNCONFIRMED_HOSPITALS,
].sort((a, b) => a.localeCompare(b, "fr"));

export type InstitutionGroup = { label: string; options: readonly string[] };

const SCHOOLS: InstitutionGroup[] = [
  { label: "Universities", options: UNIVERSITIES },
  { label: "CEGEPs and colleges", options: COLLEGES },
];
const HOSPITALS: InstitutionGroup[] = [
  { label: "Montreal hospitals", options: MONTREAL_HOSPITALS },
];

const STUDENT_TYPES = ["undergraduate_student", "graduate_student"];
const WORKER_TYPES = ["healthcare_professional", "social_services_professional"];

/** Students see schools, workers see hospitals, everyone else sees both. */
export function institutionChoices(memberType: string): {
  label: string;
  groups: InstitutionGroup[];
} {
  if (STUDENT_TYPES.includes(memberType)) return { label: "School", groups: SCHOOLS };
  if (WORKER_TYPES.includes(memberType))
    return { label: "Hospital or organization", groups: HOSPITALS };
  return { label: "Institution or organization", groups: [...SCHOOLS, ...HOSPITALS] };
}
