import { Button } from "@/components/ui/button";
import { controlClass, labelClass } from "@/components/forms/controls";
import {
  copyAnalysisToChecklist,
  recordAuthenticity,
  runDocumentCheck,
} from "@/features/student-verification/admin-actions";
import {
  AUTHENTICITY_LABEL,
  suggest,
  TYPE_LABEL,
  VERDICT_LABEL,
  type AnalysisRow,
} from "@/features/verification/documents/suggestion";

const NAME_LABEL: Record<string, string> = {
  matched: "Matches the member",
  mismatch: "Does not match",
  ambiguous: "Unclear",
  not_checked: "Not checked",
};

/** The AI reading aid for one uploaded file: a button, what was read, and the reviewer's finding. */
export function DocumentCheckPanel({
  requestId,
  evidenceId,
  analysis,
  underReview,
  inspected,
  availability,
  institutionId,
  requestedProgramId,
  today,
}: {
  requestId: string;
  evidenceId: string;
  analysis: AnalysisRow | null;
  underReview: boolean;
  inspected: boolean;
  /** Why the check cannot be run for this request, or null when it can. */
  availability: string | null;
  institutionId: string;
  requestedProgramId: string | null;
  today: string;
}) {
  if (!analysis && !underReview) return null;
  const suggestion = analysis ? suggest(analysis, { institutionId, requestedProgramId, today }) : null;
  const hidden = (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="evidenceId" value={evidenceId} />
    </>
  );

  return (
    <section aria-label="AI document check" className="mt-3 space-y-2 rounded-lg bg-maroon-50/60 p-3">
      <h4 className="text-sm font-semibold text-maroon-900">AI check (test documents only)</h4>
      <p className="text-xs text-muted-foreground">
        A reading aid that can be wrong. It cannot tell whether a document is genuine and it never approves anyone.
      </p>

      {underReview ? (
        availability ? (
          <p className="text-xs text-muted-foreground">{availability}</p>
        ) : !inspected ? (
          <p className="text-xs text-muted-foreground">Inspect the file first, then run the check.</p>
        ) : (
          <form action={runDocumentCheck}>
            {hidden}
            <Button type="submit" size="sm" variant="outline">{analysis ? "Run AI check again" : "Run AI check"}</Button>
          </form>
        )
      ) : null}

      {analysis && suggestion ? (
        <>
          <p className="text-sm font-semibold text-maroon-900">Suggestion: {VERDICT_LABEL[suggestion.verdict]}</p>
          {suggestion.reasons.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {suggestion.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          ) : null}
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div><dt className="inline text-muted-foreground">Document: </dt><dd className="inline">{TYPE_LABEL[analysis.document_type] ?? "Not recognised"}</dd></div>
            <div><dt className="inline text-muted-foreground">Name: </dt><dd className="inline">{NAME_LABEL[analysis.name_match] ?? "Unclear"}</dd></div>
            <div><dt className="inline text-muted-foreground">School: </dt><dd className="inline">{analysis.matched_institution_id === institutionId ? "Matches the request" : "Not matched"}</dd></div>
            <div><dt className="inline text-muted-foreground">Program: </dt><dd className="inline">{analysis.program?.official_name ?? "Not matched"}</dd></div>
            <div><dt className="inline text-muted-foreground">Term: </dt><dd className="inline">{analysis.term_start ?? "?"} to {analysis.term_end ?? "?"}</dd></div>
            <div><dt className="inline text-muted-foreground">Read by: </dt><dd className="inline">{analysis.model_version}</dd></div>
          </dl>
          <p className="text-sm">
            <span className="text-muted-foreground">Your finding: </span>
            {AUTHENTICITY_LABEL[analysis.authenticity] ?? "Not recorded yet"}
          </p>
          {underReview ? (
            <div className="flex flex-wrap items-end gap-2">
              <form action={recordAuthenticity} className="flex flex-wrap items-end gap-2">
                {hidden}
                <input type="hidden" name="analysisId" value={analysis.id} />
                <div>
                  <label htmlFor={`auth-${analysis.id}`} className={labelClass}>Is it genuine? How do you know?</label>
                  <select id={`auth-${analysis.id}`} name="state" required defaultValue="" className={controlClass}>
                    <option value="" disabled>Choose what you found</option>
                    {Object.entries(AUTHENTICITY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <Button type="submit" size="sm" variant="outline">Save finding</Button>
              </form>
              <form action={copyAnalysisToChecklist}>
                {hidden}
                <Button type="submit" size="sm">Copy into checklist</Button>
              </form>
              <p className="w-full text-xs text-muted-foreground">
                Copying works only after you confirm it is genuine and have saved an identity reference in the checklist.
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
