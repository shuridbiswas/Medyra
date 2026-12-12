# Findings

Severity uses exposure, prerequisites, data sensitivity, reachability and impact (framework §2.11). Nothing below was found to be Critical or High. "Fixed" means a change exists in branch `eng/website-audit`; it is **not deployed**, and the migration is **not applied** to any project.

| ID | Severity | Title | Status |
| --- | --- | --- | --- |
| F-01 | Low | Deep links into most signed-in areas were lost at sign-in | VERIFIED PASS (local) |
| F-02 | Low | 13 member/reviewer/admin database functions executable by `anon` | VERIFIED PASS (PGlite and live on dev, applied 2026-12-11 with the owner's approval) |
| F-03 | Low | No timeout on SheerID and university OIDC network calls | VERIFIED PASS (unit) |
| F-04 | Low | No Content-Security-Policy at all | VERIFIED PASS (baseline CSP, local) / script-src restriction OPEN |
| F-05 | Low | Supabase session cookies set without `Secure` | VERIFIED PASS (local) |
| F-06 | Low | A required test fails on every fresh checkout | VERIFIED PASS |
| F-07 | Medium | Real people's email addresses published in the public repository | FIXED in tree; history BLOCKED (owner decision) |
| F-08 | Low | Known-vulnerable dependencies (1 critical dev-only, moderates in build tooling) | VERIFIED PASS (web, 0 advisories); mobile OPEN (upstream) |
| F-09 | Info | Several hosted controls cannot be verified from this environment | BLOCKED (see BLOCKERS.md) |
| F-10 | Low | French verification pages did not declare their language | VERIFIED PASS (local) |

---

## F-01: Deep links into most signed-in areas were lost at sign-in (Low, UI-07)

**Evidence (source trace).** `src/proxy.ts` sends a signed-out visitor of any private path to `/login?next=<path>`. After the password, `signIn` redirects to `safeNextPath(next)`, whose allowlist (`src/lib/auth/redirect.ts`) contained only `/onboarding, /reset-password, /profile, /settings, /search, /network, /notifications, /saved, /post, /admin`. A link to `/messages/<id>`, `/communities/<slug>`, `/forums/<id>`, `/mentorship/...`, `/verification/...`, `/careers`, `/feedback` fell back to `/`. Separately, with the emailed code on (the default), every page's gate (`requireUser`) redirects to `/mfa/verify` **without** `next`, so even an allowed destination was dropped after the code step.

**Root cause.** The allowlist was not extended when Phases 6/7 and verification added routes; the sign-in flow relied on the page gate, which cannot know the path.

**Impact.** Usability only (a message or verification email link lands on the home feed). No security impact: the allowlist exists to stop open redirects, and still does.

**Change.** `ALLOWED_PREFIXES` gains the seven signed-in areas (`/mfa`, `/reauth`, `/suspended`, `/login`, `/welcome` stay excluded). New pure helper `afterSignInPath()` sends a deep link through `/mfa/verify?next=<path>`; that page already re-validates `next` and forwards immediately when no code is needed (not configured, already confirmed, trusted device). `signIn` uses it. Home (`/`) is unchanged.

**Regression checks.** `src/lib/auth/redirect.test.ts`: the new areas are kept; look-alikes (`/communitiesx`, `/messages-evil`, `//messages`), `/mfa/verify`, `/reauth`, `/suspended` are still rejected; the hop encodes and re-validates. Browser: VERIFICATION.md V-07.

**Limits.** The query string is still dropped on purpose (unchanged behaviour), so `/verification/student?lang=fr` arrives without `?lang=fr`.

## F-02: 13 member/reviewer/admin database functions executable by `anon` (Low, ACCESS-06, MED-06, MED-08)

**Evidence.** Catalogue query on the migrations (PGlite) and **live on the dev project** (read-only): `has_function_privilege('anon', …)` was true for `start_provider_request, start_provider_attempt, set_attempt_progress, record_provider_result, apply_provider_result_to_review, start_sso_attempt, cancel_sso_attempt, my_provisional_affiliations, set_document_authenticity, apply_document_analysis_to_review` (live and PGlite). With Supabase's default privileges simulated (`alter default privileges … grant execute on functions to anon`), three more appear: `member_security_status, set_member_mfa_required, member_step_up_needed` (migrations `20261209000001/2`, not yet applied on dev). Live `pg_default_acl` confirms the project grants EXECUTE on new public functions to `anon`.

**Root cause.** These functions were created after the blanket revokes; ten have no revoke at all (PUBLIC keeps EXECUTE) and three revoke only from PUBLIC, which leaves Supabase's direct `anon` grant.

**Impact.** Each body refuses or ignores a caller without a session (`auth.uid()` null, `private.is_member()`, `private.require_reviewer()`, `private.is_admin()`), so no write and no read was reachable. Defense in depth was missing.

**Erratum (2026-12-11, after applying).** An earlier version of this finding, and the header comment of the migration, said `member_security_status()` would tell an anonymous caller whether the step-up switch is on. That was wrong: its body checks `private.is_admin()` first, so anonymous callers (and ordinary members) were always refused. Live check: a signed-in non-admin member gets 42501. The migration's header comment was left unedited because the migration is applied (CLAUDE.md: never edit an applied migration); this record is the correction.

**Change.** Migration `supabase/migrations/20261211000001_revoke_anon_member_functions.sql`: revoke from `public, anon`, grant to `authenticated`. Writer-key functions (11, each takes `p_secret` first) stay anon-callable by design. New guard `supabase/tests/function-grants.test.ts` runs the migrations **with Supabase's default privileges simulated** and pins: the exact anon-callable list, that each takes the writer key first, no anon access to `private`, every security definer function has `search_path=""`, anon holds no table privilege, every public table has RLS.

**Verification.** Negative: with the migration removed the guard fails (4 tests: 13 extra functions, anon call succeeds). Positive: with it, all 8 pass, anon gets `permission denied`, an authenticated member still calls `my_provisional_affiliations()`. Full suite passes (signed-in flows unchanged). VERIFICATION.md V-03, V-04.

**Applied (2026-12-11, owner approved in chat).** `npm run db:migrate` applied `20261209000001`, `20261209000002` and `20261211000001` to `medyra-dev` and recorded them. Live after: `anon` can execute exactly the 11 writer-key functions; `authenticated` keeps all 13; `rpc/my_provisional_affiliations` as anon went from 200 to 401/42501; a signed-in member still reads posts (339) and calls `my_provisional_affiliations()`; step-up switch remains off. VERIFICATION.md V-14. Not applied to any production project (none exists).

## F-03: No timeout on SheerID and university OIDC network calls (Low, REL-04, LOGIC-05)

**Evidence.** `src/features/verification/providers/sheerid.ts` (`createSheerIdVerification`, `fetchSheerIdDetails`) and `src/features/verification/sso/oidc.ts` (`fetchDiscovery`, `exchangeCode`) called `fetch` with no signal. A hung provider would hold the member's request or the webhook invocation until the platform's function limit.

**Change.** `AbortSignal.timeout(10_000)` on all four calls (`PROVIDER_TIMEOUT_MS`, `OIDC_TIMEOUT_MS`). Failures already surface as errors handled by the callers (reported with `reportError`, member sees the generic failure).

**Verification.** New tests with a fetch that only settles on abort: both modules reject after the timeout. Negative check: against the original `sheerid.ts` the same test times out (fails). VERIFICATION.md V-05. Both integrations are off by default; this was verified by unit test only.

## F-04: No Content-Security-Policy (Low, WEB-07)

**Evidence.** `next.config.ts` sent no CSP (also PRODUCTION_READINESS.md blocker 9). `X-Frame-Options: DENY` already blocked framing.

**Change.** A compatible baseline CSP on every response: `frame-ancestors 'none'; base-uri 'self'; object-src 'none'`. It forbids framing, plugins and a foreign `<base>`, which the site never uses; it deliberately does **not** restrict scripts, styles, images or connections (needs per-request nonces for Next's inline scripts plus a Report-Only period). ARCHITECTURE.md updated.

**Verification.** Header present on pages and API routes; welcome, login, sign-in, feed and messages render with no CSP console errors (VERIFICATION.md V-08).

**Remaining (OPEN).** A nonce-based `script-src` is the step that actually mitigates XSS; recorded as a next step, not done.

## F-05: Supabase session cookies set without `Secure` (Low, AUTH-09)

**Evidence.** `@supabase/ssr` defaults are `{ path: "/", sameSite: "lax", httpOnly: false, maxAge: 400 days }` (`node_modules/@supabase/ssr/dist/main/utils/constants.js`) and the app passed no `cookieOptions`, so the access and refresh token cookies had no `Secure` attribute. HSTS (2 years, includeSubDomains) limits this to a first visit over http or a sibling subdomain.

**Change.** `supabaseCookieOptions()` (`secure` in production) passed by the server, proxy and browser clients. `HttpOnly` stays off: the browser client (realtime in messages) must read the session; this is the library's design and is recorded as a limit.

**Verification.** Unit test (`src/lib/supabase/session-cookie.test.ts`) and real `Set-Cookie` headers from the production build on localhost carry `Secure` (VERIFICATION.md V-09). Sign-in still works.

## F-06: A required test fails on every fresh checkout (Low, BUILD-05)

**Evidence.** `scripts/seed/montreal/schema-check.test.ts` threw "Run the generator first" when the git-ignored `scripts/.montreal-dataset/dataset.json` was absent. Baseline in a fresh worktree: `npm test` exit 1 (1 file failed, 1775 tests passed). It passes in the long-lived checkout only because the file exists there.

**Change.** The test runs the deterministic, local-only generator (under a second, writes nothing to Supabase) when the file is missing.

**Verification.** Dataset deleted → test regenerates it byte-identical to the main checkout's copy → 11 tests pass (VERIFICATION.md V-06).

## F-07: Real people's email addresses published in the public repository (Medium, LOGIC-09, OPS-01)

**Evidence.** `gh repo view` reports `shuridbiswas/Medyra` as **PUBLIC**. `DATABASE_AUDIT.md` (tracked, generated by `npm run db:audit`) listed the full email address of every non-seed account on the dev project: 7 real addresses (personal Gmail/Hotmail accounts, a university address and a work address). `scripts/seed/seed.test.ts` contained the owner's personal address. No other tracked file has a real address (search of all tracked `*.md, *.ts, *.tsx, *.sql, *.json` for addresses outside example/test domains).

**Root cause.** The audit generator printed `auth.users.email` verbatim into a committed report.

**Change.** `reportEmail()` in `scripts/seed/audit.ts` masks non-seed addresses to `s***@g***.com` (seed `@example.com` addresses unchanged); the current `DATABASE_AUDIT.md` rows were masked the same way; the test address was replaced with a fictional one. Test added in `scripts/seed/seed.test.ts`.

**Remaining (BLOCKED, owner decision).** The addresses remain in git history on GitHub (every earlier commit of `DATABASE_AUDIT.md`). Removing them needs a history rewrite and force-push of a public repository, or accepting the exposure and telling the people concerned. See BLOCKERS.md B-02. A fix in the tree does not remove what is already public.

## F-08: Known-vulnerable dependencies (Low, OPS-02)

**Evidence (baseline).** `npm audit`: 1 critical (`cross-spawn` <7.0.5-style Windows argument injection, via `eslint` and `shadcn` CLI: dev-only), 11 moderate (`minimatch`/`glob` ReDoS and ignore bypasses: via `typescript-eslint`, `shadcn`, and `@sentry/bundler-plugins`, which runs at build time for source-map upload). None is reachable from a request: they run only in developer tooling or the build.

**Change.** `npm audit fix` (in-range only, no `--force`) and `@sentry/nextjs` ^11.10.0 → ^11.27.0 (same major; its bundler plugin moves to the fixed `glob` 14). Result: `found 0 vulnerabilities` for all and for production dependencies.

**Verification.** lint, typecheck, test and build pass after the change (VERIFICATION.md V-01, V-02).

**Remaining (OPEN, upstream).** `mobile/` lockfile: 20 moderate advisories, all in Expo and Jest tooling (`glob`, `minimatch`, `uuid` under `@expo/fingerprint`, `jest`). npm's only suggested fix is a downgrade to Expo SDK 52, which is not acceptable. Next step: take the next Expo SDK 58 patch release and re-run `npm audit` in `mobile/`.

## F-09: Hosted controls that cannot be verified here (Info)

Supabase Auth rate limits, password policy, email-confirmation setting and leaked-password protection; backups / PITR and a restore test; Netlify and GitHub account protection; DNS/TLS; Sentry alerting. See BLOCKERS.md B-03 to B-06. Not defects; unverified.

## F-10: French verification pages did not declare their language (Low, UI-03, UI-09; WCAG 2.2 SC 3.1.1/3.1.2)

**Evidence.** The root layout fixes `<html lang="en">`. The five bilingual verification pages (`/verification/student`, `/status`, `/history`, `/organization`, `/work-email`) render entirely in French with `?lang=fr` but set no `lang` on their content, so screen readers announce French text with English pronunciation. (`lang` was only a React prop.)

**Change.** `<main id="main" lang={lang}>` on those five pages. Shared chrome outside `<main>` (sidebar, setup banner) stays English, which matches what it shows.

**Verification.** `src/app/verification/page-language.test.ts` finds every page here that calls `parseLang(` and requires the attribute (6 tests). Browser: `/verification/student?lang=fr` → `main[lang=fr]`, heading "Vérification étudiante" (VERIFICATION.md V-12).

---

## Checked and not a finding (selected)

- **PostgREST filter injection:** every `.or()` built from user text goes through `cleanText`/`cleanTerms`, which strip `% _ , ( ) \ * " ' . : ;`; forum search uses `textSearch` (parameterised); `hidden.join(",")` contains database UUIDs only.
- **XSS:** no `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` in `src/`. The only data-driven external `href` (institution `documents_url`/`registrar_url`) is CHECK-constrained to `https://` in SQL.
- **Open redirect:** `safeNextPath` rejects schemes, `//`, backslashes, control characters and anything outside the allowlist; tests cover 17 hostile values.
- **CSRF:** server actions are protected by Next's Origin/Host check; the one cookie-authenticated route handler that changes state (`POST /settings/privacy/export`) relies on `SameSite=Lax` cookies and returns a download the attacker cannot read.
- **Secrets:** no Supabase, Resend, Anthropic, Pinecone, AWS or private-key material in tracked files or history (pattern search; matches were identifiers such as `more_information_required`). No service_role usage.
- **RLS / grants (live dev):** all public tables RLS on, `anon` holds no table privilege, `anon` cannot use the `private` schema, every security definer function has `search_path=""`.
