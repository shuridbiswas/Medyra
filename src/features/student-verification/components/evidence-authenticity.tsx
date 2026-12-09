import { Button } from "@/components/ui/button";
import { controlClass, labelClass } from "@/components/forms/controls";
import { recordEvidenceAuthenticity } from "@/features/student-verification/admin-actions";
import { AUTHENTICITY_LABEL } from "@/features/verification/documents/suggestion";

/** The reviewer's finding about whether one item is genuine. A program credential needs one. */
export function EvidenceAuthenticity({
  requestId,
  evidenceId,
  finding,
  underReview,
}: {
  requestId: string;
  evidenceId: string;
  finding: string;
  underReview: boolean;
}) {
  return (
    <div className="mt-2 space-y-2">
      <p className="text-sm">
        <span className="text-muted-foreground">Genuine? </span>
        {AUTHENTICITY_LABEL[finding] ?? "Not recorded yet"}
      </p>
      {underReview ? (
        <form action={recordEvidenceAuthenticity} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="requestId" value={requestId} />
          <input type="hidden" name="evidenceId" value={evidenceId} />
          <div>
            <label htmlFor={`genuine-${evidenceId}`} className={labelClass}>How do you know?</label>
            <select id={`genuine-${evidenceId}`} name="state" required defaultValue="" className={controlClass}>
              <option value="" disabled>Choose what you found</option>
              {Object.entries(AUTHENTICITY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <Button type="submit" size="sm" variant="outline">Save finding</Button>
        </form>
      ) : null}
    </div>
  );
}
