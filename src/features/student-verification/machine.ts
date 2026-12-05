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

/**
 * The date by which a member is asked to submit verification evidence, counted from when they
 * joined. `graceDays` comes from verification_policy.submission_grace_days (60 by default).
 *
 * Nothing is revoked when this passes: the member keeps their account, their content and every
 * permission they had, and stays Not Verified until they submit. It exists so the UI can show a
 * date. See docs/verification/SPEC_V2_GAP_AUDIT.md section 4.3.
 */
export function submissionDeadline(joinedAt: Date | string, graceDays: number): Date {
  const joined = joinedAt instanceof Date ? joinedAt : new Date(joinedAt);
  if (Number.isNaN(joined.getTime())) throw new RangeError("submissionDeadline: invalid joinedAt");
  if (!Number.isInteger(graceDays) || graceDays < 1) throw new RangeError("submissionDeadline: graceDays must be a positive integer");
  const deadline = new Date(joined.getTime());
  deadline.setUTCDate(deadline.getUTCDate() + graceDays);
  return deadline;
}

/** Whether the member is still inside the submission window. `now` is explicit so this stays pure. */
export const withinSubmissionWindow = (deadline: Date, now: Date) => now.getTime() <= deadline.getTime();

/** Requests a member can still act on (matches the unique "one open request" index). */
export const OPEN_STATUSES: readonly RequestStatus[] = [
  "DRAFT",
  "AWAITING_EMAIL_VERIFICATION",
  "AWAITING_EVIDENCE",
  "SUBMITTED",
  "UNDER_REVIEW",
  "MORE_INFORMATION_REQUIRED",
];
