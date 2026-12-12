# Medyra on iOS

Status: **foundation only, not releasable.** Read §2 before planning a launch — there is a
security gap that must be closed in the *web* app first, and it is not optional.

Written 2026-12-09. The app lives in [`mobile/`](../mobile).

> **Superseded in part, 2026-12-10.** This page is the *decision record*: why Expo, why the
> native second sign-in step had to exist, and what a native client may touch. The app has since
> been built out, and the current reference is:
>
> - [MOBILE_ARCHITECTURE.md](MOBILE_ARCHITECTURE.md) — layout, the boundary with the web app, what is deliberately not built
> - [MOBILE_DESIGN_SYSTEM.md](MOBILE_DESIGN_SYSTEM.md) — tokens, the dark palette, the contrast test
> - [MOBILE_AUTHENTICATION.md](MOBILE_AUTHENTICATION.md) — the session machine, the Keychain, the step-up
> - [MOBILE_SUPABASE_INTEGRATION.md](MOBILE_SUPABASE_INTEGRATION.md) — every table the app touches
> - [MOBILE_TESTING.md](MOBILE_TESTING.md) — what passed and what was never run
> - [IOS_BUILD_AND_TESTFLIGHT.md](IOS_BUILD_AND_TESTFLIGHT.md) — EAS, signing, TestFlight
>
> Where §4, §5 or §6 below disagree with those, they are right and this is stale.

---

## 1. The decision

**Expo (React Native) with TypeScript**, in `mobile/`, as a second client against the same
Supabase project.

| Option | Verdict |
|---|---|
| **Expo / React Native** | **Chosen.** Authored and typechecked on Windows; iOS binaries built on Expo's cloud macOS runners (EAS) or on a Mac. Shares a language, a validation library (zod) and the same Supabase SDK family with the web app. |
| Native SwiftUI | Better platform fit and the nicer end product, but every step — compile, simulator, signing, submission — needs macOS, and it means a second implementation of all logic. Reconsider if the project gets a Mac and a dedicated iOS developer. |
| PWA (install the web app to the home screen) | Cheapest by far and nothing new to maintain, but no App Store presence, and iOS web push only works for an installed PWA. Worth keeping as the stopgap while the native app is incomplete. |

**This was written on Windows.** Xcode, the iOS Simulator, code signing and App Store
submission are macOS-only; Expo's own CLI says so when it scaffolds a project. Nothing in
`mobile/` has been compiled, run on a device or run in a simulator. It typechecks, and that is
the whole of what has been verified.

## 2. Release blocker: the second sign-in step did not exist for a native client

This is the important part of this document. **Remedy 1 below has since been built** (migration
`20261209000001`, and see the "What changed" note at the end of this section). The gap described
here is closed at the database, but this app still cannot *pass* the step, so it stays
development-only -- for a different reason than before.

Medyra's second sign-in step (the emailed code) is implemented **entirely in the Next.js
layer**: two HMAC-signed HttpOnly cookies, `medyra-2fa-c` and `medyra-2fa`, checked by
`requireUser()` in `src/lib/auth/session.ts`, which responds with `redirect("/mfa/verify")`.
`aal` and `aal2` appear nowhere in `src/lib/auth/`. The database is never told that the step
happened; `two_factor_events` is an append-only log of attempts, not a gate.

Consequence: **a native client that signs into Supabase directly holds a fully authorized
session with no second step.** Row level security and all 54 security-definer functions accept
it, because from the database's point of view nothing distinguishes it from a web session that
passed the challenge. Someone with only a password, who the web app would have challenged,
gets in through the app.

So shipping this app as it stands would quietly remove MFA from the product. Do not do that.

Three ways out, in the order they should be considered:

1. **Move the proof into the database.** The pattern already exists for reviewers:
   `record_reviewer_stepup` writes a server-recorded step-up, `private.reviewer_mfa_ok()`
   reads it, and a restrictive policy enforces it — all behind `VERIFICATION_WRITER_KEY` so a
   client cannot forge it. Generalising that to every member (`member_stepup` +
   `private.stepup_ok()`) makes the step enforceable for *any* client, web or native, and is
   the only option that fixes the gap rather than routing around it.
2. **Require Supabase's own MFA.** Members with an authenticator app linked already reach
   `aal2`, which *is* visible to the database through `auth.jwt()`. A policy could require it.
   But members who rely on emailed codes have no equivalent signal, so this only covers part
   of the population and would mean making the authenticator app mandatory.
3. **Put every write behind the web app's own API.** The native app would call route handlers
   in `src/app/api/` that run the existing gates. It preserves the gates exactly, but it means
   building and versioning a real API surface — today there are four route handlers, none of
   them for app traffic — and reads would still need a Supabase session.

### What changed

Remedy 1 was built in migration `20261209000001_member_step_up.sql`:

- `markVerified()` in `src/lib/auth/two-factor.ts` -- the one function every confirmation path
  goes through, the emailed code, the authenticator app and the trusted-device shortcut -- now
  also calls `record_member_stepup` with the server-only `VERIFICATION_WRITER_KEY`, which stores
  "this session passed the step" against the Supabase `session_id`.
- `private.is_member()`, which about 88 policies already route through, requires that record; so
  do the three feed read policies, which spell the onboarding check out instead of calling it.
- The requirement is a switch, **off by default**, at `/admin/security`. It can only be turned on
  from a session that already holds a record, so it cannot be switched on while the server is
  failing to record the step, and an administrator can always switch it off again. Recovery if
  anyone is ever locked out is one SQL statement, in the migration's header comment.

What that means for this app: with the switch on, a native client that signs in to Supabase
directly is **refused**, rather than silently treated as a fully authorized member.

### Passing the step from the app

Built in migration `20261209000002`, so the app no longer merely fails closed -- it can finish a
sign-in:

- The website keeps its challenge in a signed HttpOnly cookie holding a keyed digest of the code.
  That cannot be handed to a native client: six digits behind a digest the holder can test offline
  is a million guesses. So a challenge for a non-browser client is kept in the database instead
  (`private.member_step_up_challenges`), as a keyed digest the client never sees.
- Two route handlers, `POST /api/auth/step-up/start` and `/verify`, authorised only by the
  caller's own Supabase access token, which Supabase validates. The member id and session id come
  from that token and never from the request body, so nobody can start a step-up on someone
  else's session. The code goes to the member's own verified address and is never in a response.
- The limits are the website's own -- one code a minute, five an hour, five wrong guesses in
  fifteen minutes -- enforced in the database against the same `two_factor_events` rows, so the
  two paths share one budget per member and the native path cannot end up looser.
- `member_step_up_needed()` lets the app ask whether this session still owes the step, and it
  answers only about the session asking. On success the database holds the same record the website
  writes, so afterwards the two are indistinguishable.

The app is still development-only (`mobile/src/lib/env.ts` still pins it): none of this has run on
an iPhone, and `EXPO_PUBLIC_WEB_URL` must point at the web app for the step to work at all -- the
app refuses to start without it, rather than signing someone in and stranding them.

Note also that a member who was already signed in when the switch is turned on has no record, and
will have to sign in again. That is expected for a change of this kind, and the acknowledgement on
the switch says so.

## 3. What a native client may and may not touch

**Safe to call directly.** Reads under row level security, and the security-definer functions,
which do their own checks and write their own audit rows. The security model is genuinely in
the database for most of the product — that is why this app is feasible at all.

**Must stay server-side, never in the app bundle.** Anything needing `VERIFICATION_WRITER_KEY`
or another server-only secret: `work_email_start` / `work_email_confirm`,
`record_document_analysis`, `ingest_provider_result`, `record_reviewer_stepup`, and all email
sending. A mobile build is a file on a stranger's phone; treat every string in it as public.
Those flows have to be reached through the web app, in a web view or by deferring the feature.

**Weaker in the app than on the web.** `src/lib/rate-limit.ts` (Upstash, per member) sits in
the Next.js layer, so direct RPC calls skip it. The database's own hourly triggers still apply
— 20 posts and 60 comments an hour, 5 questions, 30 answers — so there is a hard limit, just a
coarser one. Acceptable for now; worth noting before opening the app to everyone.

**Not reachable at all.** Administrator and reviewer surfaces. They need `requireAdmin()`, a
confirmed second step and, when the switch is on, `aal2`. Keep them on the web, deliberately.

## 4. Parity plan

Ordered so that each step is useful on its own. Nothing here is a commitment to a date.

| Step | Scope | State |
|---|---|---|
| 1 | Sign in, sign up, the second step by email, session that survives a restart, onboarding gate, sign out | **in `mobile/`** |
| 2 | Home feed: read, categories, like, open a post | **in `mobile/` (read + like)** |
| 3 | Composer, edit, delete; comments | not started |
| 4 | Profiles: own and others', the verification chip | not started |
| 5 | Network: directory, connect, follow, requests | not started |
| 6 | Messaging, with Realtime | not started |
| 7 | Communities and forums, anonymity preserved exactly as the web does it | not started |
| 8 | Mentorship | not started |
| 9 | Push notifications — needs an Apple developer account and a server-side sender | not started |

Two product rules carry over unchanged and must not be softened on the way to a smaller
screen: the safety notices (no identifiable patient information; posts are not medical advice;
verification and automated moderation are not active) and the "Unverified" chip. A native UI
that drops them because they are long is a regression, not a simplification.

## 5. Building it

None of this can run on Windows.

```bash
cd mobile
npm install
npx expo start            # Expo Go on a physical iPhone; works from Windows, JS only
```

Expo Go is enough to see screens and test logic from any machine. It is **not** enough to
produce a shippable build, and native modules added later may not work in it.

For a real iOS build, either a Mac with Xcode, or EAS:

```bash
npx eas build --platform ios      # cloud macOS runner; needs an Expo account
```

An App Store release additionally needs an Apple Developer Program membership (paid, annual),
a bundle identifier, signing credentials and App Store Connect metadata. None of that exists
yet, and none of it can be set up from this machine.

## 6. What was verified, and what was not

Verified, on Windows:

- `npm run typecheck` in `mobile/` is clean, and the repository's own `npm run lint`,
  `npm run typecheck`, `npm test` (1726 tests) and `npm run build` still pass with `mobile/`
  present.
- The app boots. It was run through Expo's **web** target (`npx expo start --web`), which
  exercises the same JavaScript: expo-router loads, `/` redirects to `/sign-in`, sign-in
  navigates to sign-up, and the console is free of errors.
- The three refusals in `src/lib/env.ts` were each triggered with deliberately wrong values and
  each one stopped the app with the right message: missing configuration, a URL whose project
  ref is not the allowed one, and a key that looks like a secret.
- The maroon tokens render as intended.

Not verified, and not possible here:

- **Never built or run as an actual iOS app.** Xcode, the simulator and signing are macOS-only;
  this machine is Windows. The web target shares the JavaScript but not the native layer, so
  nothing below is covered by the checks above.
- `expo-secure-store` has never run. The chunked keychain adapter in `src/lib/supabase.ts` is
  the part most likely to be wrong, because the web target uses the AsyncStorage path instead.
  Test it on a device before trusting session persistence.
- The second-step flow has never been run end to end against a live project. Its database half is
  covered by `supabase/tests/native-step-up.test.ts` and its server half by
  `src/features/security/native-step-up.test.ts`, but no real email has been sent to a real
  device, and the screen itself has only been typechecked.
- Keyboard behaviour, safe-area insets, the iOS back gesture, and `AppState` token refresh.
- No tests. The web app has 1726; this has none.
- No app icon, splash screen or bundle identifier beyond the scaffold's defaults
  (`ca.medyra.app` is a placeholder and has never been registered).
- Section 2's blocker is unresolved, so the app is development-only by construction.
- No push notifications, no deep links, no offline behaviour, no accessibility pass.
- Plus Jakarta Sans and Inter are not loaded; the app renders in the system font.
- The design tokens were converted from the web app's `oklch()` values to hex (React Native
  cannot parse `oklch`). They should match, but nobody has compared them side by side.
