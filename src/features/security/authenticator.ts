import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AuthenticatorApp } from "@/features/security/components/authenticator-panel";

/** The signed-in account's finished authenticator apps, oldest first. Null if they cannot be read. */
export async function listAuthenticatorApps(): Promise<AuthenticatorApp[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return null;
  return [...data.totp]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((factor, i) => ({ id: factor.id, label: `App ${i + 1}, added ${factor.created_at.slice(0, 10)}` }));
}

/** Whether this sign-in has passed the app, from the verified token. */
export async function sessionPassedAuthenticator(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  return !error && data?.claims?.aal === "aal2";
}
