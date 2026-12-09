import "server-only";
import { createAnonClient } from "@/lib/supabase/anon";
import { reportError } from "@/lib/monitoring/report";

/**
 * Tells the database that this sign-in session just passed the second step (emailed code or
 * authenticator app) that the app checked. With "Require the app for reviews" on, the database accepts a
 * reviewer decision only from a session it has such a record for, so a password and an app enrolled by
 * someone who knows it are not enough.
 *
 * Uses the server-only writer key (the same one as the provider results); the database only keeps the
 * record for administrators. Best effort: it never throws and never blocks sign-in. If it cannot be
 * recorded, the requirement (when on) keeps reviewer functions closed rather than open.
 */
export async function recordReviewerStepUp(userId: string, sessionId: string): Promise<void> {
  const key = process.env.VERIFICATION_WRITER_KEY;
  if (!key || key.length < 32 || !userId || !sessionId) return;
  const client = createAnonClient();
  if (!client) return;
  try {
    const { error } = await client.rpc("record_reviewer_stepup", { p_secret: key, p_user: userId, p_session: sessionId });
    if (error) reportError("reviewer_stepup.record", error);
  } catch (error) {
    reportError("reviewer_stepup.record", error);
  }
}
