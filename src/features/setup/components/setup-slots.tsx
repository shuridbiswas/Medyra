import type { ReactNode } from "react";
import { getSetupState, setupItems } from "@/features/setup/state";
import { AuthenticatorNudge } from "@/features/setup/components/authenticator-nudge";
import { VerificationNudge } from "@/features/student-verification/components/verification-nudge";
import type { SetupItem } from "@/features/setup/types";

/** Hands the menu its to-do entries. Reads cookies, so render it inside Suspense. */
export async function WithSetup({
  memberId,
  children,
}: {
  memberId: string;
  children: (items: SetupItem[]) => ReactNode;
}) {
  return children(setupItems(await getSetupState(memberId)));
}

/** Reminders at the top of every signed-in page. They cannot be dismissed; they go away when done. */
export async function SetupBanner({ memberId }: { memberId: string }) {
  const { authenticator, verification } = await getSetupState(memberId);
  if (!authenticator && !verification) return null;
  return (
    <div className="mx-auto w-full max-w-6xl space-y-3 px-4 pt-4 sm:px-6">
      {authenticator ? <AuthenticatorNudge href={authenticator.href} /> : null}
      {verification ? <VerificationNudge nudge={verification.nudge} href={verification.href} /> : null}
    </div>
  );
}
