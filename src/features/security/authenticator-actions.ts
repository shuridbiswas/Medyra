"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getReviewerSecurity, getTwoFactorState, requireAdmin, requireMember } from "@/lib/auth/session";
import { mfaMode } from "@/lib/auth/mfa";
import { isTwoFactorConfigured } from "@/lib/auth/two-factor";
import { safeNextPath } from "@/lib/auth/redirect";
import { SIGN_IN_APPS_KEY, withSignInApp } from "@/lib/auth/sign-in-app";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";

/**
 * Authenticator app (TOTP) for members. Supabase Auth creates and checks the codes; this app never
 * stores the setup key or a code. Every action acts only on the signed-in account's own apps. Adding
 * or linking one needs a sign-in that already passed the second step (see guard), because Supabase
 * lets anyone with the password add an app to an account that has none. Only the requirement switch
 * is for administrators.
 */

export type AuthenticatorState = { status: "idle" | "error"; message?: string };
export type EnrolResult =
  | { ok: true; factorId: string; qr: string; secret: string }
  | { ok: false; error: string };

/** Where each screen lives; the form says which one it came from, and nothing else is accepted. */
const PAGES = { member: "/settings/authenticator", admin: "/admin/security" } as const;
const pageFor = (formData: FormData) => (formData.get("from") === "admin" ? PAGES.admin : PAGES.member);
const GENERIC = "Something went wrong. Please try again.";
const BAD_CODE = "That code did not work. Use the newest code shown for Medyra in your app.";
const CONFIRM_FIRST = "Enter a code from your current authenticator app first (on the Authenticator app page).";
const STEP_UP_FIRST = "Confirm this sign-in with a code first, then try again (sign out and in again if you just did).";

const failed = (message: string): AuthenticatorState => ({ status: "error", message });
const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const factorIdSchema = z.uuid();
const codeSchema = z.string().regex(/^\d{6}$/);

/** The signed-in member, who has passed this sign-in's second step, within the rate limit. */
async function guard() {
  const { user } = await requireMember();
  if (mfaMode() === "off" || !isTwoFactorConfigured() || !(await getTwoFactorState(user.id)).verified) {
    redirect("/mfa/verify");
  }
  const limit = await checkRateLimit("mfa", user.id);
  return { user, limited: limit.ok ? null : limit.message };
}

/** Starts adding an app. The setup key goes to this administrator's screen only. */
export async function startAuthenticatorSetup(): Promise<EnrolResult> {
  const { limited } = await guard();
  if (limited) return { ok: false, error: limited };

  const supabase = await createClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError || !factors) return { ok: false, error: GENERIC };

  // A setup that was started and never finished would otherwise stay behind.
  for (const factor of factors.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Medyra",
    friendlyName: `Authenticator ${new Date().toISOString()}`,
  });
  if (error || !data) {
    if (error?.code === "insufficient_aal") return { ok: false, error: CONFIRM_FIRST };
    reportError("admin.authenticator_enrol", error);
    return { ok: false, error: GENERIC };
  }
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/**
 * Checks a code, which finishes a setup or confirms this sign-in. The app is then linked to sign-in:
 * requireAdmin() has already made this session pass the second step, and the code shows who holds it.
 */
export async function confirmAuthenticator(
  _prev: AuthenticatorState,
  formData: FormData,
): Promise<AuthenticatorState> {
  const { user, limited } = await guard();
  if (limited) return failed(limited);

  const factorId = factorIdSchema.safeParse(text(formData, "factorId"));
  const code = codeSchema.safeParse(text(formData, "code").replace(/\s+/g, ""));
  if (!factorId.success) return failed(GENERIC);
  if (!code.success) return failed("Enter the 6 digits from your app.");

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code: code.data });
  if (error) return failed(BAD_CODE);

  // Read again: an app that was just set up is not on the user loaded before the code.
  const { data: fresh } = await supabase.auth.getUser();
  if (fresh.user?.id === user.id) {
    const { error: linkError } = await supabase.auth.updateUser({
      data: { [SIGN_IN_APPS_KEY]: withSignInApp(fresh.user, factorId.data) },
    });
    // The code was still accepted; the page offers to link the app again.
    if (linkError) reportError("admin.authenticator_link", linkError);
  }

  const page = pageFor(formData);
  revalidatePath(page);
  redirect(safeNextPath(text(formData, "next"), `${page}?done=confirmed`));
}

export async function removeAuthenticator(
  _prev: AuthenticatorState,
  formData: FormData,
): Promise<AuthenticatorState> {
  const { limited } = await guard();
  if (limited) return failed(limited);
  const factorId = factorIdSchema.safeParse(text(formData, "factorId"));
  if (!factorId.success) return failed(GENERIC);

  const supabase = await createClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError || !factors) return failed(GENERIC);

  // With no app left, anyone holding the password could add their own.
  const lastApp = factors.totp.length === 1 && factors.totp[0].id === factorId.data;
  if (lastApp && (await getReviewerSecurity()).required) {
    return failed("Turn the requirement off before removing your only authenticator app.");
  }

  const { error } = await supabase.auth.mfa.unenroll({ factorId: factorId.data });
  if (error) {
    if (error.code === "insufficient_aal") return failed(CONFIRM_FIRST);
    reportError("admin.authenticator_remove", error);
    return failed(GENERIC);
  }
  const page = pageFor(formData);
  revalidatePath(page);
  redirect(`${page}?done=removed`);
}

/**
 * Turns the database's second-step requirement for members on or off (migration 20261209000001).
 *
 * Switching it on makes `private.is_member()` and the feed read policies refuse any session the
 * server has not recorded as having passed the second step, which is what stops a client that
 * signs in to Supabase directly from acting as a member without one. The database refuses to
 * switch it on from a session that has no record of its own, so it cannot be turned on while the
 * recording is failing.
 */
export async function setMemberStepUpRequirement(
  _prev: AuthenticatorState,
  formData: FormData,
): Promise<AuthenticatorState> {
  await requireAdmin();
  const { limited } = await guard();
  if (limited) return failed(limited);
  const required = text(formData, "required") === "on";
  if (required && text(formData, "acknowledge") !== "yes") {
    return failed("Tick the box to say you know members will have to sign in again.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_mfa_required", { p_required: required });
  if (error) {
    if (/confirm this sign-in/i.test(error.message)) return failed(STEP_UP_FIRST);
    reportError("admin.set_member_mfa", error);
    return failed(GENERIC);
  }
  revalidatePath(PAGES.admin);
  redirect(`${PAGES.admin}?done=${required ? "members_required" : "members_not_required"}`);
}

/** Turns the database's requirement on or off. The database itself refuses without the app. */
export async function setReviewerRequirement(
  _prev: AuthenticatorState,
  formData: FormData,
): Promise<AuthenticatorState> {
  await requireAdmin();
  const { limited } = await guard();
  if (limited) return failed(limited);
  const required = text(formData, "required") === "on";
  if (required && text(formData, "acknowledge") !== "yes") {
    return failed("Tick the box to say you know what happens if you lose your phone.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_reviewer_mfa_required", { p_required: required });
  if (error) {
    if (/authenticator app/i.test(error.message)) return failed(CONFIRM_FIRST);
    reportError("admin.set_reviewer_mfa", error);
    return failed(GENERIC);
  }
  revalidatePath(PAGES.admin);
  redirect(`${PAGES.admin}?done=${required ? "required" : "not_required"}`);
}
