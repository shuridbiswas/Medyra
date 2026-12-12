import Link from "next/link";
import { AuthenticatorIcon } from "@/components/icons";

/** On the account security page: where to set up or manage the authenticator app, and what sign-in uses. */
export function AuthenticatorCard({ linked, href }: { linked: boolean; href: string }) {
  return (
    <section aria-labelledby="authenticator-card" className="rounded-2xl border border-border bg-surface p-5 sm:p-7">
      <h2 id="authenticator-card" className="flex items-center gap-2 text-xl font-bold text-maroon-900">
        <AuthenticatorIcon className="size-5 text-maroon-600" aria-hidden="true" />
        Authenticator app
      </h2>
      <p className="mt-3 text-sm text-maroon-900/85">
        {linked
          ? "Sign-in asks for a code from your phone app. You can still choose an emailed code on that screen."
          : "Sign-in emails you a code. Set up an app on your phone to be asked for its code instead, with no email to wait for."}
      </p>
      <p className="mt-3 text-sm">
        <Link href={href} className="font-medium text-maroon-700 underline underline-offset-2">
          {linked ? "Manage your authenticator app" : "Set up an authenticator app"}
        </Link>
      </p>
    </section>
  );
}
