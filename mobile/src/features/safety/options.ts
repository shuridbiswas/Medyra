/**
 * Reporting. A copy of `src/features/safety/options.ts` on the web; the reason values must match
 * the `reports_reason_valid` CHECK constraint, and the target types must match the branches in
 * `public.submit_report`.
 */
export const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or bullying" },
  { value: "hate_or_discrimination", label: "Hate or discrimination" },
  { value: "patient_privacy", label: "Identifiable patient or client information" },
  { value: "medical_misinformation", label: "Harmful medical misinformation" },
  { value: "spam", label: "Spam or scams" },
  { value: "impersonation", label: "Impersonation or a false identity" },
  { value: "inappropriate_content", label: "Inappropriate or unsafe content" },
  { value: "safety_concern", label: "Someone may be at risk of harm" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export const reportReasonLabel = (value: string): string =>
  REPORT_REASONS.find((r) => r.value === value)?.label ?? value;

export const REPORT_DETAILS_MAX = 1000;

/**
 * The target types this app can report. `submit_report` also handles `question`, `answer`,
 * `reply`, `community`, `message` and `mentor`; those have no screen here, so the app does not
 * offer them rather than sending a type from a screen that cannot show the thing.
 */
export const REPORT_TARGETS = {
  post: "post",
  comment: "comment",
  profile: "profile",
} as const;

export type ReportTarget = keyof typeof REPORT_TARGETS;

export const NOTICE_LABEL: Record<string, string> = {
  warning: "Warning",
  content_removed: "Content removed",
  suspended: "Account suspended",
  restored: "Account restored",
  appeal_decision: "Appeal decision",
};
