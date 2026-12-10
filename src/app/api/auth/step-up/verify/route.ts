import { NextResponse } from "next/server";
import { authenticateBearer, confirmStepUp } from "@/features/security/native-step-up";

/**
 * Checks a second-step code from a client that cannot use the website's cookie flow, and on
 * success records the step for that sign-in session -- the same record the website writes, so the
 * two are indistinguishable afterwards.
 *
 * Authorised only by the caller's own Supabase access token. Wrong guesses are counted in the
 * database, where this app cannot erase them, and every refusal is one short sentence that says
 * nothing about whether the account or the challenge exists.
 */
const headers = { "cache-control": "no-store" };

export async function POST(request: Request) {
  const caller = await authenticateBearer(request);
  if (!caller) {
    return NextResponse.json({ error: "Sign in again." }, { status: 401, headers });
  }
  let code = "";
  try {
    const body: unknown = await request.json();
    const value = (body as { code?: unknown }).code;
    code = typeof value === "string" ? value.replace(/\s/g, "") : "";
  } catch {
    code = "";
  }
  const result = await confirmStepUp(caller.user, caller.sessionId, code);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers });
  }
  return NextResponse.json({ ok: true }, { headers });
}

export function GET() {
  return new NextResponse(null, { status: 405, headers: { ...headers, allow: "POST" } });
}
