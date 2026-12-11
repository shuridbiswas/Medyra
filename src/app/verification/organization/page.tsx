import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppPage } from "@/components/layout/app-page";
import { requireMember } from "@/lib/auth/session";
import { parseLang, text } from "@/features/student-verification/content";
import { Banner } from "@/features/student-verification/components/wizard";
import { t } from "@/features/registry/content";
import { listMyOrganizationRequests } from "@/features/registry/queries";
import { MissingOrganizationForm, MyOrganizationRequests } from "@/features/registry/components/missing-organization";

export const metadata: Metadata = { title: "Organization not listed", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function OrganizationNotListedPage({ searchParams }: Props) {
  return (
    <AppPage label="organization not listed">
      <Content searchParams={searchParams} />
    </AppPage>
  );
}

async function Content({ searchParams }: Props) {
  const { profile, user } = await requireMember();
  const params = await searchParams;
  const lang = parseLang(first(params.lang));
  const suffix = lang === "fr" ? "?lang=fr" : "";
  const requests = await listMyOrganizationRequests(user.id);

  return (
    <>
      <AppHeader member={profile} />
      <main id="main" lang={lang} className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold text-maroon-900">{text(t.title, lang)}</h1>
          <nav aria-label="Language" className="flex gap-3 text-sm">
            <Link href="?lang=en" className="underline" lang="en">English</Link>
            <Link href="?lang=fr" className="underline" lang="fr">Français</Link>
          </nav>
        </div>
        <p className="text-sm text-muted-foreground">{text(t.intro, lang)}</p>
        <p className="rounded-xl border border-border bg-maroon-50 p-3 text-sm text-maroon-900">{text(t.notVerification, lang)}</p>
        <Banner notice={first(params.notice)} error={first(params.error)} />
        <MissingOrganizationForm lang={lang} />
        <MyOrganizationRequests requests={requests} lang={lang} />
        <p className="text-sm">
          <Link href={`/verification/student${suffix}`} className="underline">{text(t.back, lang)}</Link>
        </p>
      </main>
    </>
  );
}
