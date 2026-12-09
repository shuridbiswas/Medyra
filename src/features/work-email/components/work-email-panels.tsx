import { Button } from "@/components/ui/button";
import { controlClass, labelClass } from "@/components/forms/controls";
import type { Lang } from "@/features/student-verification/content";
import { KIND_LABEL, type OrganizationKind } from "@/features/registry/content";
import { confirmWorkEmailCode, removeWorkEmail, sendWorkEmailCode } from "@/features/work-email/actions";
import { t, text } from "@/features/work-email/content";
import { WORK_CODE_LENGTH } from "@/features/work-email/length";
import type { MyWorkEmail, WorkEmailOrganization } from "@/features/work-email/queries";

const LangField = ({ lang }: { lang: Lang }) => <input type="hidden" name="lang" value={lang} />;

export const organizationLabel = (o: { name: string; name_en: string | null; name_fr: string | null }, lang: Lang) =>
  (lang === "fr" ? o.name_fr : o.name_en) ?? o.name;

const date = (iso: string) => iso.slice(0, 10);

/** Step 1: choose the organization and type the work address. The address is sent once and never shown again. */
export function SendCodeForm({ organizations, selected, lang }: { organizations: WorkEmailOrganization[]; selected?: string; lang: Lang }) {
  return (
    <form action={sendWorkEmailCode} className="space-y-4 rounded-xl border border-border bg-surface p-4" aria-label={text(t.startTitle, lang)}>
      <LangField lang={lang} />
      <div>
        <label htmlFor="we-org" className={labelClass}>{text(t.organizationLabel, lang)}</label>
        <select id="we-org" name="organizationId" required defaultValue={selected ?? ""} className={controlClass}>
          <option value="" disabled>{text(t.organizationPlaceholder, lang)}</option>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {organizationLabel(o, lang)} ({text(KIND_LABEL[o.kind as OrganizationKind] ?? { en: o.kind, fr: o.kind }, lang)})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="we-email" className={labelClass}>{text(t.emailLabel, lang)}</label>
        <input
          id="we-email"
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="off"
          inputMode="email"
          aria-describedby="we-email-help"
          className={controlClass}
        />
        <p id="we-email-help" className="mt-1 text-xs text-muted-foreground">{text(t.emailHelp, lang)}</p>
      </div>
      <Button type="submit">{text(t.send, lang)}</Button>
    </form>
  );
}

/** Step 2: the code for the chosen organization. Shown after a code was requested. */
export function ConfirmCodeForm({ organization, lang }: { organization: WorkEmailOrganization; lang: Lang }) {
  return (
    <form action={confirmWorkEmailCode} className="space-y-4 rounded-xl border border-border bg-surface p-4" aria-label={text(t.codeTitle, lang)}>
      <LangField lang={lang} />
      <input type="hidden" name="organizationId" value={organization.id} />
      <h2 className="text-sm font-semibold text-maroon-900">
        {text(t.codeTitle, lang)} · {organizationLabel(organization, lang)}
      </h2>
      <div>
        <label htmlFor="we-code" className={labelClass}>{text(t.codeLabel, lang)}</label>
        <input
          id="we-code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern={`[0-9 ]{${WORK_CODE_LENGTH},${WORK_CODE_LENGTH + 4}}`}
          maxLength={WORK_CODE_LENGTH + 4}
          aria-describedby="we-code-help"
          className={controlClass}
        />
        <p id="we-code-help" className="mt-1 text-xs text-muted-foreground">{text(t.codeHelp, lang)}</p>
      </div>
      <Button type="submit">{text(t.confirm, lang)}</Button>
    </form>
  );
}

/** The member's own confirmations. The address is not stored, so only the domain is shown. */
export function MyWorkEmails({ items, lang }: { items: MyWorkEmail[]; lang: Lang }) {
  return (
    <section aria-labelledby="my-work-emails" className="space-y-2">
      <h2 id="my-work-emails" className="text-sm font-semibold text-maroon-900">{text(t.yourConfirmed, lang)}</h2>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">{text(t.none, lang)}</p> : null}
      <ul className="space-y-3">
        {items.map((c) => {
          const status = c.revoked_at ? t.statusRemoved : c.is_current ? t.statusCurrent : c.is_expired ? t.statusExpired : t.statusStale;
          return (
            <li key={c.id} className="rounded-xl border border-border bg-surface p-4 text-sm">
              <p className="font-medium text-maroon-900">{organizationLabel({ name: c.organization_name, name_en: c.organization_name_en, name_fr: c.organization_name_fr }, lang)}</p>
              <p className="text-xs text-muted-foreground">
                {text(t.domain, lang)}: {c.email_domain} · {text(t.confirmedOn, lang)} {date(c.confirmed_at)} · {text(t.until, lang)} {date(c.expires_at)}
              </p>
              <p className="mt-2 font-medium">{text(status, lang)}</p>
              {!c.revoked_at && !c.is_current && !c.is_expired ? <p className="text-muted-foreground">{text(t.staleHelp, lang)}</p> : null}
              {c.scope === "network" ? <p className="text-muted-foreground">{text(t.scopeNetwork, lang)}</p> : null}
              {!c.revoked_at ? (
                <form action={removeWorkEmail} className="mt-2">
                  <LangField lang={lang} />
                  <input type="hidden" name="confirmationId" value={c.id} />
                  <Button type="submit" size="sm" variant="outline" aria-label={`${text(t.remove, lang)}: ${c.email_domain}`}>{text(t.remove, lang)}</Button>
                </form>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
