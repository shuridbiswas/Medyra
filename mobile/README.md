# Medyra for iOS

An Expo (React Native) app against the same Supabase project as the web app.

**Read [`../docs/MOBILE_IOS.md`](../docs/MOBILE_IOS.md) first.** It records why Expo was chosen
and, more importantly, the one reason this app cannot be released yet: Medyra's second sign-in
step lives in cookies in the Next.js layer, so a native client that signs into Supabase
directly skips it entirely. Until that is fixed in the web app, this build is restricted to the
development project by `src/lib/env.ts`, and it says so on the sign-in screen.

## What works

Sign in, sign up, a session that survives a restart, the onboarding gate, the home feed with
category filters and pagination, liking a post, and sign out.

## What does not

Everything else: posting, comments, profiles, network, messaging, communities, forums,
mentorship, verification, notifications. The parity plan is §4 of the document above.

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

## A real build, for the App Store or TestFlight

**Cannot be produced on Windows** — Xcode, the simulator, signing and submission are macOS-only.
Either use a Mac, or build on Expo's hosted macOS machines:

```bash
npx eas-cli@latest build --platform ios
```

That additionally needs an Expo account, an Apple Developer Program membership (currently 99 USD a
year), and signing credentials. None of those are set up, and no `eas.json` exists yet.

## Layout

```
app/                 Routes (expo-router, file-based, like the web app's app/)
  _layout.tsx        Session provider, navigation, the configuration-refused screen
  index.tsx          Entry gate: feed, onboarding or sign-in
  sign-in.tsx        Sign in
  sign-up.tsx        Create an account
  onboarding.tsx     Sends members to the website to finish their profile
  feed.tsx           Home feed
src/
  lib/env.ts         Configuration and the production guard
  lib/supabase.ts    The only Supabase client; chunked keychain session storage
  lib/session.tsx    Who is signed in (the native counterpart of requireMember, and weaker)
  features/feed/     Feed reads, the like toggle, the post card
  components/        Shared pieces, including the safety notice carried over from the web
  theme.ts           Brand tokens, converted from the web app's oklch() values to hex
```

## Conventions

- TypeScript strict, no `any`, matching the web app.
- `src/lib/supabase.ts` is the only place a client is created, mirroring the web rule.
- Only the publishable key, ever. Row level security and the security-definer functions are the
  enforcement; the client is not trusted and must not be written as though it were.
- The safety notices and the absence of verification claims are product requirements. Do not
  drop them to save vertical space, and do not add a verification badge: the badge may only come
  from `verified_badges()`, through one component, and this app does not have it yet.
- `npm run typecheck` before finishing. There are no tests yet, which is a gap, not a style.
- The repository's root `tsconfig.json` excludes `mobile`, and it must stay excluded. Its `include`
  is `**/*.ts`/`**/*.tsx`, so without that the web app's typecheck tries to compile this app --
  which appears to work locally, because `mobile/node_modules` is sitting there, and then fails on
  a clean checkout where it is not. That is exactly how the Netlify build broke the first time.
  The root ESLint run does still cover `mobile/`, deliberately: it catches real React mistakes.
