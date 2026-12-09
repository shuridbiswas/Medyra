import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppPage } from "@/components/layout/app-page";
import { requireReviewer } from "@/lib/auth/session";
import { AdminNav, AdminNotice } from "@/features/admin/components/admin-nav";
import { Banner } from "@/features/student-verification/components/wizard";
import {
  listAdminDomains,
  listAdminOrganizations,
  listAdminRequests,
  listAdminSites,
  listAdminSources,
  listStewardshipDue,
} from "@/features/registry/queries";
import { DuePanel, OrganizationsPanel, RequestsPanel, SourcesPanel } from "@/features/registry/components/admin-panels";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Registry", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TABS = [
  { key: "requests", label: "Not-listed suggestions" },
  { key: "due", label: "Stewardship" },
  { key: "organizations", label: "Organizations" },
  { key: "sources", label: "Sources" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const parseTab = (v: string | undefined): Tab => (TABS.find((t) => t.key === v)?.key ?? "requests");
const STATUSES = ["unconfirmed", "confirmed", "inactive"];

export default function AdminRegistryPage({ searchParams }: Props) {
  return (
    <AppPage label="the registry">
      <Content searchParams={searchParams} />
    </AppPage>
  );
}

async function Content({ searchParams }: Props) {
  const { profile } = await requireReviewer();
  const params = await searchParams;
  const tab = parseTab(first(params.tab));
  const orgId = first(params.org);
  const status = STATUSES.includes(first(params.status) ?? "") ? (first(params.status) as string) : null;
  const includeUnreviewed = first(params.all) === "1";

  const needOrganizations = tab === "organizations" || tab === "requests";
  const [sources, organizations, requests, due] = await Promise.all([
    tab === "sources" || tab === "due" || tab === "organizations" ? listAdminSources() : Promise.resolve([]),
    needOrganizations ? listAdminOrganizations(tab === "organizations" ? status : null, null) : Promise.resolve([]),
    tab === "requests" ? listAdminRequests("submitted") : Promise.resolve([]),
    tab === "due" ? listStewardshipDue(includeUnreviewed) : Promise.resolve([]),
  ]);
  const selected = tab === "organizations" && orgId && UUID.test(orgId) ? (organizations.find((o) => o.id === orgId) ?? null) : null;
  const [domains, sites] = selected
    ? await Promise.all([listAdminDomains(selected.id), listAdminSites(selected.id)])
    : [[], []];

  return (
    <>
      <AppHeader member={profile} />
      <main id="main" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold text-maroon-900">Registry</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organizations, hosts and the sources behind them. An entry is a record that a person checked an official source, not a claim about
            anyone who studies or works there. Nothing here is inferred from a name, and no integration with any institution is claimed.
          </p>
        </div>
        <AdminNav current="registry" />
        <AdminNotice />
        <Banner notice={first(params.notice)} error={first(params.error)} />

        <nav aria-label="Registry sections" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/admin/registry?tab=${t.key}`}
              aria-current={t.key === tab ? "page" : undefined}
              className={cn("rounded-full border px-3 py-1 text-sm", t.key === tab ? "border-maroon-600 bg-maroon-50 text-maroon-800" : "border-border text-muted-foreground")}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {tab === "requests" ? <RequestsPanel requests={requests} organizations={organizations} /> : null}
        {tab === "due" ? <DuePanel items={due} sources={sources} includeUnreviewed={includeUnreviewed} /> : null}
        {tab === "organizations" ? (
          <OrganizationsPanel organizations={organizations} selected={selected} domains={domains} sites={sites} sources={sources} status={status} />
        ) : null}
        {tab === "sources" ? <SourcesPanel sources={sources} /> : null}
      </main>
    </>
  );
}
