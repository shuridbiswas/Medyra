# Mobile architecture

The iOS app in `mobile/`. Written for someone who knows the web app and needs to know what is
different here, what is shared, and what is deliberately not built.

Status: **Phase 1 foundation.** The screens below exist and typecheck, 110 unit and component
tests pass, and the app has been run in Expo Go on a physical iPhone. **No iOS build has been
produced and no Maestro flow has been run** -- see [MOBILE_TESTING.md](MOBILE_TESTING.md) for
exactly what was and was not verified.

## 1. What this is

A real React Native app: Expo SDK 58, React Native 0.88, React 19.3, Expo Router, TypeScript
strict. Not a WebView wrapper, not a PWA. It talks to the **same** Supabase project as the
website -- the same `auth.users`, the same `profiles`, the same posts, the same row level
security. A member who signs up on the web signs in here and sees their own profile.

## 2. Why `mobile/` and not `apps/mobile/`

The spec that drove this work asked for `apps/mobile/`. It is `mobile/` instead, for three
reasons:

1. The folder already existed with a working Expo Go setup, a git-ignored `mobile/.env.local`
   and a `.claude/launch.json` entry pointing at it. Moving it breaks all three on the
   developer's machine for no gain.
2. Git history for the app's first commits lives at that path.
3. There is nothing else to put under `apps/`. The Next.js app is at the repository root and is
   not moving; a one-entry `apps/` directory is organisation for its own sake.

Nothing about the decision is load-bearing. If a second mobile target or a shared package ever
arrives, both apps move at once and the paths in `netlify.toml`, `tsconfig.json`,
`eslint.config.mjs` and `.claude/launch.json` change together.

## 3. Repository layout

```
mobile/
  app/                        Routes only (Expo Router, file-based)
    _layout.tsx               Config check -> fonts -> session -> Stack
    index.tsx                 The gate: welcome / onboarding / tabs
    welcome.tsx
    (auth)/                   sign-in, sign-up, forgot-password, reset-password, confirm
    step-up.tsx               The emailed second sign-in step
    onboarding.tsx            The five-step wizard
    (tabs)/                   NativeTabs: index (feed), network, communities,
                              notifications, profile
    compose.tsx               Form sheet: write or edit a post
    post/[id].tsx             One post and its comments
    member/[username].tsx     Another member's profile
    profile/edit.tsx
    settings/index.tsx
  src/
    theme/                    tokens.ts, index.tsx (provider), fonts.ts
    components/ui/            The primitives every screen goes through
    components/               member-avatar, relative-time, safety-notice,
                              verification-chip
    features/<name>/          api.ts (reads and writes), schemas.ts, options.ts, components
    lib/                      env, supabase, session, image, validation, storage-url, legal
    test/setup.ts
  .maestro/                   End-to-end flows (written, not run)
  assets/
```

Feature folders mirror the web's `src/features/<name>/`, with one difference: there are no
server actions, so a feature's `api.ts` holds both the reads and the writes.

## 4. The hard boundary with the web app

**Nothing from `src/` (the Next.js app) is imported into `mobile/`.** Metro cannot resolve
outside `mobile/`, and even if it could, the web modules pull in `next/*`, `server-only`, the
DOM and shadcn components, none of which exist on a phone.

That means a handful of things are **copies**, not imports:

| Mobile file | Copied from | Why it has to be a copy |
|---|---|---|
| `src/lib/validation.ts` | `src/lib/validation.ts` | Pure zod helpers, but the module graph is separate |
| `src/lib/storage-url.ts` | `src/lib/storage-url.ts` | Same |
| `src/lib/legal.ts` | `src/lib/legal.ts` | `POLICY_VERSION` must agree across platforms |
| `src/lib/image.ts` | `src/features/onboarding/avatar.ts` | `sniffImage` byte checks; plus a hand-written base64 decoder, because Hermes has no `atob` |
| `src/features/onboarding/options.ts` | `src/features/onboarding/options.ts` | The option values are SQL CHECK constraints |
| `src/features/feed/api.ts` (categories, limits) | `src/features/feed/options.ts` | Same |
| `src/features/profile/api.ts` (`PUBLIC_COLUMNS`) | `src/features/profile/visibility.ts` | The same whitelist, expressed as a select list |
| `src/components/safety-notice.tsx` | `src/components/safety-notice.tsx` | The three statements, word for word |

A copy drifts silently, so two of them are tested against the web source directly:
`src/features/onboarding/onboarding.test.ts` reads `../../src/features/onboarding/options.ts` as
text and fails if a value the app offers has disappeared from it. Treat that test as the contract.
When you change one of the files in the table, change both and run `npm test` in `mobile/`.

## 5. How the app reaches the backend

Every read and write in the MVP is a **plain PostgREST call under row level security**. There is
no mobile API, no Edge Function and no new server endpoint, because the existing grants and
policies already cover everything the app does:

```
profiles                 select; update on the onboarding, bio, cover and privacy columns
onboarding_preferences   select; update (purposes, city)
consent_records          insert (user_id, kind, version)
posts                    select, delete; insert (author_id, category, body); update (category, body)
post_comments            select, delete; insert (post_id, author_id, body)      -- no UPDATE, by design
post_likes               select, insert, delete
saved_items              select, delete; insert (user_id, item_type, item_id)
notifications            select, delete; update (read_at)
connections              select, delete; insert (requester_id, addressee_id); update (status)
follows                  select, delete; insert (follower_id, followee_id)
blocks                   select, insert, delete
verified_badges()        rpc (security definer)
```

Three things genuinely need the server, and the app does not pretend otherwise:

1. **The second sign-in step.** The code is held, sent and checked server-side. The app calls
   `POST /api/auth/step-up/{start,verify}` on the website, authorised by the caller's own
   Supabase access token. See [MOBILE_AUTHENTICATION.md](MOBILE_AUTHENTICATION.md).
2. **The welcome email.** Resend's key is server-only. Onboarding on the device does not send
   one; the web app's own flow does.
3. **Password changes and linking an authenticator app.** Supabase refuses both without an
   `aal2` session once a factor exists, and the recent-authentication rules live on the server.
   Settings links to the website for these rather than reimplementing the checks.

Nothing was weakened to make a mobile screen work, and no policy was changed by this work. The
one migration-adjacent fact worth knowing: if the `record_member_stepup` requirement at
`/admin/security` is ever turned **on**, a mobile session must pass the native step-up route
before the feed read policies will answer. That is the intended behaviour, not a bug.

## 6. What the app does not do, and says so

| Area | Mobile | Why |
|---|---|---|
| Communities, forums | A signpost with a link to the website | Built on the web (Phase 6); the screen says plainly it is not here yet |
| Messaging, mentorship | Not present | Phase 7 on the web; nothing is implied here |
| Education, experience, skills | Read-only on a profile | Per-row lists with their own forms; a half-built editor is worse than none |
| Username changes | Shown, not editable | Not built on either platform |
| Verification | Status shown; no way to apply | The upload and review flow is web-only and evidence handling is not something to half-port |
| Reporting | Not present | Blocking is; reporting needs the web's reason list and snapshot behaviour |
| Push notifications | Not present | Nothing is registered, so nothing can leak in a preview |
| Account deletion, data export | Entry point links to the website | Request + 30 days + an administrator; one implementation of that is enough |

## 7. Conventions

- **The member id always comes from the session**, never from a prop, a route parameter or a
  form. Every write filters by it as well (`.eq("author_id", user.id)`), and row level security
  checks it again.
- **Every refusal is one sentence.** `writeError()` in `src/features/feed/api.ts` maps `42501`
  and `23503` to the same message on purpose: a block, a suspension, a deleted post and a
  missing step-up record must be indistinguishable, or the app confirms that someone blocked you.
- **Counts come from rows** (`post_likes(count)` embeds), never from a stored column.
- **Pagination is keyset**, cursor `"<created_at>|<id>"`, same as the web.
- **Forms are controlled.** React 19 resets an uncontrolled form after submit, which would
  discard a member's text on a failure.
- **Every screen goes through `src/components/ui`.** Dynamic Type, the type scale, hit slop and
  the 44pt minimum are handled in one place; a screen that reaches for a raw `<Text>` loses them.
- **No colour literals in screens.** `useTheme().color.*` only -- see
  [MOBILE_DESIGN_SYSTEM.md](MOBILE_DESIGN_SYSTEM.md).

## 8. Before finishing work in `mobile/`

```powershell
cd mobile; npm run typecheck; npm test
```

Then, from the repository root, confirm the web app is untouched: `npm run lint`,
`npm run typecheck`, `npm test`, `npm run build`.
