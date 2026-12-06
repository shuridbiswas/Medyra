/**
 * The Montreal cohort: 89 fictional members, students and workers, chosen to cover every point of
 * view the product has to render.
 *
 * Nobody here is real. Names are invented and checked against the existing cast in
 * scripts/seed/people.ts: no username and no full name collides, so the two sets can coexist.
 *
 * Titles are the ones actually used in Quebec, including the ones that have no matching value in
 * the eleven `fields` of the profiles table -- agente de relations humaines, préposée aux
 * bénéficiaires, technicienne en travail social, agente de planification. Those members carry
 * field "other", which is correct and exercises a path the current seed barely touches.
 */

export type Lang = "fr" | "en";
export type Gender = "f" | "m";

/** Matches profiles.member_type. */
export type MemberType =
  | "undergraduate_student" | "graduate_student" | "recent_graduate"
  | "healthcare_professional" | "social_services_professional"
  | "educator" | "researcher" | "other";

/** Matches profiles.career_stage. */
export type Stage = "student" | "new_graduate" | "early_career" | "mid_career" | "senior" | "other";

/** Matches profiles.fields. */
export type Field =
  | "nursing" | "medicine" | "psychology" | "social_work" | "pharmacy" | "physiotherapy"
  | "occupational_therapy" | "speech_language_pathology" | "audiology" | "public_health" | "other";

export type StudyLevel = "dec" | "dec_tech" | "bac" | "mast" | "doc" | "residency";

/**
 * Coverage flags. Each one makes a member render differently somewhere in the product, so the
 * development data contains the awkward cases and not only the tidy ones.
 *   m  offers mentorship (gets a mentor_profiles row)
 *   s  looking for mentorship
 *   h  heavy poster
 *   q  quiet: no posts
 *   e  empty bio
 *   n  no headline
 *   i  incomplete onboarding: never reaches the feed
 *   l  very long name, to test truncation
 *   p  private profile (profile_visibility)
 *   u  unlisted from the member directory
 *   a  also studying while working
 *   x  anonymous forum writer
 *   b  has blocked someone
 *   r  has been reported
 *   w  has a member notice (warning)
 *   V  verification approved        v  verification submitted, undecided
 *   R  verification rejected        E  credential expired
 *   X  credential revoked
 */
export type Flag = string;

export type CohortMember = {
  slug: string;
  first: string;
  last: string;
  lang: Lang;
  g: Gender;
  memberType: MemberType;
  fields: Field[];
  stage: Stage;
  /** Where they study, if they do. Key from SCHOOLS. */
  school?: string;
  level?: StudyLevel;
  /** Study year in progress, 1-based, for a student's education row. */
  year?: number;
  /** Where they work, if they do. Key from ALL_SETTINGS. */
  setting?: string;
  /** Job title key from TITLES. */
  title?: string;
  /** A previous workplace, so some profiles have more than one job. */
  pastSetting?: string;
  pastTitle?: string;
  flags: Flag;
};

const M = (
  slug: string, first: string, last: string, lang: Lang, g: Gender,
  memberType: MemberType, fields: Field[], stage: Stage,
  opts: Partial<Omit<CohortMember, "slug" | "first" | "last" | "lang" | "g" | "memberType" | "fields" | "stage" | "flags">> & { flags?: string } = {},
): CohortMember => ({ slug, first, last, lang, g, memberType, fields, stage, flags: opts.flags ?? "", ...opts });

/**
 * Job titles: [French feminine, French masculine, English]. Quebec usage, not translations of an
 * English original. A title is a self-reported job description and never a verified credential.
 */
export const TITLES: Record<string, [string, string, string]> = {
  // Nursing, by the ladder actually used here
  inf_aux: ["Infirmière auxiliaire", "Infirmier auxiliaire", "Licensed practical nurse"],
  inf_tech: ["Infirmière technicienne", "Infirmier technicien", "Registered nurse (college diploma)"],
  cepi: ["Candidate à l'exercice de la profession infirmière (CEPI)", "Candidat à l'exercice de la profession infirmière (CEPI)", "Nursing candidate (CEPI)"],
  inf_clin: ["Infirmière clinicienne", "Infirmier clinicien", "Registered nurse"],
  inf_soins_dom: ["Infirmière clinicienne – soins à domicile", "Infirmier clinicien – soins à domicile", "Home care nurse"],
  inf_perinat: ["Infirmière clinicienne – périnatalité", "Infirmier clinicien – périnatalité", "Perinatal nurse"],
  inf_scolaire: ["Infirmière clinicienne – santé scolaire", "Infirmier clinicien – santé scolaire", "School health nurse"],
  inf_urgence: ["Infirmière clinicienne – urgence", "Infirmier clinicien – urgence", "Emergency nurse"],
  inf_si: ["Infirmière clinicienne – soins intensifs", "Infirmier clinicien – soins intensifs", "Intensive care nurse"],
  inf_bloc: ["Infirmière clinicienne – bloc opératoire", "Infirmier clinicien – bloc opératoire", "Operating room nurse"],
  inf_onco: ["Infirmière pivot en oncologie", "Infirmier pivot en oncologie", "Oncology nurse navigator"],
  inf_psy: ["Infirmière clinicienne – santé mentale", "Infirmier clinicien – santé mentale", "Mental health nurse"],
  inf_ped: ["Infirmière clinicienne – pédiatrie", "Infirmier clinicien – pédiatrie", "Paediatric nurse"],
  aic: ["Assistante infirmière-chef", "Assistant infirmier-chef", "Assistant head nurse"],
  ips: ["Infirmière praticienne spécialisée – première ligne", "Infirmier praticien spécialisé – première ligne", "Nurse practitioner, primary care"],
  cons_soins: ["Conseillère en soins infirmiers", "Conseiller en soins infirmiers", "Nursing practice consultant"],
  pci: ["Conseillère en prévention des infections", "Conseiller en prévention des infections", "Infection prevention practitioner"],
  // Social and psychosocial
  arh: ["Agente de relations humaines", "Agent de relations humaines", "Human relations officer"],
  ts: ["Travailleuse sociale", "Travailleur social", "Social worker"],
  ts_hosp: ["Travailleuse sociale – milieu hospitalier", "Travailleur social – milieu hospitalier", "Hospital social worker"],
  tts: ["Technicienne en travail social", "Technicien en travail social", "Social work technician"],
  interv_psy: ["Intervenante psychosociale", "Intervenant psychosocial", "Psychosocial worker"],
  tes: ["Éducatrice spécialisée", "Éducateur spécialisé", "Special care counsellor"],
  psychoed: ["Psychoéducatrice", "Psychoéducateur", "Psychoeducator"],
  psy: ["Psychologue", "Psychologue", "Psychologist"],
  neuropsy: ["Neuropsychologue", "Neuropsychologue", "Neuropsychologist"],
  dpj: ["Intervenante à la protection de la jeunesse", "Intervenant à la protection de la jeunesse", "Youth protection worker"],
  org_comm: ["Organisatrice communautaire", "Organisateur communautaire", "Community organiser"],
  // Rehabilitation and therapies
  ergo: ["Ergothérapeute", "Ergothérapeute", "Occupational therapist"],
  ergo_dom: ["Ergothérapeute – soutien à domicile", "Ergothérapeute – soutien à domicile", "Occupational therapist, home support"],
  physio: ["Physiothérapeute", "Physiothérapeute", "Physiotherapist"],
  trp: ["Thérapeute en réadaptation physique", "Thérapeute en réadaptation physique", "Physical rehabilitation therapist"],
  ortho: ["Orthophoniste", "Orthophoniste", "Speech-language pathologist"],
  audio: ["Audiologiste", "Audiologiste", "Audiologist"],
  // Pharmacy, medicine, technical
  pharm: ["Pharmacienne clinicienne", "Pharmacien clinicien", "Clinical pharmacist"],
  atp: ["Assistante technique en pharmacie", "Assistant technique en pharmacie", "Pharmacy technical assistant"],
  resident: ["Médecin résidente", "Médecin résident", "Resident physician"],
  md_famille: ["Médecin de famille", "Médecin de famille", "Family physician"],
  inhalo: ["Inhalothérapeute", "Inhalothérapeute", "Respiratory therapist"],
  tab: ["Technologue en analyses biomédicales", "Technologue en analyses biomédicales", "Medical laboratory technologist"],
  tim: ["Technologue en imagerie médicale", "Technologue en imagerie médicale", "Medical imaging technologist"],
  nutri: ["Nutritionniste", "Nutritionniste", "Dietitian-nutritionist"],
  pab: ["Préposée aux bénéficiaires", "Préposé aux bénéficiaires", "Patient care attendant"],
  // Public health, research, teaching
  appr: ["Agente de planification, de programmation et de recherche", "Agent de planification, de programmation et de recherche", "Planning, programming and research officer"],
  epidemio: ["Épidémiologiste", "Épidémiologiste", "Epidemiologist"],
  coord_rech: ["Coordonnatrice de recherche clinique", "Coordonnateur de recherche clinique", "Clinical research coordinator"],
  prof_assoc: ["Professeure adjointe", "Professeur adjoint", "Assistant professor"],
  prof_cegep: ["Enseignante en soins infirmiers", "Enseignant en soins infirmiers", "Nursing teacher"],
  charge_cours: ["Chargée de cours", "Chargé de cours", "Course lecturer"],
  prof_clin: ["Professeure de clinique", "Professeur de clinique", "Clinical professor"],
};

export const COHORT: CohortMember[] = [
  // ---------------------------------------------------------------------------------------------
  // CEGEP students (8). Techniques programmes feed straight into CLSCs and hospitals.
  // ---------------------------------------------------------------------------------------------
  M("noemie_charest", "Noémie", "Charest", "fr", "f", "undergraduate_student", ["nursing"], "student",
    { school: "maisonneuve", level: "dec_tech", year: 2, flags: "sV" }),
  M("dylan_courchesne", "Dylan", "Courchesne", "fr", "m", "undergraduate_student", ["nursing"], "student",
    { school: "ahuntsic", level: "dec_tech", year: 3, flags: "s" }),
  M("shanice_delva", "Shanice", "Delva", "fr", "f", "undergraduate_student", ["other"], "student",
    { school: "vieux_montreal", level: "dec_tech", year: 2, flags: "sx" }),
  M("tommy_brisebois", "Tommy", "Brisebois", "fr", "m", "undergraduate_student", ["other"], "student",
    { school: "rosemont", level: "dec_tech", year: 1, flags: "qi" }),
  M("alyssa_demetriou", "Alyssa", "Demetriou", "en", "f", "undergraduate_student", ["other"], "student",
    { school: "vanier", level: "dec_tech", year: 2, flags: "s" }),
  M("ryan_mcallister", "Ryan", "McAllister", "en", "m", "undergraduate_student", ["other"], "student",
    { school: "john_abbott", level: "dec", year: 1, flags: "qen" }),
  M("sabah_moussaoui", "Sabah", "Moussaoui", "fr", "f", "undergraduate_student", ["psychology"], "student",
    { school: "bois_de_boulogne", level: "dec", year: 2, flags: "s" }),
  M("felix_dagenais", "Félix", "Dagenais", "fr", "m", "undergraduate_student", ["other"], "student",
    { school: "marie_victorin", level: "dec_tech", year: 3, flags: "" }),

  // ---------------------------------------------------------------------------------------------
  // Undergraduates (14)
  // ---------------------------------------------------------------------------------------------
  M("ines_ferreira", "Inès", "Ferreira", "fr", "f", "undergraduate_student", ["nursing"], "student",
    { school: "udem", level: "bac", year: 3, flags: "shV" }),
  M("malik_toussaint", "Malik", "Toussaint", "fr", "m", "undergraduate_student", ["nursing"], "student",
    { school: "uqam", level: "bac", year: 2, flags: "sv" }),
  M("zoe_bergevin", "Zoé", "Bergevin", "fr", "f", "undergraduate_student", ["social_work"], "student",
    { school: "uqam", level: "bac", year: 3, flags: "s" }),
  M("connor_whitfield", "Connor", "Whitfield", "en", "m", "undergraduate_student", ["medicine"], "student",
    { school: "mcgill", level: "bac", year: 2, flags: "shR" }),
  M("anjali_raghunathan", "Anjali", "Raghunathan", "en", "f", "undergraduate_student", ["psychology"], "student",
    { school: "concordia", level: "bac", year: 4, flags: "s" }),
  M("thomas_lebrun", "Thomas", "Lebrun", "fr", "m", "undergraduate_student", ["pharmacy"], "student",
    { school: "udem", level: "bac", year: 3, flags: "" }),
  M("daphnee_gilbert", "Daphnée", "Gilbert", "fr", "f", "undergraduate_student", ["physiotherapy"], "student",
    { school: "udem", level: "bac", year: 2, flags: "s" }),
  M("owen_brodeur", "Owen", "Brodeur", "en", "m", "undergraduate_student", ["occupational_therapy"], "student",
    { school: "mcgill", level: "bac", year: 3, flags: "q" }),
  M("sarah_jade_pelchat", "Sarah-Jade", "Pelchat", "fr", "f", "undergraduate_student", ["nursing"], "student",
    { school: "udem", level: "bac", year: 1, flags: "sei" }),
  M("hugo_castonguay", "Hugo", "Castonguay", "fr", "m", "undergraduate_student", ["public_health"], "student",
    { school: "uqam", level: "bac", year: 3, flags: "" }),
  M("melina_abou_khalil", "Mélina", "Abou-Khalil", "fr", "f", "undergraduate_student", ["psychology"], "student",
    { school: "udem", level: "bac", year: 4, flags: "sx" }),
  M("jordan_fitzgerald", "Jordan", "Fitzgerald", "en", "m", "undergraduate_student", ["social_work"], "student",
    { school: "mcgill", level: "bac", year: 2, flags: "s" }),
  M("ophelie_rancourt", "Ophélie", "Rancourt", "fr", "f", "undergraduate_student", ["other"], "student",
    { school: "udem", level: "bac", year: 2, flags: "" }),
  M("marie_soleil_dupuis_lafontaine", "Marie-Soleil", "Dupuis-Lafontaine-Beauchemin", "fr", "f", "undergraduate_student", ["nursing"], "student",
    { school: "udem", level: "bac", year: 4, flags: "sl" }),

  // ---------------------------------------------------------------------------------------------
  // Graduate students (10), including two residents
  // ---------------------------------------------------------------------------------------------
  M("laurie_ann_bourque", "Laurie-Ann", "Bourque", "fr", "f", "graduate_student", ["nursing"], "student",
    { school: "udem", level: "mast", year: 1, setting: "chum", title: "inf_clin", flags: "aV" }),
  M("samuel_okonkwo", "Samuel", "Okonkwo", "en", "m", "graduate_student", ["public_health"], "student",
    { school: "mcgill", level: "mast", year: 2, flags: "h" }),
  M("beatrice_lemay", "Béatrice", "Lemay", "fr", "f", "graduate_student", ["psychology"], "student",
    { school: "uqam", level: "doc", year: 4, flags: "sv" }),
  M("nikolas_papadopoulos", "Nikolas", "Papadopoulos", "en", "m", "graduate_student", ["psychology"], "student",
    { school: "concordia", level: "doc", year: 3, flags: "" }),
  M("safia_mahmoud", "Safia", "Mahmoud", "fr", "f", "graduate_student", ["social_work"], "student",
    { school: "udem", level: "mast", year: 1, flags: "s" }),
  M("etienne_vaillancourt", "Étienne", "Vaillancourt", "fr", "m", "graduate_student", ["speech_language_pathology"], "student",
    { school: "udem", level: "mast", year: 2, flags: "" }),
  M("priya_venkataraman", "Priya", "Venkataraman", "en", "f", "graduate_student", ["audiology"], "student",
    { school: "mcgill", level: "mast", year: 1, flags: "s" }),
  M("gaelle_mbarga", "Gaëlle", "Mbarga", "fr", "f", "graduate_student", ["occupational_therapy"], "student",
    { school: "udem", level: "mast", year: 2, flags: "x" }),
  M("william_asselin", "William", "Asselin", "fr", "m", "graduate_student", ["medicine"], "student",
    { school: "udem", level: "residency", year: 2, setting: "sainte_justine", title: "resident", flags: "aE" }),
  M("hana_takahashi", "Hana", "Takahashi", "en", "f", "graduate_student", ["medicine"], "student",
    { school: "mcgill", level: "residency", year: 4, setting: "mgh", title: "resident", flags: "a" }),

  // ---------------------------------------------------------------------------------------------
  // Recent graduates (6): the first job, where CEPI status and probation matter
  // ---------------------------------------------------------------------------------------------
  M("kelly_anne_rioux", "Kelly-Anne", "Rioux", "fr", "f", "recent_graduate", ["nursing"], "new_graduate",
    { school: "udem", level: "bac", setting: "maisonneuve_rosemont", title: "cepi", flags: "sV" }),
  M("abdel_rahman_sayegh", "Abdel-Rahman", "Sayegh", "fr", "m", "recent_graduate", ["nursing"], "new_graduate",
    { school: "ahuntsic", level: "dec_tech", setting: "sacre_coeur", title: "inf_tech", flags: "s" }),
  M("chelsea_odonnell", "Chelsea", "O'Donnell", "en", "f", "recent_graduate", ["social_work"], "new_graduate",
    { school: "mcgill", level: "mast", setting: "clsc_verdun", title: "arh", flags: "s" }),
  M("rayan_el_mansouri", "Rayan", "El Mansouri", "fr", "m", "recent_graduate", ["physiotherapy"], "new_graduate",
    { school: "udem", level: "mast", setting: "gingras_lindsay", title: "physio", flags: "" }),
  M("jade_tremblay_roy", "Jade", "Tremblay-Roy", "fr", "f", "recent_graduate", ["other"], "new_graduate",
    { school: "rosemont", level: "dec_tech", setting: "chum", title: "inhalo", flags: "q" }),
  M("ismael_barry", "Ismaël", "Barry", "fr", "m", "recent_graduate", ["other"], "new_graduate",
    { school: "vieux_montreal", level: "dec_tech", setting: "clsc_saint_michel", title: "tts", flags: "sX" }),

  // ---------------------------------------------------------------------------------------------
  // CLSC workers (12): first-line and community work, absent from the current seed
  // ---------------------------------------------------------------------------------------------
  M("veronique_lanthier", "Véronique", "Lanthier", "fr", "f", "healthcare_professional", ["nursing"], "mid_career",
    { setting: "clsc_hochelaga", title: "inf_soins_dom", pastSetting: "maisonneuve_rosemont", pastTitle: "inf_clin", flags: "mh" }),
  M("ahmed_benkirane", "Ahmed", "Benkirane", "fr", "m", "healthcare_professional", ["nursing"], "senior",
    { setting: "clsc_parc_extension", title: "ips", flags: "m" }),
  M("josiane_boissonneault", "Josiane", "Boissonneault", "fr", "f", "healthcare_professional", ["nursing"], "early_career",
    { setting: "clsc_villeray", title: "inf_perinat", flags: "" }),
  M("marie_pier_jolicoeur", "Marie-Pier", "Jolicoeur", "fr", "f", "healthcare_professional", ["nursing"], "mid_career",
    { setting: "clsc_montreal_nord", title: "inf_scolaire", flags: "mq" }),
  M("linda_okeke", "Linda", "Okeke", "en", "f", "social_services_professional", ["social_work"], "mid_career",
    { setting: "clsc_cote_des_neiges", title: "arh", flags: "mh" }),
  M("guillaume_pouliot", "Guillaume", "Pouliot", "fr", "m", "social_services_professional", ["social_work"], "early_career",
    { setting: "clsc_saint_henri", title: "interv_psy", flags: "" }),
  M("fatou_sarr", "Fatou", "Sarr", "fr", "f", "social_services_professional", ["other"], "mid_career",
    { setting: "clsc_saint_leonard", title: "org_comm", flags: "m" }),
  M("caroline_bibeau", "Caroline", "Bibeau", "fr", "f", "healthcare_professional", ["occupational_therapy"], "senior",
    { setting: "clsc_ahuntsic", title: "ergo_dom", flags: "mu" }),
  M("sebastien_laflamme", "Sébastien", "Laflamme", "fr", "m", "healthcare_professional", ["physiotherapy"], "mid_career",
    { setting: "clsc_lasalle", title: "trp", flags: "" }),
  M("maude_vezina", "Maude", "Vézina", "fr", "f", "healthcare_professional", ["other"], "early_career",
    { setting: "clsc_rosemont", title: "nutri", flags: "" }),
  M("roxanne_bedard", "Roxanne", "Bédard", "fr", "f", "healthcare_professional", ["speech_language_pathology"], "mid_career",
    { setting: "clsc_pierrefonds", title: "ortho", flags: "m" }),
  M("patricia_mendoza", "Patricia", "Mendoza", "en", "f", "healthcare_professional", ["psychology"], "mid_career",
    { setting: "clsc_metro", title: "psy", flags: "mp" }),

  // ---------------------------------------------------------------------------------------------
  // Hospital workers (16)
  // ---------------------------------------------------------------------------------------------
  M("stephane_marcoux", "Stéphane", "Marcoux", "fr", "m", "healthcare_professional", ["nursing"], "mid_career",
    { setting: "chum", title: "inf_urgence", flags: "mh" }),
  M("rania_haidar", "Rania", "Haidar", "fr", "f", "healthcare_professional", ["nursing"], "senior",
    { setting: "sacre_coeur", title: "inf_si", pastSetting: "chum", pastTitle: "inf_clin", flags: "m" }),
  M("brandon_sinclair", "Brandon", "Sinclair", "en", "m", "healthcare_professional", ["nursing"], "early_career",
    { setting: "jgh", title: "inf_bloc", flags: "" }),
  M("evelyne_brousseau", "Évelyne", "Brousseau", "fr", "f", "healthcare_professional", ["nursing"], "senior",
    { setting: "maisonneuve_rosemont", title: "inf_onco", flags: "mw" }),
  M("katia_rousseau_nadeau", "Katia", "Rousseau-Nadeau", "fr", "f", "healthcare_professional", ["nursing"], "mid_career",
    { setting: "douglas", title: "inf_psy", flags: "m" }),
  M("melanie_kirouac", "Mélanie", "Kirouac", "fr", "f", "healthcare_professional", ["nursing"], "early_career",
    { setting: "sainte_justine", title: "inf_ped", flags: "sV" }),
  M("georges_antoine", "Georges", "Antoine", "fr", "m", "healthcare_professional", ["nursing"], "senior",
    { setting: "verdun_hospital", title: "aic", flags: "m" }),
  M("sophie_rondeau", "Sophie", "Rondeau", "fr", "f", "healthcare_professional", ["nursing"], "senior",
    { setting: "icm", title: "pci", flags: "mu" }),
  M("daniela_costa", "Daniela", "Costa", "en", "f", "healthcare_professional", ["pharmacy"], "mid_career",
    { setting: "cusm_glen", title: "pharm", flags: "m" }),
  M("tevin_joseph", "Tevin", "Joseph", "en", "m", "healthcare_professional", ["other"], "early_career",
    { setting: "lakeshore", title: "atp", flags: "q" }),
  M("olivia_marchetti", "Olivia", "Marchetti", "en", "f", "social_services_professional", ["social_work"], "mid_career",
    { setting: "montreal_childrens", title: "ts_hosp", flags: "mh" }),
  M("jean_sebastien_turcotte", "Jean-Sébastien", "Turcotte", "fr", "m", "healthcare_professional", ["other"], "mid_career",
    { setting: "santa_cabrini", title: "inhalo", flags: "" }),
  M("anne_marie_grenier", "Anne-Marie", "Grenier", "fr", "f", "healthcare_professional", ["other"], "early_career",
    { setting: "jean_talon", title: "tab", flags: "qe" }),
  M("martine_coulombe", "Martine", "Coulombe", "fr", "f", "healthcare_professional", ["other"], "mid_career",
    { setting: "fleury", title: "tim", flags: "" }),
  M("nadia_belkacem", "Nadia", "Belkacem", "fr", "f", "healthcare_professional", ["occupational_therapy"], "early_career",
    { setting: "notre_dame", title: "ergo", flags: "s" }),
  M("christopher_lavallee", "Christopher", "Lavallée", "en", "m", "healthcare_professional", ["other"], "early_career",
    { setting: "iugm", title: "pab", flags: "nq" }),

  // ---------------------------------------------------------------------------------------------
  // CHSLD, GMF, rehabilitation, youth protection, community, public health (10)
  // ---------------------------------------------------------------------------------------------
  M("lucie_desmarais", "Lucie", "Desmarais", "fr", "f", "healthcare_professional", ["nursing"], "senior",
    { setting: "chsld_rosemont", title: "inf_clin", flags: "m" }),
  M("rosemarie_cadet", "Rosemarie", "Cadet", "fr", "f", "healthcare_professional", ["other"], "mid_career",
    { setting: "chsld_notre_dame_merci", title: "pab", flags: "" }),
  M("alexandre_fiset", "Alexandre", "Fiset", "fr", "m", "healthcare_professional", ["medicine"], "mid_career",
    { setting: "gmf_u_verdun", title: "md_famille", flags: "m" }),
  M("yolande_michaud", "Yolande", "Michaud", "fr", "f", "healthcare_professional", ["nursing"], "mid_career",
    { setting: "gmf_plateau", title: "inf_clin", flags: "" }),
  M("dimitri_sokolov", "Dimitri", "Sokolov", "en", "m", "healthcare_professional", ["physiotherapy"], "senior",
    { setting: "gingras_lindsay", title: "physio", flags: "mb" }),
  M("claudia_perron", "Claudia", "Perron", "fr", "f", "healthcare_professional", ["audiology"], "mid_career",
    { setting: "raymond_dewar", title: "audio", flags: "m" }),
  M("mireille_sauvageau", "Mireille", "Sauvageau", "fr", "f", "social_services_professional", ["social_work"], "senior",
    { setting: "dpj_montreal", title: "dpj", flags: "mp" }),
  M("kyle_bergeron_smith", "Kyle", "Bergeron-Smith", "en", "m", "social_services_professional", ["other"], "early_career",
    { setting: "batshaw", title: "tes", flags: "r" }),
  M("naomie_jean_louis", "Naomie", "Jean-Louis", "fr", "f", "social_services_professional", ["other"], "mid_career",
    { setting: "maison_bleue", title: "interv_psy", flags: "mx" }),
  M("francis_ouimet", "Francis", "Ouimet", "fr", "m", "other", ["public_health"], "mid_career",
    { setting: "drsp", title: "appr", flags: "h" }),

  // ---------------------------------------------------------------------------------------------
  // Educators (5) and researchers (5)
  // ---------------------------------------------------------------------------------------------
  M("danielle_lamontagne", "Danielle", "Lamontagne", "fr", "f", "educator", ["nursing"], "senior",
    { setting: "maisonneuve", title: "prof_cegep", flags: "mh" }),
  M("robert_lachapelle", "Robert", "Lachapelle", "fr", "m", "educator", ["nursing"], "senior",
    { setting: "udem", title: "prof_clin", flags: "mn" }),
  M("aurelie_chagnon", "Aurélie", "Chagnon", "fr", "f", "educator", ["social_work"], "mid_career",
    { setting: "uqam", title: "charge_cours", flags: "m" }),
  M("susan_ashworth", "Susan", "Ashworth", "en", "f", "educator", ["occupational_therapy"], "senior",
    { setting: "mcgill", title: "prof_assoc", flags: "m" }),
  M("marco_di_stefano", "Marco", "Di Stefano", "en", "m", "educator", ["other"], "mid_career",
    { setting: "vanier", title: "prof_cegep", flags: "" }),
  M("lea_ferron", "Léa", "Ferron", "fr", "f", "researcher", ["public_health"], "mid_career",
    { setting: "crchum", title: "epidemio", flags: "mh" }),
  M("yuanyuan_shen", "Yuanyuan", "Shen", "en", "f", "researcher", ["other"], "early_career",
    { setting: "crsj", title: "coord_rech", flags: "" }),
  M("patrice_gendron", "Patrice", "Gendron", "fr", "m", "researcher", ["psychology"], "senior",
    { setting: "douglas_research", title: "prof_assoc", flags: "m" }),
  M("hiba_othman", "Hiba", "Othman", "en", "f", "researcher", ["nursing"], "early_career",
    { setting: "rimuhc", title: "coord_rech", flags: "sv" }),
  M("vincent_chouinard", "Vincent", "Chouinard", "fr", "m", "researcher", ["medicine"], "mid_career",
    { setting: "crchum", title: "coord_rech", flags: "" }),

  // ---------------------------------------------------------------------------------------------
  // Private practice and independent (3)
  // ---------------------------------------------------------------------------------------------
  M("genevieve_rochon", "Geneviève", "Rochon", "fr", "f", "healthcare_professional", ["psychology"], "senior",
    { setting: "private_psy", title: "neuropsy", flags: "m" }),
  M("ariane_lussier", "Ariane", "Lussier", "fr", "f", "healthcare_professional", ["speech_language_pathology"], "mid_career",
    { setting: "private_ortho", title: "ortho", flags: "mu" }),
  M("derek_lamoureux", "Derek", "Lamoureux", "en", "m", "healthcare_professional", ["physiotherapy"], "mid_career",
    { setting: "private_physio", title: "physio", flags: "" }),
];
