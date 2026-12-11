# Blockers

Each item states what is unfinished, why it cannot be finished from this session, what was done, and the smallest next action. "Prepared" is not "applied"; an unexecuted check is not a pass.

## B-01: Apply migration `20261211000001_revoke_anon_member_functions.sql` (F-02): RESOLVED 2026-12-11

The owner approved applying to dev; applied with `20261209000001/2` and verified live (VERIFICATION.md V-14). The record below is kept as it was written before applying.


1. **Unfinished:** the revoke is not live on any project. Until applied, 13 functions stay executable by `anon` on dev (10 live today, 3 more once `20261209000001/2` are applied). Impact is defense in depth: each body refuses anonymous callers; one (`member_security_status`) answers with the step-up switch state.
2. **Missing prerequisite:** the owner's authorization. The task brief and `CLAUDE.md` forbid applying migrations to any project without asking first.
3. **Inspected / attempted:** read-only live catalogue query on dev (`has_function_privilege('anon', …)`, `pg_default_acl`); confirmed the same 10 functions live; dev has 29 of the repo's migrations (not `20261209000001/2`).
4. **Alternatives:** none safe; changing grants from the app is impossible by design (no privileged key in the app).
5. **Why outside authorization:** it is a schema change on a shared project.
6. **Completed:** migration written; guard test `supabase/tests/function-grants.test.ts` proves fail-without / pass-with in PGlite with Supabase default privileges simulated; full suite green.
7. **Mitigation meanwhile:** none needed beyond the function bodies' own checks; no feature needs to be disabled.
8. **Next action (owner):** apply `20261209000001`, `20261209000002`, then `20261211000001` to `medyra-dev` (`npm run db:migrate`), then run this read-only check and expect exactly the 11 writer-key functions:
   ```sql
   select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1;
   ```
   Re-run `npm run db:audit` so DATABASE_AUDIT.md reflects it.
9. **Status:** RESOLVED on dev (VERIFIED PASS). A future production project must run the same migrations.

## B-02: Real email addresses in the public repository's history (F-07)

1. **Unfinished:** the current tree no longer contains them, but every earlier commit of `DATABASE_AUDIT.md` (and `scripts/seed/seed.test.ts` for the owner's own address) on GitHub still does. The repository is public (`gh repo view` → `PUBLIC`).
2. **Missing prerequisite:** an owner decision: (a) rewrite history (`git filter-repo` on those two paths' old blobs) and force-push every branch, invalidating all clones, forks and open PRs; or (b) accept the exposure, tell the people whose addresses were listed, and optionally make the repository private.
3. **Inspected:** search of all tracked files for real addresses; `git log -- DATABASE_AUDIT.md` shows the file has been committed repeatedly.
4. **Alternatives considered:** a force-push from this session would rewrite shared history other sessions and branches depend on; not authorized and not reversible.
5. **Why outside authorization:** force-pushing or changing repository visibility is an outward-facing, hard-to-reverse action on the owner's account.
6. **Completed:** generator masks addresses from now on (`reportEmail`), current report masked, test address replaced, regression test added.
7. **Mitigation:** none possible from code; GitHub caches and forks may already hold copies.
8. **Next action (owner):** choose (a) or (b). If (a): `git filter-repo --replace-text <file with the 7 addresses → masked>` on a fresh mirror clone, force-push all refs, ask GitHub support to purge cached views if needed.
9. **Status:** BLOCKED (owner decision).

## B-03: Hosted Supabase Auth settings (AUTH-02, AUTH-03, AUTH-04, AUTH-08)

1. **Unfinished:** confirming sign-in rate limits, password minimum (the app assumes ≤10), leaked-password protection, email confirmation (ON required for production; OFF on dev by design), OTP/link expiry, refresh-token rotation and reuse interval.
2. **Missing prerequisite:** dashboard or Management API `config/auth` read access was not used: the brief allows the Management API for `db:audit`/`db:migrate` tooling; reading auth config returns project settings that may include SMTP credentials, so it was not called.
3. **Done:** app-side controls verified: one message for unknown email vs wrong password, signup does not reveal existing addresses when confirmation is on, reset signs out other sessions, reauthentication window 10 minutes, 2FA limits enforced in SQL.
4. **Next action (owner):** in Supabase → Authentication → Rate limits / Policies / Sessions, record the values in PRODUCTION_READINESS.md; turn on leaked-password protection; for production turn email confirmation on.
5. **Status:** BLOCKED (hosted configuration not visible).

## B-04: Backups and a tested restore (DATA-10)

1. **Unfinished:** schedule, retention, PITR and an isolated restore test.
2. **Missing prerequisite:** plan/billing visibility and a second project to restore into; a restore is a write to a project.
3. **Done:** `npm run db:backup` exists (JSON export, dev only, git-ignored) — that is a data dump, not a tested database restore.
4. **Next action (owner):** confirm the plan's backups/PITR; restore the latest backup into a throwaway project and run `npm run db:audit` against it.
5. **Status:** BLOCKED.

## B-05: Deployment, DNS/TLS, account protection, alerting (OPS-03, OPS-04, OPS-07, OPS-08, OPS-10, REL-10)

1. **Unfinished:** Netlify deploy settings, environment scoping, rollback; domain renewal and certificates for `medyra.ca`; 2FA and least privilege on GitHub, Netlify, Supabase, Resend, Cloudflare, registrar; Sentry alert delivery; uptime monitor on `/api/health`.
2. **Missing prerequisite:** access to those accounts; deployment is not authorized.
3. **Done:** `netlify.toml` (no secrets, context labels), `/api/health` (booleans only, `no-store`), `/api/sentry-test` (404 without token, constant-time compare) reviewed in source; GitHub Actions workflows read.
4. **Next action (owner):** follow DEPLOYMENT.md and OBSERVABILITY.md; confirm 2FA on every account; set `SENTRY_DSN` and one alert rule, then trigger `/api/sentry-test` with the token.
5. **Status:** BLOCKED.

## B-06: Cross-browser and assistive-technology testing (UI-02, part of UI-03)

1. **Unfinished:** Safari/WebKit and Firefox runs; screen-reader pass (VoiceOver/NVDA).
2. **Missing prerequisite:** only a Chromium-based browser pane is available in this session; no WebKit/Firefox engine and no screen reader.
3. **Done:** Chromium checks at mobile/tablet/desktop widths, keyboard focus order, landmarks and labels by accessibility tree (VERIFICATION.md).
4. **Next action:** run the TESTING.md walkthrough in Safari (macOS/iOS) and Firefox; one VoiceOver pass over sign-in, composer and messages.
5. **Status:** BLOCKED (tooling not available here).
