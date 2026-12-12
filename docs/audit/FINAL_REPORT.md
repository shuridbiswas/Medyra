# Final report: website audit (2026-12-11)

## Outcome

The audit found **no Critical or High defects**. It found 10 issues: 1 Medium (real people's email addresses published in the public repository), 8 Low and 1 informational. Every fixable one is repaired in branch `eng/website-audit` with negative and positive verification. With the owner's approval, the F-02 migration (and the two pending `20261209` migrations) were applied to `medyra-dev` and verified live. One item still needs the owner: the email addresses are still in git history. Nothing was pushed, merged or deployed, and no production project was touched.

**Release recommendation: READY FOR THE NEXT VALIDATION STAGE.** The local and dev-database checks support moving these changes forward: review and merge (the migrations are already on dev). Production readiness is not established. No production project exists yet. Hosted settings, backups, alerting, Safari and Firefox, and screen readers were not verified. The open items in PRODUCTION_READINESS.md §6 still stand: legal review, moderation staffing, scheduled retention, and a nonce-based CSP.

## 1. Scope and environments

The audited code is `bc99e00`, which is all of `dev` plus the iOS app commits. The wave-1 branches that have not been merged are excluded. Methods: static review of the repository and its history; Vitest with every migration run in PGlite, including a new suite that simulates Supabase's default privileges; a local production build on localhost against the dev Supabase project, with email delivery switched off; and read-only catalogue queries on `medyra-dev`. The iOS app got a static review and an `npm audit` only. Details are in AUDIT_SCOPE.md.

## 2. Confirmed issues by severity

| ID | Severity | Issue | Status | Fix / next action | Verification evidence |
| --- | --- | --- | --- | --- | --- |
| F-07 | Medium | Real people's email addresses in `DATABASE_AUDIT.md` in a **public** repository | Tree fixed; history BLOCKED | The generator now masks addresses and the report is redacted. The owner must choose between rewriting history and accepting and notifying (B-02) | FINDINGS F-07; seed.test `reportEmail` |
| F-02 | Low | 13 member, reviewer and admin functions executable by `anon` (10 of them live on dev) | VERIFIED PASS (dev) | Migration `20261211000001`, applied to dev 2026-12-11 | V-03 fails without it and passes with it; V-04 live before, V-14 live after |
| F-01 | Low | Deep links to messages, communities, forums, mentorship and verification were lost at sign-in | VERIFIED PASS | Allowlist extended; deep links go through `/mfa/verify?next=` | V-07 |
| F-03 | Low | No timeout on SheerID or university OIDC calls | VERIFIED PASS | 10 s `AbortSignal.timeout` | V-05 (negative check fails on the old code) |
| F-04 | Low | No Content-Security-Policy | Baseline VERIFIED PASS; script-src OPEN | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'`. Next step: nonce-based `script-src` in Report-Only mode | V-08 |
| F-05 | Low | Supabase session cookies set without `Secure` | VERIFIED PASS | `supabaseCookieOptions()` on the server, proxy and browser clients | V-09 |
| F-06 | Low | A required test failed on every fresh checkout | VERIFIED PASS | The test runs the deterministic generator | V-06 |
| F-08 | Low | Vulnerable dependencies: 1 critical (dev-only) and moderates in build tooling | Web VERIFIED PASS; mobile OPEN | `npm audit fix`, Sentry ^11.27.0. Mobile waits on an Expo SDK 58 patch | V-02 |
| F-10 | Low | French verification pages declared no language (WCAG 3.1.2) | VERIFIED PASS | `<main lang={lang}>` | V-12 |
| F-09 | Info | Hosted controls not verifiable here | BLOCKED | B-03 to B-06 | – |

## 3. What changed in behaviour

- After sign-in, a member following a link to `/messages/…`, `/communities/…`, `/forums/…`, `/mentorship/…`, `/verification/…`, `/careers` or `/feedback` now arrives there. Before, they landed on the home feed. Off-site destinations and look-alike paths still go to `/`.
- Responses carry a baseline CSP.
- In production, the session cookies are sent only over HTTPS.
- A hung SheerID or university identity provider fails after 10 seconds. The member sees "provider unavailable", and the webhook returns 502 so the provider retries.
- French verification pages are announced in French.
- `npm run db:audit` no longer writes real email addresses into a committed file.
- On dev, an anonymous caller is now refused by the database for the 13 functions. Signed-in members and reviewers can still use them.

## 4. Verification summary

Final tree: lint, typecheck, tests (111 files, 1821 tests passed) and build all pass. The baseline had 1 failing test file in a fresh checkout. VERIFICATION.md V-01 to V-13 has the commands, expected and actual results, and the negative checks. Limits: browser checks were Chromium only and covered a sample of pages. The second sign-in step was tested in its "not configured" state, not with a real emailed code. Realtime, email delivery and SheerID/SSO were not run live. The migration is verified in PGlite and its pre-fix state was observed live, but its effect was not observed live.

## 5. Challenge pass

| Counterexample | Method | Result |
| --- | --- | --- |
| Can the new sign-in hop be made to leave the site (`https://evil`, `//evil`, `/messages-evil`, `/../`)? | Unit tests and the local browser | All land on `/`. The code page re-validates `next` |
| Can the hop loop, or skip onboarding or suspension? | Source trace | No. `/mfa/verify` forwards once, then the destination's own gate runs (`requireMember` → onboarding/suspended) |
| Does revoking from PUBLIC break signed-in or keyed callers? | Full suite plus the grants guard | No. `authenticated` keeps EXECUTE, the 11 writer-key functions are unchanged, and the mobile app calls them with a member session |
| Does the plain PGlite harness hide hosted-only grants? | New suite with Supabase default privileges simulated | It did: it surfaced 3 more functions (`member_security_status`, `set_member_mfa_required`, `member_step_up_needed`), now included |
| Can anon still reach any table, or the `private` schema? | Grants guard plus the live catalogue | No |
| Is a timeout a fail-open? | Source trace of the callers | No. Member action: error message, no attempt recorded. Webhook: 502, provider retries, nothing recorded |
| Does `Secure` break sign-out, or "keep me signed in" off? | Browser plus unit tests | Sign-out removes the cookie. The session-only policy keeps `Secure` and drops the expiry |
| Does the CSP break any page? | Browser console on 6 pages | No errors |
| Does masking hide what the operator needs? | Unit test | Seed addresses stay readable. Real addresses show as `x***@y***.tld`, and the full list stays in the operator's own `db:backup` (git-ignored) |
| Is the evidence stale? | Order of runs | Build re-run after the last source change (F-10). Lint, typecheck and tests re-run on the final tree. Browser checks ran on that build |

No counterexample reopened a finding.

## 6. Remaining items

- **FIXED, NOT VERIFIED:** none. ACCESS-06b / F-02 was applied to dev and verified live (V-14). Correction recorded in FINDINGS F-02: `member_security_status()` never answered anonymous callers (admin check first).
- **OPEN:** WEB-07b (nonce CSP), DATA-11 (retention purge and due deletions not scheduled), LOGIC-07b (open sign-up, no CAPTCHA or invite gate; a product decision), REL-02 (trigram indexes before growth), OPS-02b (mobile advisories, upstream). All of these were known before the audit except OPS-02b.
- **BLOCKED:** B-02 email history (owner decision); B-03 hosted auth settings; B-04 backups and restore test; B-05 deployment, DNS, account protection, alerting; B-06 Safari, Firefox and screen readers. Each has its next action in BLOCKERS.md.
- **NOT REVIEWED:** none in the matrix. Code on unmerged branches was not audited.

## 7. Deployment, migration and rollback

- Migration order: `20261209000001` → `20261209000002` → `20261211000001`. The new one only revokes and grants. It takes no table locks and needs no backfill. Rollback: `grant execute on function … to anon` for the same 13 signatures (not recommended).
- App changes do not depend on the migration. They can ship before or after it.
- `package-lock.json` changed (dependency fixes). Netlify builds with `npm ci`, so the lockfile must be committed with the code.

## 8. Records

AUDIT_SCOPE.md · AUDIT_MATRIX.md (147 rows, all 118 IDs) · FINDINGS.md · VERIFICATION.md · BLOCKERS.md · RESUME.md.
