"use client";

import { useActionState } from "react";
import { FormAlert } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import {
  setMemberStepUpRequirement,
  type AuthenticatorState,
} from "@/features/security/authenticator-actions";

const idle: AuthenticatorState = { status: "idle" };
const card = "space-y-3 rounded-2xl border border-border bg-surface p-5";
const heading = "text-base font-semibold text-maroon-900";
const body = "text-sm leading-relaxed text-maroon-900/85";

/**
 * The switch that makes the database require the second sign-in step, not just this app.
 *
 * Until it is on, a session that signed in to Supabase directly -- a native app, a script -- is a
 * full member to every policy, because the step was only ever checked by the website's own
 * cookies. With it on, such a session is refused until the server records that it passed the step.
 */
export function MemberStepUpPanel({
  available,
  required,
  confirmed,
}: {
  available: boolean;
  required: boolean;
  confirmed: boolean;
}) {
  const [state, action] = useActionState(setMemberStepUpRequirement, idle);

  if (!available) {
    return (
      <section className={card} aria-labelledby="member-step-up">
        <h2 id="member-step-up" className={heading}>
          Second step for every client
        </h2>
        <p className={body}>
          Not available on this database yet. It arrives with migration 20261209000001.
        </p>
      </section>
    );
  }

  return (
    <section className={card} aria-labelledby="member-step-up">
      <h2 id="member-step-up" className={heading}>
        Second step for every client
      </h2>
      <p className={body}>
        {required
          ? "The database is checking the second step itself. A session it has no record for cannot read the feed or act as a member, whichever client it came from."
          : "The second step is currently checked only by this website. Anything that signs in to Supabase directly is treated as a full member without it."}
      </p>
      {confirmed ? (
        // React 19 resets a form after its action, which would clear the box when the action fails.
        <form action={action} onReset={(e) => e.preventDefault()} className="space-y-3">
          <input type="hidden" name="required" value={required ? "off" : "on"} />
          {required ? null : (
            <label className={`${body} flex items-start gap-2`}>
              <input type="checkbox" name="acknowledge" value="yes" className="mt-1" />
              <span>
                I know that members signed in right now will have to sign in again, and that this
                does nothing until the server can record the step.
              </span>
            </label>
          )}
          {state.status === "error" ? <FormAlert tone="error">{state.message}</FormAlert> : null}
          <Button type="submit" variant={required ? "outline" : "default"}>
            {required ? "Stop requiring it" : "Require it everywhere"}
          </Button>
        </form>
      ) : (
        <p className={body}>Confirm this sign-in with a code to change this.</p>
      )}
    </section>
  );
}
