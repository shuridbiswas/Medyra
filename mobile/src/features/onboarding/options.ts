/**
 * Onboarding option lists. Every `value` must match both `src/features/onboarding/options.ts` on
 * the web and the CHECK constraints in
 * `supabase/migrations/20261028000001_profiles_and_onboarding.sql`. A value this app sends that
 * the database does not know is rejected by the constraint -- the right failure, but an ugly one
 * for the member, so `options.test.ts` pins the lists.
 *
 * Location is deliberately absent: Medyra does not ask members for a country, city or
 * coordinates. Someone may mention a place in their bio.
 */
export const MEMBER_TYPES = [
  { value: "undergraduate_student", label: "Undergraduate student", hint: "Studying for a bachelor's degree" },
  { value: "graduate_student", label: "Graduate student", hint: "Master's, doctoral or professional program" },
  { value: "recent_graduate", label: "Recent graduate", hint: "Finished your studies and starting out" },
  { value: "healthcare_professional", label: "Healthcare professional", hint: "Working in a healthcare setting" },
  { value: "social_services_professional", label: "Social services professional", hint: "Working in social or community services" },
  { value: "educator", label: "Educator", hint: "Teaching or supervising students" },
  { value: "researcher", label: "Researcher", hint: "Working in research or academia" },
  { value: "other", label: "Other", hint: "Something else in this community" },
] as const;

export const FIELDS = [
  { value: "nursing", label: "Nursing" },
  { value: "medicine", label: "Medicine" },
  { value: "psychology", label: "Psychology" },
  { value: "social_work", label: "Social Work" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "physiotherapy", label: "Physiotherapy" },
  { value: "occupational_therapy", label: "Occupational Therapy" },
  { value: "speech_language_pathology", label: "Speech-Language Pathology" },
  { value: "audiology", label: "Audiology" },
  { value: "public_health", label: "Public Health" },
  { value: "other", label: "Other" },
] as const;

export const CAREER_STAGES = [
  { value: "student", label: "Student" },
  { value: "new_graduate", label: "New graduate" },
  { value: "early_career", label: "Early career (0-5 years)" },
  { value: "mid_career", label: "Mid career (5-15 years)" },
  { value: "senior", label: "Senior (15+ years)" },
  { value: "other", label: "Other" },
] as const;

export const PURPOSES = [
  { value: "build_network", label: "Build my professional network" },
  { value: "find_mentor", label: "Find a mentor" },
  { value: "become_mentor", label: "Become a mentor" },
  { value: "connect_students", label: "Connect with other students" },
  { value: "learn_share", label: "Learn and share knowledge" },
  { value: "find_jobs", label: "Discover job opportunities" },
  { value: "join_communities", label: "Join professional communities" },
] as const;

/**
 * Usernames nobody may take. Enforced by a database constraint as well; both lists have to grow
 * together when a new top-level route is added.
 */
export const RESERVED_USERNAMES = [
  "admin", "administrator", "medoras", "medyra", "support", "help", "moderator", "mod", "staff",
  "team", "official", "security", "root", "system", "null", "undefined", "login", "signup",
  "home", "onboarding", "settings", "api", "auth", "edit", "profile", "profiles", "new", "me",
  "about", "contact", "privacy", "terms",
] as const;

export const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((item) => item.value) as [T[number]["value"], ...T[number]["value"][]];

export const labelOf = (list: readonly { value: string; label: string }[], value: string | null) =>
  list.find((item) => item.value === value)?.label ?? null;

export const MEMBER_TYPE_LABEL = (v: string | null) => labelOf(MEMBER_TYPES, v);
export const FIELD_LABEL = (v: string | null) => labelOf(FIELDS, v);
export const CAREER_STAGE_LABEL = (v: string | null) => labelOf(CAREER_STAGES, v);
