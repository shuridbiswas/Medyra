# Audit scope

Framework: `CLAUDE_CODE_MASTER_WEBSITE_AUDIT_PROMPT.md` (sections 1 to 13). Project rules: `CLAUDE.md`, which overrides the framework where they conflict (no service_role key, never weaken RLS, keep honest-limit statements true, never apply migrations or change production without the owner).

## Revision and working tree

| Item | Value |
| --- | --- |
| Audit date | 2026-12-11 |
| Base revision | `bc99e00` (`eng/mobile-ios-mvp`), which contains all of `origin/dev` (`34375aa`, registry + work email merged) plus 14 iOS app commits |
| Audit branch | `eng/website-audit`, in its own worktree `.claude/worktrees/website-audit` so the shared checkout (other sessions) is untouched |
| Not included | Unmerged wave-1 branches (`eng/w1-appeals`, `eng/w1-jobs`, `eng/w1-harden`, `eng/t-*`): their code is not in this tree and was not audited |
| Left alone | Untracked `medyra-overview/` in the main checkout (not part of the app) |
| Pushed / merged / deployed | Nothing pushed, merged or deployed. With the owner's approval (2026-12-11), `20261209000001`, `20261209000002` and `20261211000001` were applied to `medyra-dev` only. |

## Environments

| Environment | What was done | Evidence type |
| --- | --- | --- |
| Repository (static) | Source, migrations, config, docs, lockfiles, git history read | Static inspection |
| Local unit/integration | Vitest + Testing Library; database tests run every migration in PGlite (in-memory Postgres 17-compatible) with Supabase stand-ins | Mocked / local execution |
| Local production build | `next build` + `next start` on `http://localhost:3100` against the **dev** Supabase project, email and the code secret blanked by a git-ignored `.env.production.local` so nothing can be mailed | Local execution (browser + HTTP) |
| Dev Supabase project `medyra-dev` | **Read-only** catalogue queries through the Management API (`scripts/seed` helpers): grants, RLS, policies, storage, cron, default privileges | Staging observation (read-only) |
| Netlify deployment, production Supabase | Not accessed. No production project exists yet (PRODUCTION_READINESS.md blocker 4) | Not observed |
| iOS app `mobile/` | Static review and `npm audit` only; no build or device (consistent with `MOBILE_TESTING.md` §1) | Static inspection |

## Stack (from lockfiles)

Next.js 16.4.6 (App Router, Cache Components, `src/proxy.ts`), React 19.3.0, TypeScript strict, Tailwind v4, shadcn/Base UI, Supabase (`@supabase/ssr` 0.12.x, `supabase-js` 2.118+, Postgres 17.11 on the dev project), zod 4, jose 6.2.17, Resend 6, Upstash (optional, not configured), Sentry 11 (optional, no DSN), Pinecone (optional, not configured), Anthropic SDK (test-only document check). Hosting: Netlify with the OpenNext adapter. Mobile: Expo SDK 58 / React Native 0.88.

## Inventory

| Surface | Count / list |
| --- | --- |
| Pages | 58 (`find src/app -name page.tsx`), 6 under `/admin` |
| Route handlers | 8: `/auth/callback`, `/api/health`, `/api/sentry-test`, `/api/auth/step-up/{start,verify}`, `/api/verification/providers/sheerid/webhook`, `/api/verification/student/return`, `POST /settings/privacy/export` |
| Server action files | 24 (`src/features/**/{actions,*-actions}.ts`), 144 exported actions |
| Migrations | 32 (31 before this audit). At the start the dev project had 29 applied; after the owner's approval all 32 are applied (V-14) |
| Public tables | 76, all with RLS on (PGlite and live) |
| `security definer` occurrences in SQL | 193 |
| Storage buckets | `avatars`, `covers` (public read by URL, member-only listing, owner-folder writes, 2 MB / 5 MB, image MIME allowlist); `student-verification-evidence` (private, 5 MB, PDF/JPEG/PNG) |
| Realtime | `messages` only, filtered by RLS |
| Scheduled jobs | `pg_cron` `student-verification-expiry` (hourly). Retention purge and due deletions are **not** scheduled (known blocker) |
| Test files | 110 |

## Trust boundaries and sources of truth

- **Identity:** Supabase Auth (`auth.users`); sessions in `@supabase/ssr` cookies; the proxy refreshes, every page/action re-checks with `requireUser/requireMember/requireAdmin/requireReviewer`.
- **Second step:** HMAC-signed HttpOnly cookies (`medyra-2fa*`) tied to member + Supabase `session_id`; database record `record_member_stepup` (switch, off by default); authenticator app (`aal2`) when linked.
- **Roles:** administrator = row in `public.staff_roles` written only by the project owner in SQL; community roles in `community_members` changed only by security definer functions.
- **Verification / badge:** `verified_badges()` over `student_verified_credentials`, written only by `approve_verification` (security definer, reviewer).
- **Ownership:** `auth.uid()` in RLS; actions take the member id from the session only.
- **Server-held keys:** `VERIFICATION_WRITER_KEY` (checked as SHA-256 inside keyed functions), `TWO_FACTOR_SECRET`, `VERIFICATION_SECRET`, Resend, SheerID, Anthropic. No service_role key anywhere (verified by search).
- **Third parties:** Supabase (auth, DB, storage, realtime), Resend (email), Netlify (hosting), SheerID (off), university OIDC (off), Anthropic (test-only), Sentry/Upstash/Pinecone/ProductBridge (unconfigured).
- **Payments:** none exist.

## Roles used for testing

Anonymous visitor, member A / member B / member C (PGlite and seeded dev accounts), member who has not finished onboarding, administrator, suspended member (PGlite). Organizations: the registry has organizations but no tenant model; isolation by organization does not apply (see ACCESS-05).

## Assumptions

- The dev Supabase project is the only hosted environment I may observe, read-only.
- Seeded accounts in `scripts/.seed-output/accounts.json` (fictional, `seed+…@example.com`) are the test accounts for browser checks on localhost.
- Hosted settings that are not visible from source (Supabase auth rate limits, password policy, email confirmation, backups/PITR, Netlify access, DNS) are recorded as not verifiable rather than assumed.
