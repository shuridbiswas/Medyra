import "server-only";
import { cookies } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { TRUSTED_DEVICE_DAYS } from "@/lib/auth/mfa";
import { isTwoFactorConfigured, markVerified, read, sign } from "@/lib/auth/two-factor";
import { reportError } from "@/lib/monitoring/report";

/**
 * "Don't ask again on this device for 30 days". The password is still needed at every sign-in; only
 * the second step is skipped.
 *
 * The device holds a signed, HttpOnly cookie for one member. It stops working when it expires, or
 * when the member resets trust (a newer row in trusted_device_resets). Administrators are never
 * trusted this way. Anything that cannot be checked means "not trusted": the member is asked.
 */

type Client = Awaited<ReturnType<typeof createClient>>;
type Trust = { t: "d"; u: string; g: number; e: number };

export const trustCookie = (userId: string) => `medyra-2fa-d-${userId}`;

/** The newest reset id (0 if none), or null when this account may not trust a device. */
async function generation(supabase: Client, userId: string): Promise<number | null> {
  const [role, resets] = await Promise.all([
    supabase.from("staff_roles").select("role").eq("user_id", userId).maybeSingle(),
    supabase
      .from("trusted_device_resets")
      .select("id")
      .eq("user_id", userId)
      .order("id", { ascending: false })
      .limit(1),
  ]);
  if (role.error || resets.error || role.data?.role === "admin") return null;
  return resets.data?.[0]?.id ?? 0;
}

/** Whether to offer the box at all. */
export async function canTrustDevice(supabase: Client, userId: string): Promise<boolean> {
  return (await generation(supabase, userId)) !== null;
}

/** Remembers this device. Returns when the trust ends, or null if it was not given. */
export async function trustDevice(supabase: Client, userId: string): Promise<number | null> {
  const g = await generation(supabase, userId);
  if (g === null) return null;
  const seconds = TRUSTED_DEVICE_DAYS * 24 * 60 * 60;
  const e = Date.now() + seconds * 1000;
  const jar = await cookies();
  jar.set(trustCookie(userId), sign({ t: "d", u: userId, g, e } satisfies Trust), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: seconds,
  });
  return e;
}

/**
 * Called right after the password is accepted: if this device is trusted, this sign-in counts as
 * confirmed. Never throws; failing only means the member is asked for a code.
 */
export async function applyTrustedDevice(supabase: Client, userId: string): Promise<void> {
  if (!isTwoFactorConfigured()) return;
  try {
    const jar = await cookies();
    const trust = read<Trust>(jar.get(trustCookie(userId))?.value);
    if (!trust || trust.t !== "d" || trust.u !== userId || trust.e <= Date.now()) return;
    if ((await generation(supabase, userId)) !== trust.g) return;
    const { data, error } = await supabase.auth.getClaims();
    const sessionId = data?.claims?.session_id;
    if (error || typeof sessionId !== "string") return;
    await markVerified(userId, sessionId, trust.e);
  } catch (error) {
    reportError("two_factor.trusted_device", error);
  }
}

/** Ends the 30-day skip on every device, this one included. */
export async function forgetTrustedDevices(supabase: Client, userId: string): Promise<void> {
  const { error } = await supabase.from("trusted_device_resets").insert({ user_id: userId });
  if (error) reportError("two_factor.trusted_device_reset", error);
  (await cookies()).delete(trustCookie(userId));
}
