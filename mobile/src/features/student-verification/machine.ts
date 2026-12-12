/**
 * The request status machine. A copy of `src/features/student-verification/machine.ts` on the web,
 * which is itself a mirror of `private.can_transition()` in the database.
 *
 * The database is the authority: a trigger on the requests table refuses any transition not in
 * its own list, and refuses changing a request's owner, institution, claim, program or method at
 * all. This copy exists so a screen can grey out a button, never to decide anything.
 *
 * `src/features/student-verification/verification.test.ts` compares this table against the web's
 * source text, so the two cannot drift.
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

export const canTransition = (from: RequestStatus, to: RequestStatus) =>
  TRANSITIONS[from].includes(to);

/** Requests a member can still act on. Matches the unique "one open request" index. */
export const OPEN_STATUSES: readonly RequestStatus[] = [
  "DRAFT",
  "AWAITING_EMAIL_VERIFICATION",
  "AWAITING_EVIDENCE",
  "SUBMITTED",
  "UNDER_REVIEW",
  "MORE_INFORMATION_REQUIRED",
];

export const isOpen = (status: RequestStatus) => OPEN_STATUSES.includes(status);

/** A member can withdraw from any open status, and only from an open status. */
export const canWithdraw = (status: RequestStatus) => canTransition(status, "WITHDRAWN");

/** Evidence can be added only while the request is waiting for it; the database enforces this. */
export const canAddEvidence = (status: RequestStatus) => status === "AWAITING_EVIDENCE";

export const canSubmit = (status: RequestStatus) => canTransition(status, "SUBMITTED");

/**
 * A finished request that leaves the member free to start another one. `APPROVED` is absent on
 * purpose: an approved request is not finished, it holds a live credential that expires.
 */
export const isFinished = (status: RequestStatus) =>
  status === "REJECTED" || status === "WITHDRAWN" || status === "EXPIRED" || status === "REVOKED";

export const METHODS = [
  "OFFICIAL_ATTESTATION_REVIEW",
  "ISSUER_BACKED_DOCUMENT_SHARE",
  "REGISTRAR_CONFIRMATION",
] as const;
export type Method = (typeof METHODS)[number];

/**
 * Which methods may be offered at an institution. Mirrors the registry check inside
 * `start_student_verification()`.
 *
 * `OFFICIAL_ATTESTATION_REVIEW` needs nothing from the institution -- the member obtains an
 * official document however the school provides one and a Medyra reviewer validates it -- so it
 * is always available. The other two name a specific institutional procedure and may only be
 * offered where the registry records one: `unverified` means Medyra knows of no procedure, and
 * offering it would send a member to instructions that do not exist.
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

/** What each method needs the member to add. Registrar confirmation needs nothing. */
export const EVIDENCE_SHAPE: Record<Method, { file: boolean; reference: boolean }> = {
  OFFICIAL_ATTESTATION_REVIEW: { file: true, reference: true },
  ISSUER_BACKED_DOCUMENT_SHARE: { file: false, reference: true },
  REGISTRAR_CONFIRMATION: { file: false, reference: false },
};

/** At most 5 items per request; the database enforces it too. */
export const MAX_EVIDENCE_ITEMS = 5;
