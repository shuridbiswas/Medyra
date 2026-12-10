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

## Running it

```bash
npm install
cp .env.example .env.local     # then fill in the dev project values
npx expo start                 # press i for iOS, or scan the QR code with Expo Go
```

Expo Go on a physical iPhone works from any machine, Windows included, and is enough to see
the screens and exercise the logic.

A shippable iOS build is a different matter and **cannot be produced on Windows** — Xcode, the
simulator, signing and submission are macOS-only. Either use a Mac, or build in the cloud:

```bash
npx eas build --platform ios
```

That additionally needs an Expo account, an Apple Developer Program membership, and signing
credentials. None of those are set up.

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
