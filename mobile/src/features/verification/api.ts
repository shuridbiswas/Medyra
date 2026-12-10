import { supabase } from "../../lib/supabase";

/**
 * Verification badges, read exactly as the web reads them: one `verified_badges()` call per
 * request. The function is `security definer` and evaluates expiry and revocation in SQL, so the
 * app never decides whether somebody is verified -- it only draws what came back. Any failure,
 * including no client at all, yields no badge, which renders as "Not Verified".
 *
 * Nothing here is cached. A credential can be revoked at any moment and a stale "Verified" pill
 * is the one error in this feature that actually misleads somebody.
 */
export type BadgeCredential = {
  claim_type: string;
  institution_name: string;
  institution_name_en: string | null;
  institution_name_fr: string | null;
  program_name: string | null;
  category: string | null;
  category_label_en: string | null;
  category_label_fr: string | null;
  verification_method: string;
  verified_at: string;
  expires_at: string;
};

export type MemberBadge = { credentials: BadgeCredential[] };

const METHOD_LABEL: Record<string, string> = {
  INSTITUTIONAL_EMAIL: "School email",
  ISSUER_BACKED_DOCUMENT_SHARE: "Issuer-backed document share",
  OFFICIAL_ATTESTATION_REVIEW: "Official enrolment evidence",
  REGISTRAR_CONFIRMATION: "Registrar confirmation",
  FEDERATED_INSTITUTION_LOGIN: "Institutional login",
  PROVIDER_VERIFICATION: "External verification provider",
};

export const methodLabel = (method: string): string =>
  METHOD_LABEL[method] ?? METHOD_LABEL.OFFICIAL_ATTESTATION_REVIEW;

const STUDENT_NOUN: Record<string, string> = {
  nursing: "Nursing Student",
  medicine: "Medical Student",
};

/** "Nursing Student" for a confirmed program, or just "Student": what was verified, no more. */
export function credentialTitle(c: BadgeCredential): string {
  if (c.claim_type === "CURRENT_PROGRAM_STUDENT" && c.category) {
    const noun = STUDENT_NOUN[c.category];
    if (noun) return noun;
    const label = c.category_label_en ?? c.program_name ?? "";
    return `${label} Student`;
  }
  return "Student";
}

export const institutionName = (c: BadgeCredential): string =>
  c.institution_name_en ?? c.institution_name;

/** Badges for up to 200 members, in one round trip. */
export async function getBadges(memberIds: string[]): Promise<Map<string, MemberBadge>> {
  const out = new Map<string, MemberBadge>();
  const ids = [...new Set(memberIds)].slice(0, 200);
  if (!supabase || ids.length === 0) return out;

  const { data, error } = await supabase.rpc("verified_badges", { p_users: ids });
  // Failing closed: no badge rather than a guess.
  if (error || !data) return out;

  for (const row of data as BadgeCredential[] & { user_id: string }[]) {
    const entry = out.get(row.user_id) ?? { credentials: [] };
    entry.credentials.push(row as unknown as BadgeCredential);
    out.set(row.user_id, entry);
  }
  return out;
}

/** Adds `badge` to anything with an `id`, mirroring `withBadges` on the web. */
export async function withBadges<T extends { id: string }>(
  members: T[],
): Promise<(T & { badge: MemberBadge | null })[]> {
  const map = await getBadges(members.map((m) => m.id));
  return members.map((m) => ({ ...m, badge: map.get(m.id) ?? null }));
}
