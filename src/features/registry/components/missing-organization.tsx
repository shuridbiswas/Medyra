import { Button } from "@/components/ui/button";
import { controlClass, labelClass } from "@/components/forms/controls";
import { text, type Lang } from "@/features/student-verification/content";
import {
  DECLINE_REASON_LABEL,
  KIND_LABEL,
  ORGANIZATION_KINDS,
  REQUEST_STATUS_HELP,
  REQUEST_STATUS_LABEL,
  t,
  type DeclineReason,
} from "@/features/registry/content";
import { submitOrganizationRequest, withdrawOrganizationRequest } from "@/features/registry/actions";
import type { MyOrganizationRequest } from "@/features/registry/types";

const LangField = ({ lang }: { lang: Lang }) => <input type="hidden" name="lang" value={lang} />;

/** The whole form: a name, a kind and an optional public website. There is deliberately nothing else to fill in. */
export function MissingOrganizationForm({ lang }: { lang: Lang }) {
  return (
    <form action={submitOrganizationRequest} className="space-y-4 rounded-xl border border-border bg-surface p-4" aria-label={text(t.title, lang)}>
      <LangField lang={lang} />
      <div>
        <label htmlFor="org-name" className={labelClass}>{text(t.name, lang)}</label>
        <input id="org-name" name="name" required minLength={3} maxLength={200} autoComplete="off" aria-describedby="org-name-help" className={controlClass} />
        <p id="org-name-help" className="mt-1 text-xs text-muted-foreground">{text(t.nameHelp, lang)}</p>
      </div>
      <div>
        <label htmlFor="org-kind" className={labelClass}>{text(t.kind, lang)}</label>
        <select id="org-kind" name="kind" required defaultValue="" className={controlClass}>
          <option value="" disabled>{text(t.kindPlaceholder, lang)}</option>
          {ORGANIZATION_KINDS.map((k) => (
            <option key={k} value={k}>{text(KIND_LABEL[k], lang)}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="org-website" className={labelClass}>{text(t.website, lang)}</label>
        <input id="org-website" name="website" type="url" inputMode="url" pattern="https://.*" maxLength={300} autoComplete="off" aria-describedby="org-website-help" className={controlClass} />
        <p id="org-website-help" className="mt-1 text-xs text-muted-foreground">{text(t.websiteHelp, lang)}</p>
      </div>
      <Button type="submit">{text(t.submit, lang)}</Button>
    </form>
  );
}

/** The member's own suggestions and where each one stands. Never shows who looked at it. */
export function MyOrganizationRequests({ requests, lang }: { requests: MyOrganizationRequest[]; lang: Lang }) {
  return (
    <section aria-labelledby="my-org-requests" className="space-y-2">
      <h2 id="my-org-requests" className="text-sm font-semibold text-maroon-900">{text(t.mine, lang)}</h2>
      {requests.length === 0 ? <p className="text-sm text-muted-foreground">{text(t.none, lang)}</p> : null}
      <ul className="space-y-3">
        {requests.map((r) => (
          <li key={r.id} className="rounded-xl border border-border bg-surface p-4 text-sm">
            <p className="font-medium text-maroon-900">{r.name}</p>
            <p className="text-xs text-muted-foreground">
              {text(r.kind in KIND_LABEL ? KIND_LABEL[r.kind] : t.unknownKind, lang)} · {text(t.sentOn, lang)} {r.created_at.slice(0, 10)}
            </p>
            <p className="mt-2 font-medium">{text(r.status in REQUEST_STATUS_LABEL ? REQUEST_STATUS_LABEL[r.status] : t.unknownStatus, lang)}</p>
            {r.status in REQUEST_STATUS_HELP ? <p className="text-muted-foreground">{text(REQUEST_STATUS_HELP[r.status], lang)}</p> : null}
            {r.status === "declined" && r.decline_reason && r.decline_reason in DECLINE_REASON_LABEL ? (
              <p className="mt-1">
                <span className="text-muted-foreground">{text(t.reason, lang)}: </span>
                {text(DECLINE_REASON_LABEL[r.decline_reason as DeclineReason], lang)}
              </p>
            ) : null}
            {r.status === "submitted" ? (
              <form action={withdrawOrganizationRequest} className="mt-2">
                <LangField lang={lang} />
                <input type="hidden" name="requestId" value={r.id} />
                <Button type="submit" size="sm" variant="outline">{text(t.withdraw, lang)}</Button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
