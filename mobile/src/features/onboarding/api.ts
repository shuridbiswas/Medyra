import { supabase } from "../../lib/supabase";
import { checkImageBytes } from "../../lib/image";
import { AVATAR_MAX_BYTES, onboardingSchema, type OnboardingDraft } from "./schemas";

/**
 * Finishing onboarding, in the same order as `completeOnboarding` on the web: the photo first,
 * then the private preferences, then the profile -- so `onboarding_completed` flips only once
 * everything else is saved, and a failure halfway leaves an account that can try again rather
 * than a half-onboarded one.
 *
 * Every write here is a plain table write under row level security. There is no server action
 * and no privileged key: `onboarding_preferences` grants the member `update (purposes, city)` and
 * `profiles` grants a named list of columns, both scoped to their own row, so the database
 * refuses anything this code could get wrong. The member id comes from the session, never from
 * the form.
 */
export type SaveResult = { ok: true } | { ok: false; message: string; field?: string };

const GENERIC = "We couldn't save your profile. Please try again.";

export async function completeOnboarding(input: {
  userId: string;
  draft: OnboardingDraft;
  /** The chosen photo's bytes, already checked by `pickImage`. */
  avatar?: { bytes: Uint8Array; contentType: string; extension: string } | null;
  /** The member's current photo, removed only after a new one is saved. */
  previousAvatarPath?: string | null;
}): Promise<SaveResult> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { userId, draft } = input;

  const parsed = onboardingSchema.safeParse({
    memberType: draft.memberType ?? "",
    fields: draft.fields,
    institution: draft.institution,
    qualification: draft.qualification,
    specialty: draft.specialty,
    careerStage: draft.careerStage ?? "",
    purposes: draft.purposes,
    username: draft.username,
    headline: draft.headline,
    bio: draft.bio,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: issue?.message ?? "Please check your answers.",
      field: String(issue?.path[0] ?? "form"),
    };
  }
  const values = parsed.data;

  // The photo, if there is one. Re-checked here even though the picker checked it: this function
  // is the last place before the bytes leave the device.
  let avatarPath: string | undefined;
  if (input.avatar) {
    const check = checkImageBytes(input.avatar.bytes, AVATAR_MAX_BYTES);
    if (!check.ok) return { ok: false, message: check.message, field: "avatar" };
    avatarPath = `${userId}/${randomId()}.${check.extension}`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(avatarPath, check.bytes as unknown as ArrayBuffer, {
        contentType: check.contentType,
      });
    if (error) {
      return { ok: false, message: "We couldn't upload that photo. Try another.", field: "avatar" };
    }
  }

  const cleanUp = async () => {
    if (avatarPath) await supabase?.storage.from("avatars").remove([avatarPath]);
  };

  const { error: prefsError } = await supabase
    .from("onboarding_preferences")
    .update({ purposes: values.purposes })
    .eq("user_id", userId);
  if (prefsError) {
    await cleanUp();
    return { ok: false, message: GENERIC };
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      username: values.username,
      headline: values.headline,
      bio: values.bio ?? null,
      member_type: values.memberType,
      fields: values.fields,
      institution: values.institution,
      qualification: values.qualification,
      specialty: values.specialty ?? null,
      career_stage: values.careerStage,
      ...(avatarPath ? { avatar_path: avatarPath } : {}),
      onboarding_completed: true,
    })
    .eq("id", userId);

  if (profileError) {
    await cleanUp();
    // 23505 is the unique index on profiles.username.
    if (profileError.code === "23505") {
      return { ok: false, message: "That username is already taken.", field: "username" };
    }
    return { ok: false, message: GENERIC };
  }

  if (avatarPath && input.previousAvatarPath) {
    await supabase.storage.from("avatars").remove([input.previousAvatarPath]);
  }

  // Which version of the terms, privacy policy and guidelines was accepted at sign-up. Best
  // effort, exactly as on the web: a failure here never blocks onboarding, and the member has
  // already seen and accepted the documents.
  await recordPolicyConsent(userId);

  // The welcome email is the web's to send. It needs Resend and a server-only key, so there is
  // nothing for this app to do; a member who onboards here simply does not get that email yet.
  return { ok: true };
}

const POLICY_KINDS = ["terms", "privacy", "guidelines"] as const;

/**
 * Records consent for each policy document. The member may insert only `(user_id, kind, version)`
 * into `consent_records` and only for themselves, and a duplicate (23505) is not an error.
 *
 * `POLICY_VERSION` is read from the database's own view of the documents on the web; here the
 * version is passed through from `lib/legal.ts`'s value, which must be kept in step.
 */
async function recordPolicyConsent(userId: string): Promise<void> {
  if (!supabase) return;
  const { POLICY_VERSION } = await import("../../lib/legal");
  await Promise.all(
    POLICY_KINDS.map(async (kind) => {
      await supabase
        ?.from("consent_records")
        .insert({ user_id: userId, kind, version: POLICY_VERSION });
    }),
  );
}

/** Crypto-quality ids are not needed for a storage path, but guessable ones are not acceptable. */
function randomId(): string {
  const bytes = new Uint8Array(16);
  // `crypto.getRandomValues` is provided by `react-native-get-random-values` via the URL
  // polyfill that `lib/supabase.ts` imports; Hermes has it under `globalThis.crypto`.
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
