import { NextResponse } from "next/server";
import { authenticateBearer, startStepUp } from "@/features/security/native-step-up";

/**
 * Asks for a fresh second-step code, for a client that cannot use the website's cookie flow.
 *
 * Authorised only by the caller's own Supabase access token, which Supabase validates; the member
 * and session this acts on come from that token, never from the request, so nobody can start a
 * step-up on another person's session. The code goes to the member's own verified address and is
 * never in the response. Sending limits are enforced in the database, shared with the web path.
 */
const headers = { "cache-control": "no-store" };

export async function POST(request: Request) {
  const caller = await authenticateBearer(request);
  if (!caller) {
    return NextResponse.json({ error: "Sign in again." }, { status: 401, headers });
  }
  const result = await startStepUp(caller.user, caller.sessionId);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers });
  }
  return NextResponse.json({ sentTo: result.sentTo, minutes: result.minutes }, { headers });
}

export function GET() {
  return new NextResponse(null, { status: 405, headers: { ...headers, allow: "POST" } });
}
