import Link from "next/link";
import { Button } from "@/components/ui/button";
import { controlClass, labelClass, textareaClass } from "@/components/forms/controls";
import { DECLINE_REASONS, DECLINE_REASON_LABEL, KIND_LABEL, ORGANIZATION_KINDS } from "@/features/registry/content";
import { text } from "@/features/student-verification/content";
import {
  addDomain,
  addOrganization,
  addSite,
  addSource,
  editOrganization,
  linkMethodSource,
  resolveRequest,
  reviewEntry,
  setDomainShared,
} from "@/features/registry/admin-actions";
import type {
  AdminDomain,
  AdminOrganization,
  AdminRequest,
  AdminSite,
  AdminSource,
  StewardshipItem,
} from "@/features/registry/types";

/**
 * Steward screens, English only like the rest of the admin area. Every control posts to an action in
 * admin-actions.ts; the database decides whether it is allowed. Text a member typed (a name, a website)
 * is shown as plain text and never as a link.
 */
const date = (v: string | null) => (v ? v.slice(0, 10) : "never");
const ENTITY_TAB: Record<string, string> = { source: "sources", organization: "organizations", site: "organizations", domain: "organizations", method: "due" };
const POPULATIONS = ["student", "faculty", "staff", "employee", "trainee", "researcher", "alumni", "affiliate", "contractor", "volunteer"] as const;
const usable = (sources: AdminSource[]) => sources.filter((s) => s.status === "confirmed" && !s.overdue);

function Hidden({ name, value }: { name: string; value: string | undefined }) {
  return value ? <input type="hidden" name={name} value={value} /> : null;
}

/** Confirm, renew or retire one entry. Everything except a source needs a confirmed source to cite. */
export function ReviewForm({
  entity, id, outcome, sources, tab, org, label,
}: { entity: string; id: string; outcome: "confirm" | "renew" | "deactivate"; sources: AdminSource[]; tab: string; org?: string; label?: string }) {
  const needsSource = entity !== "source" && outcome !== "deactivate";
  const names = { confirm: "Confirm", renew: "Renew", deactivate: "Retire" } as const;
  return (
    <form action={reviewEntry} className="flex flex-wrap items-end gap-2">
      <Hidden name="entity" value={entity} />
      <Hidden name="id" value={id} />
      <Hidden name="outcome" value={outcome} />
      <Hidden name="tab" value={tab} />
      <Hidden name="org" value={org} />
      {needsSource ? (
        <div>
          <label htmlFor={`src-${id}-${outcome}`} className="sr-only">Source for {label ?? entity}</label>
          <select id={`src-${id}-${outcome}`} name="sourceId" required defaultValue="" className={controlClass}>
            <option value="" disabled>Choose a confirmed source</option>
            {usable(sources).map((s) => <option key={s.id} value={s.id}>{s.publisher}: {s.supported_fact.slice(0, 60)}</option>)}
          </select>
        </div>
      ) : null}
      {outcome !== "deactivate" ? (
        <div>
          <label htmlFor={`days-${id}-${outcome}`} className="sr-only">Days until the next review</label>
          <input id={`days-${id}-${outcome}`} name="days" type="number" min={30} max={365} defaultValue={180} className={`${controlClass} w-24`} />
        </div>
      ) : null}
      <Button type="submit" size="sm" variant={outcome === "deactivate" ? "destructive" : "outline"}>{names[outcome]}{label ? ` ${label}` : ""}</Button>
    </form>
  );
}

export function RequestsPanel({ requests, organizations }: { requests: AdminRequest[]; organizations: AdminOrganization[] }) {
  if (requests.length === 0) return <p className="text-sm text-muted-foreground">No suggestions are waiting.</p>;
  return (
    <ul className="space-y-3">
      {requests.map((r) => (
        <li key={r.id} className="space-y-3 rounded-xl border border-border bg-surface p-4 text-sm">
          <div>
            <p className="font-medium text-maroon-900">{r.name}</p>
            <p className="text-xs text-muted-foreground">
              {text(KIND_LABEL[r.kind], "en")} · sent {date(r.created_at)} · {r.same_name_open} open with this name and kind
            </p>
            <p className="text-xs text-muted-foreground">Website the member typed (untrusted, not a link): {r.website ?? "none"}</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <form action={resolveRequest} className="space-y-2 rounded-lg border border-border p-3">
              <Hidden name="requestId" value={r.id} />
              <input type="hidden" name="action" value="create" />
              <p className="text-xs font-semibold text-maroon-900">Add to the registry</p>
              <p className="text-xs text-muted-foreground">Creates an unconfirmed entry. Nothing is offered to members until it is confirmed.</p>
              <label className="flex gap-2 text-xs"><input type="checkbox" name="applyToSameName" /> Apply to every open suggestion with this name</label>
              <Button type="submit" size="sm">Add as unconfirmed</Button>
            </form>
            <form action={resolveRequest} className="space-y-2 rounded-lg border border-border p-3">
              <Hidden name="requestId" value={r.id} />
              <input type="hidden" name="action" value="merge" />
              <label htmlFor={`merge-${r.id}`} className="text-xs font-semibold text-maroon-900">Same as an existing entry</label>
              <select id={`merge-${r.id}`} name="organizationId" required defaultValue="" className={controlClass}>
                <option value="" disabled>Choose an entry</option>
                {organizations.filter((o) => o.status !== "inactive").map((o) => <option key={o.id} value={o.id}>{o.name} ({o.status})</option>)}
              </select>
              <label className="flex gap-2 text-xs"><input type="checkbox" name="applyToSameName" /> Apply to every open suggestion with this name</label>
              <Button type="submit" size="sm" variant="outline">Merge</Button>
            </form>
            <form action={resolveRequest} className="space-y-2 rounded-lg border border-border p-3">
              <Hidden name="requestId" value={r.id} />
              <input type="hidden" name="action" value="decline" />
              <label htmlFor={`decline-${r.id}`} className="text-xs font-semibold text-maroon-900">Decline, with a reason the member sees</label>
              <select id={`decline-${r.id}`} name="reason" required defaultValue="" className={controlClass}>
                <option value="" disabled>Choose a reason</option>
                {DECLINE_REASONS.map((d) => <option key={d} value={d}>{text(DECLINE_REASON_LABEL[d], "en")}</option>)}
              </select>
              <label className="flex gap-2 text-xs"><input type="checkbox" name="applyToSameName" /> Apply to every open suggestion with this name</label>
              <Button type="submit" size="sm" variant="destructive">Decline</Button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}

const REASON_TEXT: Record<StewardshipItem["reason"], string> = {
  overdue: "Review date has passed: it no longer counts for anything until it is renewed.",
  source_overdue: "Its source is overdue or retired.",
  no_source: "Cites a page but has no source link in the registry, so no review date applies.",
  unreviewed: "Not confirmed yet.",
};

export function DuePanel({ items, sources, includeUnreviewed }: { items: StewardshipItem[]; sources: AdminSource[]; includeUnreviewed: boolean }) {
  return (
    <section className="space-y-3" aria-label="Stewardship">
      <p className="text-sm text-muted-foreground">
        Entries whose review date has passed stop counting at once; nothing is changed in the background, so they appear here instead of vanishing.
      </p>
      <Link
        href={includeUnreviewed ? "/admin/registry?tab=due" : "/admin/registry?tab=due&all=1"}
        className="text-sm underline"
      >
        {includeUnreviewed ? "Hide entries nobody has confirmed yet" : "Also show entries nobody has confirmed yet"}
      </Link>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is due.</p> : null}
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface text-sm">
        {items.map((i) => {
          const method = i.entity === "method" ? i.label.slice(i.label.lastIndexOf(": ") + 2) : "";
          return (
            <li key={`${i.entity}-${i.id}-${i.label}`} className="space-y-2 p-3">
              <p>
                <span className="font-medium">{i.entity}</span> · {i.label}
                {i.blocks_use ? <span className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">closed for use</span> : null}
              </p>
              <p className="text-xs text-muted-foreground">{REASON_TEXT[i.reason]} Due {date(i.due_at)}.</p>
              {i.entity === "method" ? (
                <form action={linkMethodSource} className="flex flex-wrap items-end gap-2">
                  <Hidden name="institutionId" value={i.id} />
                  <Hidden name="method" value={method} />
                  <label htmlFor={`link-${i.id}-${method}`} className="sr-only">Source for {i.label}</label>
                  <select id={`link-${i.id}-${method}`} name="sourceId" required defaultValue="" className={controlClass}>
                    <option value="" disabled>Link a confirmed source</option>
                    {usable(sources).map((s) => <option key={s.id} value={s.id}>{s.publisher}: {s.supported_fact.slice(0, 60)}</option>)}
                  </select>
                  <Button type="submit" size="sm" variant="outline">Link</Button>
                </form>
              ) : i.reason === "overdue" || i.reason === "unreviewed" ? (
                <div className="flex flex-wrap gap-3">
                  <ReviewForm entity={i.entity} id={i.id} outcome={i.reason === "unreviewed" ? "confirm" : "renew"} sources={sources} tab={ENTITY_TAB[i.entity]} />
                  <ReviewForm entity={i.entity} id={i.id} outcome="deactivate" sources={sources} tab={ENTITY_TAB[i.entity]} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function SourcesPanel({ sources }: { sources: AdminSource[] }) {
  return (
    <section className="space-y-4" aria-label="Sources">
      <form action={addSource} className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2">
        <input type="hidden" name="tab" value="sources" />
        <div><label htmlFor="src-publisher" className={labelClass}>Publisher</label><input id="src-publisher" name="publisher" required maxLength={200} className={controlClass} /></div>
        <div><label htmlFor="src-url" className={labelClass}>Public address (https, no tokens)</label><input id="src-url" name="url" type="url" required maxLength={500} className={controlClass} /></div>
        <div className="sm:col-span-2"><label htmlFor="src-fact" className={labelClass}>The one fact this page supports</label><input id="src-fact" name="fact" required minLength={5} maxLength={300} className={controlClass} /></div>
        <div>
          <label htmlFor="src-readiness" className={labelClass}>Readiness</label>
          <select id="src-readiness" name="readiness" defaultValue="DISCOVERED" className={controlClass}>
            {["DISCOVERED", "SOURCE_REVIEWED", "CONFIGURED", "CONTRACT_TESTED", "LIVE_VALIDATED", "MANUAL_ONLY", "PERMISSION_REQUIRED", "UNAVAILABLE", "RETIRED"].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div><label htmlFor="src-retrieved" className={labelClass}>Read on</label><input id="src-retrieved" name="retrievedOn" type="date" className={controlClass} /></div>
        <div className="sm:col-span-2"><Button type="submit">Add source (unconfirmed)</Button></div>
      </form>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface text-sm">
        {sources.map((s) => (
          <li key={s.id} className="space-y-2 p-3">
            <p>
              <span className="font-medium">{s.publisher}</span> · {s.status}{s.overdue ? " (overdue)" : ""} · {s.readiness}
            </p>
            <p className="text-xs text-muted-foreground">{s.supported_fact}</p>
            <p className="break-all text-xs text-muted-foreground">{s.url} · read {date(s.retrieved_on)} · checked {date(s.checked_at)} · next review {date(s.review_due_at)}</p>
            {s.status !== "inactive" ? (
              <div className="flex flex-wrap gap-3">
                <ReviewForm entity="source" id={s.id} outcome={s.status === "unconfirmed" ? "confirm" : "renew"} sources={sources} tab="sources" />
                <ReviewForm entity="source" id={s.id} outcome="deactivate" sources={sources} tab="sources" />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function OrganizationFields({ org, p }: { org?: AdminOrganization; p: string }) {
  return (
    <>
      <div>
        <label htmlFor={`${p}-kind`} className={labelClass}>Kind</label>
        <select id={`${p}-kind`} name="kind" defaultValue={org?.kind ?? "employer"} className={controlClass}>
          {ORGANIZATION_KINDS.map((k) => <option key={k} value={k}>{text(KIND_LABEL[k], "en")}</option>)}
        </select>
      </div>
      <div><label htmlFor={`${p}-name`} className={labelClass}>Name</label><input id={`${p}-name`} name="name" required defaultValue={org?.name} maxLength={200} className={controlClass} /></div>
      <div><label htmlFor={`${p}-en`} className={labelClass}>Official English name</label><input id={`${p}-en`} name="nameEn" defaultValue={org?.name_en ?? ""} maxLength={200} className={controlClass} /></div>
      <div><label htmlFor={`${p}-fr`} className={labelClass}>Official French name</label><input id={`${p}-fr`} name="nameFr" defaultValue={org?.name_fr ?? ""} maxLength={200} className={controlClass} /></div>
      <div><label htmlFor={`${p}-muni`} className={labelClass}>Municipality</label><input id={`${p}-muni`} name="municipality" defaultValue={org?.municipality ?? ""} maxLength={100} className={controlClass} /></div>
      <div><label htmlFor={`${p}-url`} className={labelClass}>Official website (https)</label><input id={`${p}-url`} name="officialUrl" type="url" defaultValue={org?.official_url ?? ""} maxLength={300} className={controlClass} /></div>
      <div><label htmlFor={`${p}-parent`} className={labelClass}>Parent entry id (optional)</label><input id={`${p}-parent`} name="parentId" defaultValue={org?.parent_id ?? ""} className={controlClass} /></div>
      <div className="sm:col-span-2"><label htmlFor={`${p}-alias`} className={labelClass}>Other names, legacy names and abbreviations (one per line)</label><textarea id={`${p}-alias`} name="aliases" rows={2} defaultValue={org?.aliases.join("\n") ?? ""} className={textareaClass} /></div>
      <div className="sm:col-span-2"><label htmlFor={`${p}-note`} className={labelClass}>Steward note (staff only)</label><textarea id={`${p}-note`} name="note" rows={2} maxLength={1000} defaultValue={org?.steward_note ?? ""} className={textareaClass} /></div>
    </>
  );
}

export function OrganizationsPanel({
  organizations, selected, domains, sites, sources, status,
}: {
  organizations: AdminOrganization[];
  selected: AdminOrganization | null;
  domains: AdminDomain[];
  sites: AdminSite[];
  sources: AdminSource[];
  status: string | null;
}) {
  return (
    <section className="space-y-4" aria-label="Organizations">
      <nav aria-label="Filter by status" className="flex gap-3 text-sm">
        {[null, "unconfirmed", "confirmed", "inactive"].map((s) => (
          <Link key={s ?? "all"} href={s ? `/admin/registry?tab=organizations&status=${s}` : "/admin/registry?tab=organizations"} aria-current={s === status ? "page" : undefined} className={s === status ? "font-semibold underline" : "underline"}>
            {s ?? "all"}
          </Link>
        ))}
      </nav>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface text-sm">
        {organizations.map((o) => (
          <li key={o.id} className="p-3">
            <Link href={`/admin/registry?tab=organizations&org=${o.id}`} className="font-medium text-maroon-900 underline">{o.name}</Link>
            <span className="block text-xs text-muted-foreground">
              {text(KIND_LABEL[o.kind], "en")} · {o.status}{o.overdue ? " (overdue)" : ""} · {o.domain_count} host(s){o.academic_institution_id ? " · offered as a school" : ""}
            </span>
          </li>
        ))}
      </ul>

      {selected ? (
        <div className="space-y-5 rounded-2xl border border-border bg-surface p-5">
          <header>
            <h2 className="text-lg font-semibold text-maroon-900">{selected.name}</h2>
            <p className="text-xs text-muted-foreground">
              {selected.status}{selected.overdue ? " (overdue)" : ""} · reviewed {date(selected.reviewed_at)} · next review {date(selected.review_due_at)} · source {selected.source_url ?? "none"}
            </p>
            {selected.suggested_url ? <p className="text-xs text-muted-foreground">Website a member suggested (untrusted, not a link): {selected.suggested_url}</p> : null}
            {selected.steward_note ? <p className="mt-1 text-sm">{selected.steward_note}</p> : null}
          </header>
          {selected.status !== "inactive" ? (
            <div className="flex flex-wrap gap-3">
              <ReviewForm entity="organization" id={selected.id} outcome={selected.status === "unconfirmed" ? "confirm" : "renew"} sources={sources} tab="organizations" org={selected.id} />
              <ReviewForm entity="organization" id={selected.id} outcome="deactivate" sources={sources} tab="organizations" org={selected.id} />
            </div>
          ) : null}

          <form action={editOrganization} className="grid gap-3 sm:grid-cols-2">
            <h3 className="text-sm font-semibold text-maroon-900 sm:col-span-2">Edit (a confirmed entry goes back to unconfirmed)</h3>
            <Hidden name="org" value={selected.id} />
            <OrganizationFields org={selected} p="edit" />
            <div className="sm:col-span-2"><Button type="submit" variant="outline">Save</Button></div>
          </form>

          <div>
            <h3 className="text-sm font-semibold text-maroon-900">Email hosts</h3>
            <p className="text-xs text-muted-foreground">Each host is matched exactly. A subdomain is a different host. Nothing is inferred from a name or a website.</p>
            <ul className="mt-2 space-y-2 text-sm">
              {domains.length === 0 ? <li className="text-muted-foreground">None.</li> : null}
              {domains.map((d) => (
                <li key={d.id} className="space-y-2 rounded-lg border border-border p-3">
                  <p>
                    <span className="font-mono">{d.hostname}</span> · {d.purpose} · {d.status}{d.overdue ? " (overdue)" : ""}{d.is_shared ? " · shared" : ""} · populations: {d.populations.join(", ") || "not set"}
                  </p>
                  {d.population_note ? <p className="text-xs text-muted-foreground">{d.population_note}</p> : null}
                  {d.status !== "inactive" ? (
                    <div className="flex flex-wrap gap-3">
                      <ReviewForm entity="domain" id={d.id} outcome={d.status === "unconfirmed" ? "confirm" : "renew"} sources={sources} tab="organizations" org={selected.id} />
                      <ReviewForm entity="domain" id={d.id} outcome="deactivate" sources={sources} tab="organizations" org={selected.id} />
                      <form action={setDomainShared}>
                        <Hidden name="domainId" value={d.id} />
                        <Hidden name="org" value={selected.id} />
                        <input type="hidden" name="shared" value={d.is_shared ? "false" : "true"} />
                        <Button type="submit" size="sm" variant="ghost">{d.is_shared ? "Stop sharing" : "Mark as shared network host"}</Button>
                      </form>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            <form action={addDomain} className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
              <Hidden name="org" value={selected.id} />
              <div><label htmlFor="d-host" className={labelClass}>Host (lower case, no port, no wildcard; international names as xn--)</label><input id="d-host" name="hostname" required maxLength={253} autoComplete="off" className={controlClass} /></div>
              <div>
                <label htmlFor="d-purpose" className={labelClass}>Purpose</label>
                <select id="d-purpose" name="purpose" className={controlClass}><option value="school_email">School email</option><option value="work_email">Work email</option></select>
              </div>
              <fieldset className="sm:col-span-2">
                <legend className={labelClass}>Populations this host may speak for</legend>
                <div className="flex flex-wrap gap-3 text-sm">
                  {POPULATIONS.map((p) => <label key={p} className="flex gap-1"><input type="checkbox" name="populations" value={p} /> {p}</label>)}
                </div>
              </fieldset>
              <div className="sm:col-span-2"><label htmlFor="d-note" className={labelClass}>Caveat from the source (staff only)</label><input id="d-note" name="note" maxLength={500} className={controlClass} /></div>
              <div className="sm:col-span-2"><Button type="submit" variant="outline">Add host (unconfirmed)</Button></div>
            </form>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-maroon-900">Sites</h3>
            <p className="text-xs text-muted-foreground">A site never identifies an employer by itself.</p>
            <ul className="mt-2 space-y-2 text-sm">
              {sites.length === 0 ? <li className="text-muted-foreground">None.</li> : null}
              {sites.map((x) => (
                <li key={x.id} className="space-y-2 rounded-lg border border-border p-3">
                  <p>{x.name} · {x.kind} · {x.municipality ?? "no municipality"} · {x.status}{x.overdue ? " (overdue)" : ""}</p>
                  {x.status !== "inactive" ? (
                    <div className="flex flex-wrap gap-3">
                      <ReviewForm entity="site" id={x.id} outcome={x.status === "unconfirmed" ? "confirm" : "renew"} sources={sources} tab="organizations" org={selected.id} />
                      <ReviewForm entity="site" id={x.id} outcome="deactivate" sources={sources} tab="organizations" org={selected.id} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            <form action={addSite} className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
              <Hidden name="org" value={selected.id} />
              <div className="sm:col-span-2"><label htmlFor="s-name" className={labelClass}>Name</label><input id="s-name" name="name" required maxLength={200} className={controlClass} /></div>
              <div>
                <label htmlFor="s-kind" className={labelClass}>Kind</label>
                <select id="s-kind" name="kind" className={controlClass}>{["campus", "facility", "clinic", "office"].map((k) => <option key={k} value={k}>{k}</option>)}</select>
              </div>
              <div><label htmlFor="s-muni" className={labelClass}>Municipality</label><input id="s-muni" name="municipality" maxLength={100} className={controlClass} /></div>
              <div className="sm:col-span-4"><Button type="submit" variant="outline">Add site (unconfirmed)</Button></div>
            </form>
          </div>
        </div>
      ) : null}

      <form action={addOrganization} className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2">
        <h3 className="text-sm font-semibold text-maroon-900 sm:col-span-2">Add an organization (unconfirmed)</h3>
        <OrganizationFields p="new" />
        <div className="sm:col-span-2"><Button type="submit">Add organization</Button></div>
      </form>
    </section>
  );
}
