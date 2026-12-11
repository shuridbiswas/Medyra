import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppPage } from "@/components/layout/app-page";
import { requireMember } from "@/lib/auth/session";
import { parseLang } from "@/features/student-verification/content";
import { Banner } from "@/features/student-verification/components/wizard";
import { t, text } from "@/features/work-email/content";
import { listMyWorkEmails, listWorkEmailOrganizations } from "@/features/work-email/queries";
import { ConfirmCodeForm, MyWorkEmails, SendCodeForm } from "@/features/work-email/components/work-email-panels";

export const metadata: Metadata = { title: "Confirm a work email", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function WorkEmailPage({ searchParams }: Props) {
  return (
    <AppPage label="work email">
      <Content searchParams={searchParams} />
    </AppPage>
  );
}

async function Content({ searchParams }: Props) {
  const { profile } = await requireMember();
  const params = await searchParams;
  const lang = parseLang(first(params.lang));
  const suffix = lang === "fr" ? "?lang=fr" : "";
  const [organizations, mine] = await Promise.all([listWorkEmailOrganizations(), listMyWorkEmails()]);
  const orgParam = first(params.org);
  // The code form appears only for an organization the member can really pick.
  const waiting = orgParam && UUID.test(orgParam) ? organizations.find((o) => o.id === orgParam) : undefined;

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
        <p className="rounded-xl border border-border bg-maroon-50 p-3 text-sm text-maroon-900">{text(t.proves, lang)}</p>
        <Banner notice={first(params.notice)} error={first(params.error)} />
        <MyWorkEmails items={mine} lang={lang} />
        {organizations.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">{text(t.noOrganizations, lang)}</p>
        ) : (
          <>
            <SendCodeForm organizations={organizations} selected={waiting?.id} lang={lang} />
            {waiting ? <ConfirmCodeForm organization={waiting} lang={lang} /> : null}
          </>
        )}
        <p className="text-sm text-muted-foreground">{text(t.next, lang)}</p>
        <p className="flex flex-wrap gap-4 text-sm">
          <Link href={`/verification/organization${suffix}`} className="underline">{text(t.notListed, lang)}</Link>
          <Link href={`/verification/student${suffix}`} className="underline">{text(t.back, lang)}</Link>
        </p>
      </main>
    </>
  );
}
