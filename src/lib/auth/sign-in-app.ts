import "server-only";
import type { User } from "@supabase/supabase-js";
import { read, sign } from "@/lib/auth/two-factor";

/**
 * Which authenticator apps may replace the emailed code at sign-in.
 *
 * Supabase lets anyone holding the password add an app to an account that has none, so an app is not
 * trusted just because it is on the account. It is "linked" only after its code was entered in a
 * sign-in that had already passed the second step (see authenticator-actions.ts). The link is a
 * token signed with TWO_FACTOR_SECRET. It is kept in user_metadata, which the account can edit,
 * but cannot forge.
 */

export const SIGN_IN_APPS_KEY = "signin_apps";

type Link = { t: "app"; u: string; f: string };
type Account = Pick<User, "id" | "factors" | "user_metadata">;

function storedLinks(user: Account): string[] {
  const value: unknown = user.user_metadata?.[SIGN_IN_APPS_KEY];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

const linkedFactor = (userId: string, token: string): string | null => {
  const link = read<Link>(token);
  return link?.t === "app" && link.u === userId ? link.f : null;
};

const verifiedApps = (user: Account): string[] =>
  (user.factors ?? []).filter((f) => f.factor_type === "totp" && f.status === "verified").map((f) => f.id);

/** Ids of the account's finished apps that are linked to sign-in. */
export function signInApps(user: Account): string[] {
  const linked = new Set(storedLinks(user).map((token) => linkedFactor(user.id, token)));
  return verifiedApps(user).filter((id) => linked.has(id));
}

/** The list to store after linking `factorId`. Links to apps that no longer exist are dropped. */
export function withSignInApp(user: Account, factorId: string): string[] {
  const keep = new Set(signInApps(user).filter((id) => id !== factorId));
  keep.add(factorId);
  return [...keep].map((f) => sign({ t: "app", u: user.id, f } satisfies Link));
}
