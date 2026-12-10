import type { Metadata } from "next";
import { AppHeader } from "@/components/layout/app-header";
import { AppPage } from "@/components/layout/app-page";
import { getMemberSecurity, getReviewerSecurity, requireAdmin } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirect";
import { signInApps } from "@/lib/auth/sign-in-app";
import { AdminNav } from "@/features/admin/components/admin-nav";
import { AuthenticatorPanel } from "@/features/security/components/authenticator-panel";
import { MemberStepUpPanel } from "@/features/security/components/member-step-up-panel";
import { listAuthenticatorApps, sessionPassedAuthenticator } from "@/features/security/authenticator";

export const metadata: Metadata = { title: "Sign-in security", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const DONE: Record<string, string> = {
  confirmed: "Confirmed with your authenticator app.",
  removed: "Authenticator app removed.",
  required: "The app is now required for student verification.",
  not_required: "The app is no longer required for student verification.",
  members_required: "The database now requires the second sign-in step from every client.",
  members_not_required: "The database no longer requires the second sign-in step.",
};

export default function AdminSecurityPage({ searchParams }: Props) {
  return (
    <AppPage label="sign-in security">
      <Content searchParams={searchParams} />
    </AppPage>
  );
}

async function Content({ searchParams }: Props) {
  const { user, profile } = await requireAdmin();
  const params = await searchParams;
  const done = DONE[first(params.done) ?? ""];
  const next = first(params.next);
  const [apps, security, members] = await Promise.all([
    listAuthenticatorApps(),
    getReviewerSecurity(),
    getMemberSecurity(),
  ]);
  const confirmed = security.available ? security.confirmed : await sessionPassedAuthenticator();

  return (
    <>
      <AppHeader member={profile} />
      <main id="main" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold text-maroon-900">Sign-in security</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            For administrators: a code from an app on your phone, at sign-in and for reviews.
          </p>
        </div>
        <AdminNav current="security" />
        {done ? <p role="status" className="rounded-xl border border-border bg-maroon-50 p-3 text-sm">{done}</p> : null}
        <div className="max-w-xl space-y-5">
          <AuthenticatorPanel
            screen="admin"
            apps={apps}
            security={{ ...security, confirmed }}
            signInWithApp={signInApps(user).length > 0}
            next={next ? safeNextPath(next, "/admin/security") : undefined}
          />
          <MemberStepUpPanel
            available={members.available}
            required={members.required}
            confirmed={members.available ? members.confirmed : confirmed}
          />
        </div>
      </main>
    </>
  );
}
