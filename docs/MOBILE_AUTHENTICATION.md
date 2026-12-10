# Mobile authentication

How a member signs in to the iOS app, where the session lives, and which parts of the website's
auth rules the app does and does not carry.

**Auth stays Supabase Auth.** There is no second session system and no social provider. The app
holds a Supabase session and nothing else; it never sees a cookie from the website.

## 1. The session state machine

`mobile/src/lib/session.tsx` resolves to exactly one of five states, and every screen branches
on it:

| State | Meaning | Where the app goes |
|---|---|---|
| `loading` | The stored session has not been read yet | A spinner |
| `signed-out` | No session | `/welcome` |
| `step-up-required` | Signed in, second step not passed | `/step-up` |
| `onboarding-pending` | Second step done, `onboarding_completed` is false | `/onboarding` |
| `member` | Everything done; `profile` is loaded | `/(tabs)` |

The order matters: **`step-up-required` is checked before onboarding**, so a member cannot work
through the wizard on a session that has not passed the second step. `app/index.tsx` is the gate
and `app/_layout.tsx` only renders the stack; neither is the real control -- see §6.

## 2. Where the session is stored

`expo-secure-store`, which is the iOS Keychain. Not `AsyncStorage`, which is a plaintext file in
the app container and readable from a backup.

SecureStore refuses a value over about 2 KB and a Supabase session with a large JWT exceeds
that, so `mobile/src/lib/supabase.ts` chunks it: the value is split at 1800 characters into
`<key>.0`, `<key>.1`, … with the count under `<key>.count`, and reassembled on read. A partial
write reads back as no session rather than a corrupt one, which fails to "signed out" -- the safe
direction.

The client is created with `persistSession: true`, `autoRefreshToken: true` and
`detectSessionInUrl: false`. The last one is deliberate: there is no browser URL bar in a native
app, and the deep-link handler in `src/features/auth/api.ts` parses the link itself.

**No cookie from the website is ever copied into the app.** The website's `medyra-session-only`,
`medyra-2fa*` and trusted-device cookies are browser-only by design; a mobile client gets its
assurance from §3 instead.

## 3. The second sign-in step

The website keeps the challenge in HMAC-signed cookies. A native client has no cookie jar, and
handing it the keyed digest would turn a six-digit code into an offline guess -- so there is a
server-side path, added in migration `20261209000002`:

```
POST /api/auth/step-up/start    -> sends a code to the member's own email
POST /api/auth/step-up/verify   -> checks it, records the step for this Supabase session
```

Both are authorised **only by the caller's own Supabase access token**. The member id and the
session id come out of that token on the server; the request body cannot name a member or a
session. The challenge lives as a digest in `private.member_step_up_challenges` and is never
returned. The app sends the token from `src/lib/supabase.ts` and nothing else.

The website's limits are enforced in SQL against the same `two_factor_events` rows, so both
paths share one budget: **one code a minute, five an hour, five wrong guesses in fifteen
minutes.** The app surfaces whatever the endpoint says; it does not keep its own counter, which
could be reset by reinstalling.

`EXPO_PUBLIC_WEB_URL` says where those endpoints are. It must be `https`, or `http` on localhost
while developing.

### What the app does not have

- **An authenticator app option.** The website offers one at `/settings/authenticator`; the
  mobile step-up screen only does the emailed code. A member with a linked app will be asked for
  an email code here instead. That is a gap, not a bypass -- the step is still required -- and it
  is the first thing to add in the next phase.
- **"Don't ask again on this device for 30 days."** The web's trusted-device cookie
  (`medyra-2fa-d-<id>`) is honoured only by the website's `signIn`. The app asks every time.
- **Recovery codes.** There are none anywhere in Medyra; the email account is the recovery path.

### If the database requirement is switched on

`/admin/security` has a switch, **off by default**, that makes `private.is_member()` and the
three feed read policies require a recorded step-up for the asking session. With it on, a mobile
session that has not been through `/api/auth/step-up/verify` reads an empty feed rather than an
error -- that is row level security doing its job. The app's `step-up-required` state keeps a
member away from those screens in the first place.

## 4. The flows

### Sign up

`signUp` with email and password. Email confirmation is **off on the development project only**,
so the call may return a session (continue straight to onboarding) or may not (show "check your
email"); both are handled. The consent tick is required before the button does anything, and the
screen says the policies are drafts.

### Sign in

`signInWithPassword`. **Every failure gets the same sentence** -- wrong password, no such
account, unconfirmed email, suspended. Distinguishing them tells an attacker which addresses are
registered.

### Forgot and reset password

`resetPasswordForEmail` with a redirect built by `Linking.createURL("reset-password")`, so the
link opens the app. `consumeAuthLink` parses the token out of the fragment or the query and calls
`setSession`, then the member sets a new password with `updateUser`.

If Supabase refuses the change because the account has an authenticator app and the session is
not `aal2`, the app says so plainly and points at the website. It does not pretend the change
worked.

### Email confirmation

Same mechanism: `Linking.createURL("confirm")`, `consumeAuthLink`, then the gate decides where
to go.

### Sign out

`supabase.auth.signOut()`, which clears the Keychain entries, then `router.replace("/welcome")`.
Settings asks first. Nothing about the device is remembered.

## 5. Deep links

| Environment | Scheme | Status |
|---|---|---|
| Development / Expo Go | `medyra://` (and the Expo Go URL that `Linking.createURL` produces) | Working |
| Production | `https://medyra.ca/...` universal links | **Not configured** |

Universal links need an `apple-app-site-association` file served from `medyra.ca` and an
`associatedDomains` entry in `app.json`. Neither is in place, on purpose: publishing that file
changes how every link to the site behaves for everyone with the app installed, and it is not
something to switch on before there is a build to test it against. The bundle identifier
(`ca.medyra.app`) and team id go in the AASA file when that happens.

## 6. The app is not the gate

Hiding a button is not authorisation. What actually holds:

- **Row level security** on every table, unchanged by this work.
- **Column grants**, which mean a mobile client cannot write `author_id`, a timestamp, or any
  owner column even if the code tried.
- **Security definer functions** for everything the client is not trusted to do directly.
- **`private.is_member()`**, which excludes suspended members, so a suspension stops posting,
  liking and commenting at the database.

The app's navigation guards exist so a member is not shown a screen that will fail. If every one
of them were removed, nothing would become readable or writable that is not already.

## 7. Secrets

Only four variables reach the app, all `EXPO_PUBLIC_*` and therefore **public** -- a mobile
bundle is a file on a stranger's phone:

```
EXPO_PUBLIC_SUPABASE_URL
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
EXPO_PUBLIC_ALLOWED_PROJECT_REF
EXPO_PUBLIC_WEB_URL
```

`src/lib/env.ts` refuses to start if the key looks like a secret or service_role key, and
`EXPO_PUBLIC_ALLOWED_PROJECT_REF` is an allowlist of the one project the build may talk to, so a
development build cannot be pointed at production by changing a URL.

**Never in the app, its config, or an EAS environment a build profile uses:** the Supabase
secret/service_role key, `VERIFICATION_WRITER_KEY`, `TWO_FACTOR_SECRET`, the Resend key, the
database password, any administrative secret.

## 8. Not verified end to end

The second sign-in step has **not** been exercised against a live project from the device. It
needs `TWO_FACTOR_SECRET` and Resend configured on the web deployment the app points at, plus a
real inbox. SecureStore persistence across a force-quit has also not been confirmed on a device.
Both are in [MOBILE_TESTING.md](MOBILE_TESTING.md)'s list of what was not run.
