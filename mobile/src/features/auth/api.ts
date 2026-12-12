import * as Linking from "expo-linking";
import { supabase } from "../../lib/supabase";

/**
 * Authentication against the same Supabase project, and the same identities, as the website. A
 * member who registered on the web signs in here with no extra step; the second sign-in step is
 * handled separately in `src/features/step-up/`.
 *
 * Every failure message is deliberately the same sentence whatever went wrong. A different
 * message for a wrong password than for an unknown address tells whoever is asking which
 * addresses have Medyra accounts.
 */
export type AuthResult = { ok: true; needsConfirmation: boolean } | { ok: false; message: string };

const SAME_FOR_EVERY_FAILURE = "That email and password do not match an account.";

/** The web app enforces the real password rules; this is only a courtesy check before a round trip. */
export const MIN_PASSWORD = 8;

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, message: SAME_FOR_EVERY_FAILURE };
  return { ok: true, needsConfirmation: false };
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, message: "Not configured." };
  if (password.length < MIN_PASSWORD) {
    return { ok: false, message: `Use at least ${MIN_PASSWORD} characters.` };
  }
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: confirmRedirect() },
  });
  if (error) return { ok: false, message: "That did not work. Check the address and try again." };
  // No session means email confirmation is on for the project: the member has mail to open.
  return { ok: true, needsConfirmation: data.session === null };
}

/**
 * Sends a recovery email. Always reports success, whether or not the address has an account:
  * saying "no account with that address" is the same disclosure as a different sign-in error.
 */
export async function requestPasswordReset(email: string): Promise<{ ok: true }> {
  if (supabase) {
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirect() });
  }
  return { ok: true };
}

/**
 * Sets a new password for the session the recovery link established.
 *
 * Supabase refuses a password change without an `aal2` session once the member has an
 * authenticator app linked -- the same rule the website lives with -- so that failure is
 * reported as what it is rather than as a generic error.
 */
export async function setNewPassword(password: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: "Not configured." };
  if (password.length < MIN_PASSWORD) {
    return { ok: false, message: `Use at least ${MIN_PASSWORD} characters.` };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (!error) return { ok: true };
  if (/aal2|assurance/i.test(error.message)) {
    return {
      ok: false,
      message:
        "Your account has an authenticator app, so this change has to be made on the Medyra website after verifying with it.",
    };
  }
  return { ok: false, message: "That password could not be set. Try a different one." };
}

/**
 * Signs out of this device only. The trusted-device cookie the website may hold is untouched,
 * which is the same thing an ordinary sign-out does there.
 */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

/**
 * Where Supabase sends the member back to. Both of these must be added to the project's redirect
 * allow-list (Authentication -> URL Configuration) or Supabase refuses the link; in Expo Go the
 * URL is an `exp://` address that changes with the machine's IP, which is why it is computed
 * rather than written down.
 */
export const confirmRedirect = (): string => Linking.createURL("/confirm");
export const resetRedirect = (): string => Linking.createURL("/reset-password");

/**
 * Pulls a session out of a recovery or confirmation link.
 *
 * The client is created with `detectSessionInUrl: false` -- there is no browser URL in a native
 * app -- so the tokens in the link's fragment are handed to Supabase here instead. Returns the
 * link's `type` so the caller knows whether it was a recovery or a confirmation.
 */
export async function consumeAuthLink(
  url: string,
): Promise<{ ok: true; type: string | null } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const fragment = url.includes("#") ? url.slice(url.indexOf("#") + 1) : "";
  const query = url.includes("?") ? url.slice(url.indexOf("?") + 1).split("#")[0] : "";
  const params = new URLSearchParams(fragment || query);

  const errorDescription = params.get("error_description");
  if (errorDescription) {
    return { ok: false, message: "That link has expired. Ask for a new one." };
  }

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) {
    return { ok: false, message: "That link is not valid any more. Ask for a new one." };
  }
  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error) return { ok: false, message: "That link is not valid any more. Ask for a new one." };
  return { ok: true, type: params.get("type") };
}
