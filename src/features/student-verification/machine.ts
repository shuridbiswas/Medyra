/**
 * The request status machine. Mirrors private.can_transition() in the database (the database is
 * the authority; a test compares every pair so the two cannot drift).
 */
export const STATUSES = [
  "DRAFT",
  "AWAITING_EMAIL_VERIFICATION",
  "AWAITING_EVIDENCE",
  "SUBMITTED",
  "UNDER_REVIEW",
  "MORE_INFORMATION_REQUIRED",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
  "REVOKED",
] as const;
export type RequestStatus = (typeof STATUSES)[number];

export const TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  DRAFT: ["AWAITING_EMAIL_VERIFICATION", "AWAITING_EVIDENCE", "WITHDRAWN"],
  AWAITING_EMAIL_VERIFICATION: ["AWAITING_EVIDENCE", "WITHDRAWN"],
  AWAITING_EVIDENCE: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "WITHDRAWN"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "MORE_INFORMATION_REQUIRED", "WITHDRAWN"],
  MORE_INFORMATION_REQUIRED: ["SUBMITTED", "WITHDRAWN"],
  APPROVED: ["EXPIRED", "REVOKED"],
  REJECTED: [],
  WITHDRAWN: [],
  EXPIRED: [],
  REVOKED: [],
};

export const canTransition = (from: RequestStatus, to: RequestStatus) => TRANSITIONS[from].includes(to);

/** Requests a member can still act on (matches the unique "one open request" index). */
export const OPEN_STATUSES: readonly RequestStatus[] = [
  "DRAFT",
  "AWAITING_EMAIL_VERIFICATION",
  "AWAITING_EVIDENCE",
  "SUBMITTED",
  "UNDER_REVIEW",
  "MORE_INFORMATION_REQUIRED",
];

/**
 * Which methods a member may request at an institution. Mirrors the registry check in
 * public.start_student_verification() (the database is the authority; a PGlite test checks the
 * same cases through the function so the two cannot drift).
 *
 * OFFICIAL_ATTESTATION_REVIEW needs nothing from the institution: a member obtains an official
 * document by whatever means the school offers and a Medyra reviewer validates it. It is always
 * available, which is why fifteen institutions nobody has researched are still verifiable.
 *
 * The other two name a specific institutional procedure, so they may only be offered where the
 * registry records one. 'documented' means we read the page; 'requires_permission' means the
 * procedure exists but Medyra has no agreement for automated receipt, which still leaves the
 * member-initiated route. 'unverified' means we know of no procedure at all: offering it would ask
 * a member to follow instructions that do not exist, and there is no page to send them to.
 */
export const GATED_METHODS = ["ISSUER_BACKED_DOCUMENT_SHARE", "REGISTRAR_CONFIRMATION"] as const;
export type MethodStatus = "documented" | "requires_permission" | "unverified";

export function isRequestableMethod(
  method: string,
  rows: readonly { method: string; status: MethodStatus }[],
): boolean {
  if (method === "OFFICIAL_ATTESTATION_REVIEW") return true;
  if (!(GATED_METHODS as readonly string[]).includes(method)) return false;
  return rows.some((r) => r.method === method && r.status !== "unverified");
}
