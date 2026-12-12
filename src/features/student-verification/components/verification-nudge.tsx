import { SafetyIcon } from "@/components/icons";
import { LinkButton } from "@/components/ui/link-button";
import { NUDGE } from "@/features/student-verification/content";
import type { Nudge } from "@/features/student-verification/nudge";

/** Where the reminder's button goes. */
export const nudgeHref = (nudge: Nudge) =>
  "requestId" in nudge
    ? `/verification/student?request=${nudge.requestId}`
    : nudge.kind === "waiting"
      ? "/verification/student/status"
      : "/verification/student";

/**
 * The reminder at the top of every page for an unverified student. It cannot be dismissed. The badge
 * confirms enrolment and nothing else, so the wording never says it makes someone trustworthy.
 */
export function VerificationNudge({ nudge, href = nudgeHref(nudge) }: { nudge: Nudge; href?: string }) {
  const copy = NUDGE[nudge.kind];
  return (
    <section
      aria-labelledby="verification-nudge"
      className="flex flex-col gap-3 rounded-2xl border border-maroon-200 bg-maroon-50 p-4 sm:flex-row sm:items-center sm:gap-4"
    >
      <SafetyIcon className="size-6 shrink-0 text-maroon-700" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 id="verification-nudge" className="font-display text-base font-semibold text-maroon-900">
          {copy.title}
        </h2>
        <p className="mt-0.5 text-sm text-maroon-900/85">{copy.body}</p>
        {copy.note ? <p className="mt-1 text-xs text-maroon-900/75">{copy.note}</p> : null}
      </div>
      <LinkButton href={href} variant={nudge.kind === "waiting" ? "outline" : "default"} className="h-10 shrink-0 px-4">
        {copy.action}
      </LinkButton>
    </section>
  );
}
