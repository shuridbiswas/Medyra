"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Field, FormAlert, SubmitButton } from "@/components/forms/fields";
import { controlClass, labelClass } from "@/components/forms/controls";
import { Button } from "@/components/ui/button";
import {
  confirmAuthenticator,
  removeAuthenticator,
  setReviewerRequirement,
  startAuthenticatorSetup,
  type AuthenticatorState,
  type EnrolResult,
} from "@/features/security/authenticator-actions";

export type AuthenticatorApp = { id: string; label: string };

/** Which screen shows the panel, so an action returns to it. */
export type PanelScreen = "member" | "admin";

const idle: AuthenticatorState = { status: "idle" };
const card = "space-y-3 rounded-2xl border border-border bg-surface p-5";
const heading = "text-base font-semibold text-maroon-900";
const body = "text-sm leading-relaxed text-maroon-900/85";

function CodeField() {
  return (
    <Field
      label="6-digit code from the app"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={7}
      required
    />
  );
}

const Problem = ({ state }: { state: AuthenticatorState }) =>
  state.status === "error" ? <FormAlert tone="error">{state.message}</FormAlert> : null;

/** The code screen: confirms this sign-in with an app that is already set up. */
function ConfirmCodeForm({ apps, next, from }: { apps: AuthenticatorApp[]; next?: string; from: PanelScreen }) {
  const [state, action] = useActionState(confirmAuthenticator, idle);
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <input type="hidden" name="from" value={from} />
      {apps.length === 1 ? (
        <input type="hidden" name="factorId" value={apps[0].id} />
      ) : (
        <div>
          <label htmlFor="factor" className={labelClass}>Which app</label>
          <select id="factor" name="factorId" className={controlClass}>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </div>
      )}
      <CodeField />
      <Problem state={state} />
      <SubmitButton pendingLabel="Checking…">Confirm code</SubmitButton>
    </form>
  );
}

function AddApp({ another, from }: { another: boolean; from: PanelScreen }) {
  const [setup, setSetup] = useState<EnrolResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action] = useActionState(confirmAuthenticator, idle);

  if (!setup?.ok) {
    return (
      <div className="space-y-3">
        {setup ? <FormAlert tone="error">{setup.error}</FormAlert> : null}
        <Button
          type="button"
          variant={another ? "outline" : "default"}
          disabled={pending}
          onClick={() => startTransition(async () => setSetup(await startAuthenticatorSetup()))}
        >
          {pending ? "Preparing…" : another ? "Add a backup app" : "Set up an authenticator app"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ol className={`${body} list-decimal space-y-1 pl-5`}>
        <li>Open an authenticator app on your phone and choose to add an account.</li>
        <li>Scan this square, or type the setup key into the app.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {/* A data URL from Supabase Auth; next/image adds nothing for it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} className="rounded-lg border border-border bg-white p-2" />
      <p className={body}>
        Setup key: <code className="font-mono text-sm break-all select-all">{setup.secret}</code>
      </p>
      <p className="text-xs text-muted-foreground">Do not photograph or share the square or the key. They work like a password.</p>
      <form action={action} className="space-y-3" noValidate>
        <input type="hidden" name="factorId" value={setup.factorId} />
        <input type="hidden" name="from" value={from} />
        <CodeField />
        <Problem state={state} />
        <SubmitButton pendingLabel="Checking…">Finish setup</SubmitButton>
      </form>
    </div>
  );
}

function RemoveApp({ app, from }: { app: AuthenticatorApp; from: PanelScreen }) {
  const [state, action] = useActionState(removeAuthenticator, idle);
  return (
    <li className="space-y-2">
      <form action={action} className="flex flex-wrap items-center justify-between gap-2">
        <input type="hidden" name="factorId" value={app.id} />
        <input type="hidden" name="from" value={from} />
        <span className={body}>{app.label}</span>
        <Button type="submit" variant="outline" size="sm" aria-label={`Remove ${app.label}`}>Remove</Button>
      </form>
      <Problem state={state} />
    </li>
  );
}

function Requirement({ required, confirmed }: { required: boolean; confirmed: boolean }) {
  const [state, action] = useActionState(setReviewerRequirement, idle);
  if (!confirmed) return <p className={body}>Confirm a code from your app to change this.</p>;
  // React 19 resets a form after its action, which would clear the box when the action fails.
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-3">
      <input type="hidden" name="required" value={required ? "off" : "on"} />
      {required ? null : (
        <label className={`${body} flex items-start gap-2`}>
          <input type="checkbox" name="acknowledge" value="yes" className="mt-1" />
          <span>
            I know that without my app I cannot review until the project owner runs the recovery step in the Supabase
            dashboard.
          </span>
        </label>
      )}
      <Problem state={state} />
      <Button type="submit" variant={required ? "outline" : "default"}>
        {required ? "Stop requiring the app" : "Require the app for reviews"}
      </Button>
    </form>
  );
}

export function AuthenticatorPanel({
  apps,
  security,
  signInWithApp,
  screen,
  next,
}: {
  /** The administrator's screen also has the review requirement; the member's does not. */
  screen: PanelScreen;
  /** Whether sign-in asks for the app instead of an emailed code. */
  signInWithApp: boolean;
  /** null when the list could not be read. */
  apps: AuthenticatorApp[] | null;
  security: { available: boolean; required: boolean; confirmed: boolean };
  next?: string;
}) {
  if (!apps) {
    return <FormAlert tone="error">Your authenticator apps could not be loaded. Please try again.</FormAlert>;
  }
  const { available, required, confirmed } = security;
  const hasApp = apps.length > 0;

  return (
    <div className="space-y-4">
      {hasApp && !confirmed ? (
        <section aria-labelledby="confirm-title" className={card}>
          <h2 id="confirm-title" className={heading}>Enter your code</h2>
          <p className={body}>Confirm it is you with the authenticator app on your phone.</p>
          <ConfirmCodeForm apps={apps} next={next} from={screen} />
        </section>
      ) : null}

      {hasApp && confirmed && !signInWithApp ? (
        <section aria-labelledby="signin-title" className={card}>
          <h2 id="signin-title" className={heading}>Use the app when you sign in</h2>
          <p className={body}>
            Sign-in still asks for an emailed code. Enter one code from your app to be asked for the app instead.
          </p>
          <ConfirmCodeForm apps={apps} from={screen} />
        </section>
      ) : null}

      <section aria-labelledby="apps-title" className={card}>
        <h2 id="apps-title" className={heading}>Authenticator app</h2>
        {hasApp && confirmed ? (
          <>
            <p className={body}>
              This sign-in is confirmed. {signInWithApp ? "When you sign in, you are asked for a code from the app. " : ""}
              A second app, on another device, is your spare if you lose the first.
            </p>
            <ul className="space-y-2">
              {apps.map((a) => (
                <RemoveApp key={a.id} app={a} from={screen} />
              ))}
            </ul>
            <AddApp another from={screen} />
          </>
        ) : hasApp ? (
          <p className={body}>An app is set up. Enter a code above to make changes.</p>
        ) : (
          <>
            <p className={body}>
              No app is set up yet. Setting one up signs you out on your other devices.
            </p>
            <AddApp another={false} from={screen} />
          </>
        )}
      </section>

      {screen === "admin" ? (
      <section aria-labelledby="require-title" className={card}>
        <h2 id="require-title" className={heading}>Require it for student verification</h2>
        {available ? (
          <>
            <p className={body}>
              <strong>{required ? "Required." : "Not required yet."}</strong>{" "}
              {required
                ? "The database refuses reviews, evidence files and verification settings without the app."
                : "Reviews still work without a code from the app."}
            </p>
            <Requirement required={required} confirmed={confirmed} />
          </>
        ) : (
          <p className={body}>
            The database change for this has not been applied yet, so nothing is required. You can set up your app now.
          </p>
        )}
      </section>
      ) : null}

      <section aria-labelledby="lost-title" className={card}>
        <h2 id="lost-title" className={heading}>If you lose your phone</h2>
        {screen === "admin" ? (
          <p className={body}>
            Medyra has no recovery codes. Use your spare app. Without one, the owner of the Supabase project has to
            switch the requirement off and remove the lost app in the dashboard. The steps are in
            docs/verification/REVIEWER_AUTHENTICATOR.md.
          </p>
        ) : (
          <p className={body}>
            Medyra has no recovery codes, so add a second app on another device as a spare. If you lose every app you can
            still sign in with <em>Email me a code instead</em>, but you cannot change your password or replace the app
            until the lost one is removed. For that, use the{" "}
            <Link href="/contact" className="font-medium text-maroon-700 underline underline-offset-2">contact page</Link>;
            you will be asked to prove who you are.
          </p>
        )}
      </section>
    </div>
  );
}
