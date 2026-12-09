/**
 * Montreal work and study settings, used as real-world context for fictional members.
 *
 * The existing cast in scripts/seed/people.ts names hospitals and CIUSSS bodies but no CLSC at
 * all, so community and first-line work is absent from the development data. This file adds the
 * settings a Montreal health or social services worker actually works in: CLSCs, hospitals,
 * CHSLDs, GMFs, rehabilitation centres, youth protection, public health and community groups.
 *
 * HONESTY NOTE. These are real organisations, used the same way the existing seed uses them: as
 * geographic and professional context for people who do not exist. Nothing here implies any
 * relationship with Medyra, and no organisation has been contacted. Quebec's health network was
 * reorganised under Santé Québec in 2024 and site names move between administrative bodies, so
 * treat the CIUSSS groupings below as approximate. They are good enough for development data and
 * must not be published as a directory or used to tell a member which body runs a site.
 */

export type SettingKind =
  | "clsc"
  | "hospital"
  | "chsld"
  | "gmf"
  | "rehab"
  | "youth_protection"
  | "public_health"
  | "community_org"
  | "university"
  | "cegep"
  | "research_centre"
  | "private_practice";

export type Setting = {
  /** Stable key used by the cohort to point at a workplace. */
  key: string;
  /** The name as a member would write it on their profile (<= 120 chars, the column limit). */
  name: string;
  kind: SettingKind;
  /** Montreal borough or sector, for the coarse location_label. Never an address. */
  sector: string;
  /** Administrative body, where one applies. Approximate: see the honesty note above. */
  network?: string;
};

const S = (key: string, name: string, kind: SettingKind, sector: string, network?: string): Setting =>
  ({ key, name, kind, sector, network });

const CCSMTL = "CIUSSS du Centre-Sud-de-l'Île-de-Montréal";
const CEMTL = "CIUSSS de l'Est-de-l'Île-de-Montréal";
const NIM = "CIUSSS du Nord-de-l'Île-de-Montréal";
const OIM = "CIUSSS de l'Ouest-de-l'Île-de-Montréal";
const COMTL = "CIUSSS du Centre-Ouest-de-l'Île-de-Montréal";

/** CLSCs: first-line community services. Home care, perinatal, youth clinics, vaccination. */
export const CLSCS: Setting[] = [
  S("clsc_faubourgs", "CLSC des Faubourgs", "clsc", "Ville-Marie", CCSMTL),
  S("clsc_plateau", "CLSC du Plateau-Mont-Royal", "clsc", "Le Plateau-Mont-Royal", CCSMTL),
  S("clsc_verdun", "CLSC de Verdun", "clsc", "Verdun", CCSMTL),
  S("clsc_saint_henri", "CLSC de Saint-Henri", "clsc", "Le Sud-Ouest", CCSMTL),
  S("clsc_hochelaga", "CLSC de Hochelaga-Maisonneuve", "clsc", "Mercier–Hochelaga-Maisonneuve", CEMTL),
  S("clsc_rosemont", "CLSC de Rosemont", "clsc", "Rosemont–La Petite-Patrie", CEMTL),
  S("clsc_saint_leonard", "CLSC de Saint-Léonard", "clsc", "Saint-Léonard", CEMTL),
  S("clsc_anjou", "CLSC de Mercier-Est–Anjou", "clsc", "Anjou", CEMTL),
  S("clsc_montreal_nord", "CLSC de Montréal-Nord", "clsc", "Montréal-Nord", NIM),
  S("clsc_ahuntsic", "CLSC d'Ahuntsic", "clsc", "Ahuntsic-Cartierville", NIM),
  S("clsc_cartierville", "CLSC de Bordeaux-Cartierville", "clsc", "Ahuntsic-Cartierville", NIM),
  S("clsc_villeray", "CLSC de Villeray", "clsc", "Villeray–Saint-Michel–Parc-Extension", NIM),
  S("clsc_saint_michel", "CLSC de Saint-Michel", "clsc", "Villeray–Saint-Michel–Parc-Extension", NIM),
  S("clsc_pierrefonds", "CLSC de Pierrefonds", "clsc", "Pierrefonds-Roxboro", OIM),
  S("clsc_lachine", "CLSC de Lachine", "clsc", "Lachine", OIM),
  S("clsc_lasalle", "CLSC de LaSalle", "clsc", "LaSalle", OIM),
  S("clsc_saint_laurent", "CLSC de Saint-Laurent", "clsc", "Saint-Laurent", OIM),
  S("clsc_cote_des_neiges", "CLSC de Côte-des-Neiges", "clsc", "Côte-des-Neiges–Notre-Dame-de-Grâce", COMTL),
  S("clsc_parc_extension", "CLSC de Parc-Extension", "clsc", "Villeray–Saint-Michel–Parc-Extension", COMTL),
  S("clsc_rene_cassin", "CLSC René-Cassin", "clsc", "Côte-Saint-Luc", COMTL),
  S("clsc_metro", "CLSC Métro", "clsc", "Ville-Marie", COMTL),
  S("clsc_benny_farm", "CLSC Benny Farm", "clsc", "Côte-des-Neiges–Notre-Dame-de-Grâce", COMTL),
];

export const HOSPITALS: Setting[] = [
  S("chum", "Centre hospitalier de l'Université de Montréal (CHUM)", "hospital", "Ville-Marie"),
  S("sainte_justine", "CHU Sainte-Justine", "hospital", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  S("cusm_glen", "Centre universitaire de santé McGill – site Glen", "hospital", "Le Sud-Ouest"),
  S("montreal_childrens", "Hôpital de Montréal pour enfants", "hospital", "Le Sud-Ouest"),
  S("mgh", "Hôpital général de Montréal", "hospital", "Ville-Marie"),
  S("jgh", "Hôpital général juif", "hospital", "Côte-des-Neiges–Notre-Dame-de-Grâce", COMTL),
  S("maisonneuve_rosemont", "Hôpital Maisonneuve-Rosemont", "hospital", "Rosemont–La Petite-Patrie", CEMTL),
  S("santa_cabrini", "Hôpital Santa Cabrini", "hospital", "Saint-Léonard", CEMTL),
  S("jean_talon", "Hôpital Jean-Talon", "hospital", "Villeray–Saint-Michel–Parc-Extension", CEMTL),
  S("sacre_coeur", "Hôpital du Sacré-Cœur de Montréal", "hospital", "Ahuntsic-Cartierville", NIM),
  S("fleury", "Hôpital Fleury", "hospital", "Ahuntsic-Cartierville", NIM),
  S("lakeshore", "Hôpital général du Lakeshore", "hospital", "Pointe-Claire", OIM),
  S("lachine_hospital", "Hôpital de Lachine", "hospital", "Lachine"),
  S("verdun_hospital", "Hôpital de Verdun", "hospital", "Verdun", CCSMTL),
  S("notre_dame", "Hôpital Notre-Dame", "hospital", "Ville-Marie", CCSMTL),
  S("douglas", "Institut universitaire en santé mentale Douglas", "hospital", "Verdun", COMTL),
  S("ippm", "Institut national de psychiatrie légale Philippe-Pinel", "hospital", "Rivière-des-Prairies"),
  S("icm", "Institut de cardiologie de Montréal", "hospital", "Rosemont–La Petite-Patrie"),
  S("iugm", "Institut universitaire de gériatrie de Montréal", "hospital", "Côte-des-Neiges–Notre-Dame-de-Grâce", CCSMTL),
];

export const OTHER_SETTINGS: Setting[] = [
  S("chsld_paul_bruchesi", "CHSLD Paul-Émile-Léger", "chsld", "Ville-Marie", CCSMTL),
  S("chsld_rosemont", "CHSLD Rosemont", "chsld", "Rosemont–La Petite-Patrie", CEMTL),
  S("chsld_notre_dame_merci", "CHSLD Notre-Dame-de-la-Merci", "chsld", "Ahuntsic-Cartierville", NIM),
  S("gmf_plateau", "GMF du Plateau", "gmf", "Le Plateau-Mont-Royal"),
  S("gmf_u_verdun", "GMF-U de Verdun", "gmf", "Verdun", CCSMTL),
  S("gmf_cote_des_neiges", "GMF de Côte-des-Neiges", "gmf", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  S("gingras_lindsay", "Institut de réadaptation Gingras-Lindsay-de-Montréal", "rehab", "Côte-des-Neiges–Notre-Dame-de-Grâce", CCSMTL),
  S("villa_medica", "Hôpital de réadaptation Villa Medica", "rehab", "Ville-Marie"),
  S("mab_mackay", "Centre de réadaptation MAB-Mackay", "rehab", "Côte-des-Neiges–Notre-Dame-de-Grâce", COMTL),
  S("raymond_dewar", "Institut Raymond-Dewar", "rehab", "Le Plateau-Mont-Royal", CCSMTL),
  S("dpj_montreal", "Direction de la protection de la jeunesse de Montréal", "youth_protection", "Mercier–Hochelaga-Maisonneuve", CCSMTL),
  S("batshaw", "Centres de la jeunesse et de la famille Batshaw", "youth_protection", "Saint-Laurent", OIM),
  S("drsp", "Direction régionale de santé publique de Montréal", "public_health", "Ville-Marie", CCSMTL),
  S("inspq_montreal", "Institut national de santé publique du Québec", "public_health", "Ville-Marie"),
  S("dispensaire", "Dispensaire diététique de Montréal", "community_org", "Ville-Marie"),
  S("maison_bleue", "La Maison Bleue", "community_org", "Villeray–Saint-Michel–Parc-Extension"),
  S("sac_ado", "Organisme communautaire jeunesse de quartier", "community_org", "Mercier–Hochelaga-Maisonneuve"),
  S("centre_femmes", "Centre de femmes de quartier", "community_org", "Le Sud-Ouest"),
  S("crchum", "Centre de recherche du CHUM (CRCHUM)", "research_centre", "Ville-Marie"),
  S("crsj", "Centre de recherche Azrieli du CHU Sainte-Justine", "research_centre", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  S("douglas_research", "Centre de recherche Douglas", "research_centre", "Verdun"),
  S("rimuhc", "Institut de recherche du Centre universitaire de santé McGill", "research_centre", "Le Sud-Ouest"),
  S("private_psy", "Clinique privée de psychologie", "private_practice", "Rosemont–La Petite-Patrie"),
  S("private_physio", "Clinique privée de physiothérapie", "private_practice", "Villeray–Saint-Michel–Parc-Extension"),
  S("private_ortho", "Clinique privée d'orthophonie", "private_practice", "Ahuntsic-Cartierville"),
];

/**
 * Montreal study places. The slug matches academic_institutions.slug in the database for the
 * seventeen that exist there, so a verification request can point at a real registry row. The
 * CEGEPs with no slug are not in the registry and are used for education history only.
 */
export type School = {
  key: string;
  /** academic_institutions.slug, or null when the school is not in the registry. */
  slug: string | null;
  nameFr: string;
  nameEn: string;
  kind: "university" | "cegep";
  sector: string;
};

const SC = (
  key: string, slug: string | null, nameFr: string, nameEn: string,
  kind: "university" | "cegep", sector: string,
): School => ({ key, slug, nameFr, nameEn, kind, sector });

export const SCHOOLS: School[] = [
  SC("udem", "udem", "Université de Montréal", "Université de Montréal", "university", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  SC("mcgill", "mcgill", "Université McGill", "McGill University", "university", "Ville-Marie"),
  SC("uqam", "uqam", "Université du Québec à Montréal (UQAM)", "Université du Québec à Montréal (UQAM)", "university", "Ville-Marie"),
  SC("concordia", "concordia", "Université Concordia", "Concordia University", "university", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  SC("polymtl", "polymtl", "Polytechnique Montréal", "Polytechnique Montréal", "university", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  SC("hec", "hec", "HEC Montréal", "HEC Montréal", "university", "Côte-des-Neiges–Notre-Dame-de-Grâce"),
  SC("ets", "ets", "École de technologie supérieure (ÉTS)", "École de technologie supérieure (ÉTS)", "university", "Le Sud-Ouest"),
  SC("inrs", "inrs", "Institut national de la recherche scientifique (INRS)", "Institut national de la recherche scientifique (INRS)", "university", "Ville-Marie"),
  SC("ahuntsic", "ahuntsic", "Cégep Ahuntsic", "Cégep Ahuntsic", "cegep", "Ahuntsic-Cartierville"),
  SC("bois_de_boulogne", "bois-de-boulogne", "Collège de Bois-de-Boulogne", "Collège de Bois-de-Boulogne", "cegep", "Ahuntsic-Cartierville"),
  SC("maisonneuve", "maisonneuve", "Collège de Maisonneuve", "Collège de Maisonneuve", "cegep", "Mercier–Hochelaga-Maisonneuve"),
  SC("rosemont", "rosemont", "Cégep de Rosemont", "Cégep de Rosemont", "cegep", "Rosemont–La Petite-Patrie"),
  SC("saint_laurent", "saint-laurent", "Cégep de Saint-Laurent", "Cégep de Saint-Laurent", "cegep", "Saint-Laurent"),
  SC("vieux_montreal", "vieux-montreal", "Cégep du Vieux Montréal", "Cégep du Vieux Montréal", "cegep", "Ville-Marie"),
  SC("dawson", "dawson", "Collège Dawson", "Dawson College", "cegep", "Ville-Marie"),
  SC("john_abbott", "john-abbott", "Collège John Abbott", "John Abbott College", "cegep", "Sainte-Anne-de-Bellevue"),
  SC("vanier", "vanier", "Collège Vanier", "Vanier College", "cegep", "Saint-Laurent"),
  // Not in the verification registry: education history only, never a verification request.
  SC("marie_victorin", null, "Collège de Marie-Victorin", "Collège de Marie-Victorin", "cegep", "Rivière-des-Prairies"),
  SC("andre_laurendeau", null, "Cégep André-Laurendeau", "Cégep André-Laurendeau", "cegep", "LaSalle"),
];

export const ALL_SETTINGS: Setting[] = [...CLSCS, ...HOSPITALS, ...OTHER_SETTINGS];

export const settingByKey = (key: string): Setting => {
  const found = ALL_SETTINGS.find((s) => s.key === key);
  if (!found) throw new Error(`Unknown setting: ${key}`);
  return found;
};

export const schoolByKey = (key: string): School => {
  const found = SCHOOLS.find((s) => s.key === key);
  if (!found) throw new Error(`Unknown school: ${key}`);
  return found;
};
