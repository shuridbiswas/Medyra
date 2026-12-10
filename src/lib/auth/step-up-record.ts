import "server-only";
import { createAnonClient } from "@/lib/supabase/anon";
import { reportError } from "@/lib/monitoring/report";

/**
 * Tells the database that this sign-in session has passed the second step.
 *
 * Until migration 20261209000001 the proof lived only in the `medyra-2fa` cookie, which means it
 * existed only for clients that speak to the Next.js app. Anything signing in to Supabase
 * directly -- a native app, a script -- held a session that every policy treated as fully
 * authorised, having passed no second step. The record this writes is what
 * `private.is_member()` can require instead.
 *
 * The writer key is server-only and never reaches a browser or a mobile bundle. Best effort: it
 * never throws and never blocks a sign-in. When it cannot be recorded, the requirement (once a
 * person turns it on) keeps the session out rather than letting it in, and the requirement cannot
 * be turned on from a session that has no record -- so a silent failure here cannot lock the
 * product down without somebody noticing first.
 */
export async function recordMemberStepUp(userId: string, sessionId: string): Promise<void> {
  const key = process.env.VERIFICATION_WRITER_KEY;
  if (!key || key.length < 32 || !userId || !sessionId) return;
  const client = createAnonClient();
  if (!client) return;
  try {
    const { error } = await client.rpc("record_member_stepup", {
      p_secret: key,
      p_user: userId,
      p_session: sessionId,
    });
    if (error) reportError("member_stepup.record", error);
  } catch (error) {
    reportError("member_stepup.record", error);
  }
}
