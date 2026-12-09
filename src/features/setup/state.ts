import "server-only";
import { cache } from "react";
import { getProfile, getUser, isAdmin } from "@/lib/auth/session";
import { mfaMode } from "@/lib/auth/mfa";
import { isTwoFactorConfigured } from "@/lib/auth/two-factor";
import { signInApps } from "@/lib/auth/sign-in-app";
import { getVerificationNudge, type Nudge } from "@/features/student-verification/nudge";
import { nudgeHref } from "@/features/student-verification/components/verification-nudge";
import { SETUP } from "@/features/setup/content";
import type { SetupItem } from "@/features/setup/types";

export type SetupState = {
  /** Where to link an authenticator app, or null when there is nothing to ask. */
  authenticator: { href: string } | null;
  /** The reminder for an unverified student, or null. */
  verification: { nudge: Nudge; href: string } | null;
};

const nothing: SetupState = { authenticator: null, verification: null };

/**
 * What a signed-in member still has to do. Quiet by design: any check that fails returns
 * "nothing to do" rather than nagging someone who may already have done it.
 */
export const getSetupState = cache(async (memberId: string): Promise<SetupState> => {
  try {
    const user = await getUser();
    if (!user || user.id !== memberId) return nothing;

    // An app can only be added behind the second step, which needs email codes to be set up.
    const canLinkApp = mfaMode() !== "off" && isTwoFactorConfigured() && signInApps(user).length === 0;
    const [admin, profile] = await Promise.all([canLinkApp ? isAdmin(user.id) : false, getProfile(user.id)]);
    const nudge = profile ? await getVerificationNudge(profile) : null;
    return {
      authenticator: canLinkApp ? { href: admin ? "/admin/security" : "/settings/authenticator" } : null,
      verification: nudge ? { nudge, href: nudgeHref(nudge) } : null,
    };
  } catch {
    return nothing;
  }
});

/** The highlighted menu entries. A verification that is only waiting for review needs nothing from the member. */
export function setupItems(state: SetupState): SetupItem[] {
  const items: SetupItem[] = [];
  if (state.authenticator) {
    items.push({ key: "authenticator", label: SETUP.authenticator.menu, href: state.authenticator.href });
  }
  if (state.verification && state.verification.nudge.kind !== "waiting") {
    items.push({ key: "verification", label: SETUP.verification.menu, href: state.verification.href });
  }
  return items;
}
