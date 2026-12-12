import { supabase } from "../../lib/supabase";
import { withBadges, type MemberBadge } from "../verification/api";

/**
 * Profile reads and the owner's edits.
 *
 * The column list is the web's `PUBLIC_PROFILE_FIELDS` whitelist from
 * `src/features/profile/visibility.ts`. A new column on `profiles` is readable by members in the
 * database, so it stays invisible in this app only because it is not in this list -- which means
 * adding a column there and here are two separate decisions, exactly as on the web.
 *
 * Education, experience and skills are hidden by the database itself when a member limits their
 * profile (`private.can_see_profile_details`), so an empty list here can mean "none" or "not for
 * you", and the screen says so rather than guessing.
 */
export const PUBLIC_COLUMNS = [
  "id",
  "username",
  "first_name",
  "last_name",
  "headline",
  "bio",
  "avatar_path",
  "cover_path",
  "professional_journey",
  "career_aspirations",
  "looking_for_mentorship",
  "open_to_mentor",
  "member_type",
  "fields",
  "institution",
  "qualification",
  "specialty",
  "career_stage",
  "profile_visibility",
  "created_at",
].join(", ");

export type PublicProfile = {
  id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  headline: string | null;
  bio: string | null;
  avatar_path: string | null;
  cover_path: string | null;
  professional_journey: string | null;
  career_aspirations: string | null;
  looking_for_mentorship: boolean | null;
  open_to_mentor: boolean | null;
  member_type: string | null;
  fields: string[] | null;
  institution: string | null;
  qualification: string | null;
  specialty: string | null;
  career_stage: string | null;
  profile_visibility: string | null;
  created_at: string;
};

export type Education = {
  id: string;
  institution: string;
  qualification: string;
  field_of_study: string | null;
  start_year: number | null;
  end_year: number | null;
  currently_studying: boolean;
  description: string | null;
};

export type Experience = {
  id: string;
  title: string;
  organization: string;
  employment_type: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
};

export type Skill = { id: string; name: string; kind: "skill" | "interest" | "mentorship_area" };

export type FullProfile = {
  profile: PublicProfile;
  badge: MemberBadge | null;
  education: Education[];
  experience: Experience[];
  skills: Skill[];
  connectionCount: number;
  /** True when this profile is the viewer's own. */
  isSelf: boolean;
};

export const fullName = (p: { first_name: string | null; last_name: string | null }): string =>
  [p.first_name, p.last_name].filter(Boolean).join(" ") || "Member";

/** The viewer's own profile, by id. Always readable, even before onboarding is finished. */
export async function fetchOwnProfile(userId: string): Promise<FullProfile | null> {
  return fetchProfileBy("id", userId, userId);
}

/** Somebody else's profile, by username, as the web's `/profile/[username]` does. */
export async function fetchProfileByUsername(
  username: string,
  viewerId: string,
): Promise<FullProfile | null> {
  return fetchProfileBy("username", username.toLowerCase(), viewerId);
}

async function fetchProfileBy(
  column: "id" | "username",
  value: string,
  viewerId: string,
): Promise<FullProfile | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(PUBLIC_COLUMNS)
    .eq(column, value)
    .maybeSingle();
  if (error || !data) return null;
  const profile = data as unknown as PublicProfile;

  const [withBadge, education, experience, skills, connectionCount] = await Promise.all([
    withBadges([{ id: profile.id }]),
    supabase
      .from("profile_education")
      .select("id, institution, qualification, field_of_study, start_year, end_year, currently_studying, description")
      .eq("profile_id", profile.id)
      .order("end_year", { ascending: false, nullsFirst: true }),
    supabase
      .from("profile_experience")
      .select("id, title, organization, employment_type, start_date, end_date, is_current, description")
      .eq("profile_id", profile.id)
      .order("start_date", { ascending: false }),
    supabase.from("profile_skills").select("id, name, kind").eq("profile_id", profile.id),
    countConnections(profile.id),
  ]);

  return {
    profile,
    badge: withBadge[0]?.badge ?? null,
    education: (education.data ?? []) as unknown as Education[],
    experience: (experience.data ?? []) as unknown as Experience[],
    skills: (skills.data ?? []) as unknown as Skill[],
    connectionCount,
    isSelf: profile.id === viewerId,
  };
}

/** Accepted connections in either direction. Counted from rows, never stored. */
async function countConnections(memberId: string): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase
    .from("connections")
    .select("*", { count: "exact", head: true })
    .eq("status", "accepted")
    .or(`requester_id.eq.${memberId},addressee_id.eq.${memberId}`);
  return count ?? 0;
}

export type EditableProfile = {
  first_name: string;
  last_name: string;
  headline: string;
  bio: string;
  institution: string;
  qualification: string;
  specialty: string;
  professional_journey: string;
  career_aspirations: string;
  looking_for_mentorship: boolean;
  open_to_mentor: boolean;
};

type SaveResult = { ok: true } | { ok: false; message: string };

/**
 * Saves the owner's own profile. Only the columns `profiles` grants `update` on are sent, the
 * filter is the session's own id, and zero affected rows is a failure -- never a silent success.
 *
 * Mentorship flags are self-reported, as the UI says. They are not a credential and nothing here
 * verifies them.
 */
export async function saveProfile(userId: string, values: EditableProfile): Promise<SaveResult> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const text = (v: string) => {
    const trimmed = v.trim();
    return trimmed.length === 0 ? null : trimmed;
  };

  const { data, error } = await supabase
    .from("profiles")
    .update({
      first_name: text(values.first_name),
      last_name: text(values.last_name),
      headline: text(values.headline),
      bio: text(values.bio),
      institution: text(values.institution),
      qualification: text(values.qualification),
      specialty: text(values.specialty),
      professional_journey: text(values.professional_journey),
      career_aspirations: text(values.career_aspirations),
      looking_for_mentorship: values.looking_for_mentorship,
      open_to_mentor: values.open_to_mentor,
    })
    .eq("id", userId)
    .select("id");

  if (error) {
    // A CHECK constraint rejecting a length is the likely cause; the field limits in the form
    // match the database's, so this is the belt-and-braces path.
    return { ok: false, message: "That could not be saved. Check the lengths and try again." };
  }
  if (!data || data.length === 0) return { ok: false, message: "That could not be saved." };
  return { ok: true };
}

/**
 * Replaces the member's photo or cover. The path is always `<their id>/<random>.<ext>`, which is
 * what the storage policy requires, and the old file is removed only once the new row is saved.
 */
export async function saveImage(input: {
  userId: string;
  bucket: "avatars" | "covers";
  bytes: Uint8Array;
  contentType: string;
  extension: string;
  previousPath: string | null;
}): Promise<SaveResult> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const name = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const path = `${input.userId}/${name}.${input.extension}`;

  const { error: uploadError } = await supabase.storage
    .from(input.bucket)
    .upload(path, input.bytes as unknown as ArrayBuffer, { contentType: input.contentType });
  if (uploadError) return { ok: false, message: "That image could not be uploaded. Try another." };

  const column = input.bucket === "avatars" ? "avatar_path" : "cover_path";
  const { data, error } = await supabase
    .from("profiles")
    .update({ [column]: path })
    .eq("id", input.userId)
    .select("id");

  if (error || !data || data.length === 0) {
    await supabase.storage.from(input.bucket).remove([path]);
    return { ok: false, message: "That image could not be saved." };
  }
  if (input.previousPath) {
    await supabase.storage.from(input.bucket).remove([input.previousPath]);
  }
  return { ok: true };
}
