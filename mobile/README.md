# Medyra for iOS

An Expo (React Native) app against the same Supabase project, identities, tables and row level
security as the web app. Not a WebView wrapper.

Start with [`../docs/MOBILE_IOS.md`](../docs/MOBILE_IOS.md) (why Expo), then
[`../docs/MOBILE_ARCHITECTURE.md`](../docs/MOBILE_ARCHITECTURE.md) (the boundary with the web
app) and [`../docs/MOBILE_FEATURES.md`](../docs/MOBILE_FEATURES.md) (what each feature does and
deliberately does not do).

## What works

Sign in and sign up, the second sign-in step, a session that survives a restart, onboarding, the
home feed (categories, pagination, posting, editing, comments, likes, saving), profiles and the
owner's editor, the member directory with filters, connections and follows, saved posts,
communities (discovery, join or ask, posts, members), the notification inbox, student
verification end to end from the member's side, reporting, blocking, muting, and starting
account deletion.

## What is not here

Forums, messaging, mentorship, community moderation, creating a community, username changes,
appeals, and push notifications. Each is named on the screen where you would look for it, with a
link to the website. `../docs/MOBILE_ARCHITECTURE.md` §6 says why for each.

## Testing it on a real iPhone, from Windows

This is the whole setup, and it needs no Mac. Expo Go runs the app on a physical iPhone; the
JavaScript is served from this machine.

**1. Install Expo Go** on the iPhone, from the App Store.

**2. Fill in `mobile/.env.local`** (copy `.env.example`). Three values come from the *development*
Supabase project. The fourth is this machine's address on your network, because the phone cannot
reach `localhost`:

```
EXPO_PUBLIC_WEB_URL=http://192.168.1.20:3000
```

Find the address with `ipconfig` (the IPv4 address of your Wi-Fi adapter). Plain `http` is
accepted on a private network and on localhost; anywhere else it must be `https`.

**3. Start the web app** from the repository root, and leave it running — the second sign-in step
goes through it:

```bash
npm run dev
```

If the phone cannot reach it, start it as `npm run dev -- -H 0.0.0.0` and allow Node through the
Windows firewall for private networks.

**4. Start the app** from `mobile/`, and scan the QR code with the iPhone camera:

```bash
npx expo start
```

On a corporate or guest network that blocks devices from talking to each other, use
`npx expo start --tunnel` instead (`@expo/ngrok` is already a dev dependency). That exposes the
dev server through a public URL, so prefer the local network where it works.

### Exercising the second sign-in step

It only appears when the database requires it, and the web app must be able to send email:

- `TWO_FACTOR_SECRET`, `RESEND_API_KEY` and `EMAIL_FROM` set in the root `.env.local`, or the step
  is reported as not set up.
- `VERIFICATION_WRITER_KEY` set, or the server cannot record the step at all.
- The switch turned on at `/admin/security` ("Second step for every client"). It is off by
  default, and the database refuses to turn it on from a session that has not itself passed the
  step, so sign in to the website first and confirm a code there.

Then sign in on the phone: it should ask for a 6-digit code, and only reach the feed once the code
is accepted.

## The web target, for a quick look without a phone

```bash
npx expo start --web
```

React Native Web renders every screen, including the tab bar, in a browser on this machine. It is
useful for layout, copy and navigation, and it is the only way to see the app at all without an
iPhone in your hand.

**It is not iOS, and it does not count as a device test.** The keychain, the document and photo
pickers, haptics, the native tab bar's real behaviour, safe-area insets, Dynamic Type and
VoiceOver are either approximated or absent. A screen that looks right here can still be wrong on
a phone.

## Running the checks

```bash
npm test          # 212 tests, 13 suites
npm run typecheck # strict, plus noUncheckedIndexedAccess
npm run lint
npx expo-doctor
```

Nothing in the suite touches the network, and `src/test/setup.ts` sets **no** credential, so a
test that reaches for one fails loudly rather than quietly using a developer's key.

[`../docs/MOBILE_TESTING.md`](../docs/MOBILE_TESTING.md) §1 is the honest table of what has and
has not been run. Keep it true.

## A real build, for the App Store or TestFlight

**Cannot be produced on Windows** — Xcode, the simulator, signing and submission are macOS-only.
Either use a Mac, or build on Expo's hosted macOS machines. `eas.json` has the four profiles
(`development`, `simulator`, `preview`, `production`); what is still missing is an Expo account
with a linked project, an Apple Developer Program membership (currently 99 USD a year), and the
`EXPO_PUBLIC_*` variables as EAS environment variables.

[`../docs/IOS_BUILD_AND_TESTFLIGHT.md`](../docs/IOS_BUILD_AND_TESTFLIGHT.md) is the procedure. No
iOS build has ever been produced.

## Layout

```
app/                      Routes (expo-router, file-based, like the web app's app/)
  _layout.tsx             Session provider, navigation, the configuration-refused screen
  index.tsx               Entry gate: feed, onboarding or sign-in
  (auth)/                 sign-in, sign-up, forgot-password, reset-password, confirm
  step-up.tsx             The emailed second sign-in step
  onboarding.tsx          The five-step wizard
  (tabs)/                 index (feed), network, communities, notifications, profile
  compose.tsx             Form sheet: write or edit a post
  post/[id].tsx           One post and its comments
  member/[username].tsx   Another member's profile
  profile/edit.tsx
  settings/               index, privacy (reports, notices, export, account deletion)
  saved/index.tsx
  report.tsx              Form sheet: report a post, comment or profile
  verification/           index, start, request/[id], history
  communities/[slug]/     index, members
src/
  lib/env.ts              Configuration and the production guard
  lib/supabase.ts         The only Supabase client; chunked keychain session storage
  lib/session.tsx         Who is signed in (the native counterpart of requireMember, and weaker)
  theme/tokens.ts         Brand tokens, converted from the web app's oklch() values to hex
  components/ui/          The primitives every screen goes through
  features/<name>/        api.ts (reads and writes), options.ts, components
.maestro/                 Eleven end-to-end flows (written, never run)
```

## Conventions

- TypeScript strict, no `any`, matching the web app.
- `src/lib/supabase.ts` is the only place a client is created, mirroring the web rule.
- Only the publishable key, ever. Row level security and the security-definer functions are the
  enforcement; the client is not trusted and must not be written as though it were. No migration,
  policy, grant or function may be weakened to make a screen work.
- The safety notices and the absence of verification claims are product requirements. Do not drop
  them to save vertical space. The badge comes only from `verified_badges()`, through
  `components/verification-chip.tsx`, and never from a request's status.
- No colour literals in screens; everything goes through `src/components/ui`.
- `npm run typecheck` and `npm test` before finishing, then the web gates from the root.
- The repository's root `tsconfig.json` excludes `mobile`, and it must stay excluded. Its `include`
  is `**/*.ts`/`**/*.tsx`, so without that the web app's typecheck tries to compile this app --
  which appears to work locally, because `mobile/node_modules` is sitting there, and then fails on
  a clean checkout where it is not. That is exactly how the Netlify build broke the first time.
  The root ESLint run does still cover `mobile/`, deliberately: it catches real React mistakes.
