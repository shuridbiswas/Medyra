import "server-only";
import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createAnonClient } from "@/lib/supabase/anon";
import { codeDigestHex, generateCode, isTwoFactorConfigured } from "@/lib/auth/two-factor";
import { CODE_TTL_MINUTES, maskEmail } from "@/lib/auth/mfa";
import { sendToMember } from "@/lib/email/send";
import { twoFactorCodeEmail } from "@/lib/email/templates";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";

/**
 * The second sign-in step for a client that is not the website.
 *
 * The website keeps its challenge in a signed HttpOnly cookie. A native app has no cookie jar, and
 * handing it the same keyed digest would be worse than the cookie: six digits behind a digest the
 * holder can test offline is a million guesses. So the challenge lives in the database instead
 * (migration 20261209000002), the code is emailed to the member's own verified address, and
 * neither the code nor the secret ever reaches the client.
 *
 * Everything here is authorised by the member's own Supabase access token, which Supabase itself
 * validates. The writer key is what lets this server write the challenge; it never leaves the
 * server, and the member id and session id come from the validated token, never from the request
 * body -- so a client cannot ask for a step-up on somebody else's session.
 */

const GENERIC = "Something went wrong. Please try again.";
const NOT_SET_UP = "Email codes are not set up on this server.";

export type StepUpStart = { ok: true; sentTo: string; minutes: number } | { ok: false; error: string };
export type StepUpConfirm = { ok: true } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

/** The caller, as Supabase itself vouches for them. Null means no valid token. */
export async function authenticateBearer(request: Request): Promise<{ user: User; sessionId: string } | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const env = getSupabaseEnv();
  if (!env) return null;

  const client = createSupabaseClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;

  // Safe to read without verifying again: getUser above is what established the token is genuine.
  const sessionId = sessionIdOf(token);
  return sessionId ? { user: data.user, sessionId } : null;
}

function sessionIdOf(token: string): string | null {
  try {
    const body = token.split(".")[1];
    if (!body) return null;
    const claims: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const id = (claims as { session_id?: unknown }).session_id;
    return typeof id === "string" && id.length >= 8 && id.length <= 64 ? id : null;
  } catch {
    return null;
  }
}

/**
 * Emails a fresh code and stores its digest against this session.
 *
 * The challenge is stored first, because that is where the one-a-minute and five-an-hour limits
 * are checked, and a client must not be able to make the server send mail and only then be told
 * it was over the limit. The cost is that a send which fails afterwards still uses up the
 * member's minute; they can ask again once it passes.
 */
export async function startStepUp(user: User, sessionId: string): Promise<StepUpStart> {
  if (!isTwoFactorConfigured()) return fail(NOT_SET_UP);
  const key = process.env.VERIFICATION_WRITER_KEY;
  if (!key || key.length < 32) return fail(NOT_SET_UP);
  if (!user.email) return fail(GENERIC);

  const limited = await checkRateLimit("mfa", user.id);
  if (!limited.ok) return fail(limited.message);

  const client = createAnonClient();
  if (!client) return fail(GENERIC);

  const code = generateCode();
  const { data, error } = await client.rpc("member_step_up_start", {
    p_secret: key,
    p_user: user.id,
    p_session: sessionId,
    p_code_hash: codeDigestHex(user.id, sessionId, code),
    p_minutes: CODE_TTL_MINUTES,
  });
  if (error) {
    reportError("native_step_up.start", error);
    return fail(GENERIC);
  }
  if (data === "cooldown") return fail("A code was just sent. Please wait a minute before asking for another.");
  if (data === "too_many") return fail("Too many codes requested. Please try again in a while.");
  if (data !== "ok") return fail(GENERIC);

  const sent = await sendToMember(
    user,
    twoFactorCodeEmail({
      firstName: String(user.user_metadata?.first_name ?? ""),
      code,
      minutes: CODE_TTL_MINUTES,
    }),
    "security",
  );
  if (sent.status !== "sent") {
    return fail("We could not send the email right now. Please try again in a few minutes.");
  }
  return { ok: true, sentTo: maskEmail(user.email), minutes: CODE_TTL_MINUTES };
}

/** Checks a code. The database counts the wrong guesses, so this app cannot reset them. */
export async function confirmStepUp(user: User, sessionId: string, code: string): Promise<StepUpConfirm> {
  if (!/^\d{6}$/.test(code)) return fail("Enter the 6-digit code from the email.");
  if (!isTwoFactorConfigured()) return fail(NOT_SET_UP);
  const key = process.env.VERIFICATION_WRITER_KEY;
  if (!key || key.length < 32) return fail(NOT_SET_UP);

  const client = createAnonClient();
  if (!client) return fail(GENERIC);

  const { data, error } = await client.rpc("member_step_up_confirm", {
    p_secret: key,
    p_user: user.id,
    p_session: sessionId,
    p_code_hash: codeDigestHex(user.id, sessionId, code),
  });
  if (error) {
    reportError("native_step_up.confirm", error);
    return fail(GENERIC);
  }
  switch (data) {
    case "ok":
      return { ok: true };
    case "wrong":
      return fail("That code did not work. Check the newest email and try again.");
    case "expired":
      return fail("That code has expired. Ask for a new one.");
    case "too_many":
      return fail("Too many wrong codes. Please wait 15 minutes and request a new code.");
    default:
      return fail(GENERIC);
  }
}
