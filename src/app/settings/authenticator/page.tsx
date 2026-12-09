import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppPage } from "@/components/layout/app-page";
import { requireMember } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirect";
import { mfaMode } from "@/lib/auth/mfa";
import { isTwoFactorConfigured } from "@/lib/auth/two-factor";
import { signInApps } from "@/lib/auth/sign-in-app";
import { AuthenticatorPanel } from "@/features/security/components/authenticator-panel";
import { listAuthenticatorApps, sessionPassedAuthenticator } from "@/features/security/authenticator";

export const metadata: Metadata = { title: "Authenticator app", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const DONE: Record<string, string> = {
  confirmed: "Confirmed with your authenticator app.",
  removed: "Authenticator app removed.",
};

export default function AuthenticatorPage({ searchParams }: Props) {
  return (
    <AppPage label="authenticator app">
      <Content searchParams={searchParams} />
    </AppPage>
  );
}

async function Content({ searchParams }: Props) {
  const { user, profile } = await requireMember();
  const params = await searchParams;
  const done = DONE[first(params.done) ?? ""];
  const next = first(params.next);
  // Adding an app is only safe behind the second step, which needs email codes to be set up.
  const available = mfaMode() !== "off" && isTwoFactorConfigured();
  const [apps, confirmed] = available
    ? await Promise.all([listAuthenticatorApps(), sessionPassedAuthenticator()])
    : [null, false];

  return (
    <>
      <AppHeader member={profile} />
      <main id="main" className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <Link href="/settings/security" className="text-sm font-medium text-maroon-700 underline-offset-4 hover:underline">
            Back to account security
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-maroon-900">Authenticator app</h1>
          <p className="mt-1 text-muted-foreground">
            Sign in with a code from an app on your phone instead of waiting for an email.
          </p>
        </div>
        {done ? <p role="status" className="rounded-xl border border-border bg-maroon-50 p-3 text-sm">{done}</p> : null}
        {available ? (
          <div className="max-w-xl">
            <AuthenticatorPanel
              screen="member"
              apps={apps}
              security={{ available: false, required: false, confirmed }}
              signInWithApp={signInApps(user).length > 0}
              next={next ? safeNextPath(next, "/settings/authenticator") : undefined}
            />
          </div>
        ) : (
          <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm">
            Authenticator apps are not available on this server yet, because emailed sign-in codes are not set up.
          </p>
        )}
      </main>
    </>
  );
}
