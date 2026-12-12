import { AuthenticatorIcon } from "@/components/icons";
import { LinkButton } from "@/components/ui/link-button";
import { SETUP } from "@/features/setup/content";

/** Sits at the top of every signed-in page until the member has linked an authenticator app. */
export function AuthenticatorNudge({ href }: { href: string }) {
  const copy = SETUP.authenticator;
  return (
    <section
      aria-labelledby="authenticator-nudge"
      className="flex flex-col gap-3 rounded-2xl border border-maroon-200 bg-maroon-50 p-4 sm:flex-row sm:items-center sm:gap-4"
    >
      <AuthenticatorIcon className="size-6 shrink-0 text-maroon-700" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 id="authenticator-nudge" className="font-display text-base font-semibold text-maroon-900">
          {copy.title}
        </h2>
        <p className="mt-0.5 text-sm text-maroon-900/85">{copy.body}</p>
      </div>
      <LinkButton href={href} className="h-10 shrink-0 px-4">
        {copy.action}
      </LinkButton>
    </section>
  );
}
