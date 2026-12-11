# Audit matrix

Method codes: **S** static inspection · **T** automated test (Vitest; DB tests = migrations in PGlite) · **L** local execution (production build on localhost against the dev project) · **D** dev Supabase observation (read-only) · **P** production observation (none in this audit). Evidence IDs `V-xx` are in VERIFICATION.md, `F-xx` in FINDINGS.md, `B-xx` in BLOCKERS.md.

"VERIFIED PASS" holds only for the stated scope and method. Statuses are per row; no category is passed as a whole.

Coverage: 147 rows covering all 118 checklist IDs (108 in §8, 10 in §9) (bundled IDs split into a, b, c… subrows). VERIFIED PASS 115 · FIXED, NOT VERIFIED 0 · OPEN 5 · BLOCKED 12 · NOT APPLICABLE 15 · NOT REVIEWED 0. Coverage counts dispositions; it is not a measure of security, and VERIFIED PASS rows rest mostly on static review plus automated tests (method column), with local browser checks where marked L.

## A. UI, accessibility, navigation, frontend

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UI-01a | Responsive at 375 / 768 / 1280 px | Yes | welcome, login, feed, messages | L | V-10 | – | VERIFIED PASS | Chromium only; sampled pages, not all 58 |
| UI-01b | Long content and zoom | Yes | post card, profile | S, T | existing `break`-style tests in feed/profile component tests; V-10 | – | VERIFIED PASS | 200% zoom checked on welcome/login only |
| UI-02 | Safari/WebKit, Firefox | Yes | all | – | B-06 | – | BLOCKED | Only Chromium available |
| UI-03a | Keyboard order, visible focus, skip link | Yes | layout, header | L, S | V-11; `src/app/layout.tsx` skip link | – | VERIFIED PASS | Sampled pages |
| UI-03b | Labels / accessible names / landmarks | Yes | forms, nav | L, T | V-11; Testing Library queries by role/label across 110 test files | – | VERIFIED PASS | – |
| UI-03c | Language of page/parts (WCAG 3.1.1/3.1.2) | Yes | `/verification/*?lang=fr` | S, T, L | F-10, V-12 | F-10 | VERIFIED PASS | Root `<html lang>` stays `en` |
| UI-03d | Contrast 4.5:1 | Yes | tokens | S, T | `mobile/src/theme/theme.test.ts` computes pairs (app); web tokens reviewed in `globals.css` | – | VERIFIED PASS | Web contrast not machine-checked page by page |
| UI-03e | Reduced motion | Yes | spinners, transitions | S | `globals.css` `prefers-reduced-motion`, `motion-reduce:` classes | – | VERIFIED PASS | – |
| UI-03f | Screen-reader announcement | Yes | forms (aria-live) | S | – | – | BLOCKED | B-06: no screen reader available |
| UI-04 | Dialog/menu focus, Escape, return focus | Yes | Base UI menus/sheets | S, T | Base UI primitives; `mobile-nav` tests | – | VERIFIED PASS | Not exercised by keyboard in browser for every menu |
| UI-05 | Loading/empty/error/retry states | Yes | feed, lists | S, T | `loading.tsx`, `error.tsx` (+test), `FeedSection` retry link, empty-state component | – | VERIFIED PASS | Offline mode not tested |
| UI-06 | Accurate success/failure, optimistic rollback | Yes | likes, saves | T | `feed-components.test.tsx` rollback; actions report zero-row updates as errors | – | VERIFIED PASS | – |
| UI-07a | Deep links survive sign-in | Yes | `safeNextPath`, `signIn` | T, L | F-01, V-07 | F-01 | VERIFIED PASS | Query strings dropped by design |
| UI-07b | 404, Back/Forward, expired links | Yes | `not-found.tsx`, `/auth/callback` | S, L | `link_invalid` paths; V-07 | – | VERIFIED PASS | – |
| UI-08 | Forms keep input on error; double submit | Yes | composer, edit, auth | S, T | controlled fields (CLAUDE.md), `useActionState` pending disables | – | VERIFIED PASS | – |
| UI-09a | Accents / Unicode / long FR labels | Yes | content, names | T | registry/work-email FR tests; Unicode names in seed | – | VERIFIED PASS | – |
| UI-09b | Dates / time zones | Yes | `relative-time.tsx` | S | client-side relative time; no server `new Date()` in prerender | – | VERIFIED PASS | – |
| UI-09c | Currencies / numbers | No | – | S | no prices or payments exist | – | NOT APPLICABLE | – |
| UI-10 | Destructive actions confirmed | Yes | post delete, block, leave, admin delete | S, T | inline two-step confirm in `post-card`, `block-button`, `admin-forms`; community leave test | – | VERIFIED PASS | No undo for post deletion (confirmed instead) |
| UI-11 | Real backend, no stale/hydration issues | Yes | feed, messages | L, T | V-10 (live dev data); `FeedSection` re-key | – | VERIFIED PASS | Account switching sampled once |
| UI-12 | Metadata, sitemap, robots; robots not used as access control | Yes | `robots.ts`, `sitemap.ts`, headers | S, L | noindex header off-production; private pages gated by auth, not robots | – | VERIFIED PASS | – |

## B. Authentication and sessions

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AUTH-01 | Trusted auth, no own password storage | Yes | Supabase Auth | S | passwords only passed to `signInWithPassword`/`updateUser`; never stored or logged | – | VERIFIED PASS | – |
| AUTH-02a | Enumeration resistance | Yes | `signIn`, `signUp`, reset | S, T | one message for unknown/wrong; existing address gets same screen (with confirmation on) | – | VERIFIED PASS | Dev has confirmation off (documented) |
| AUTH-02b | Brute force / stuffing limits | Yes | Supabase Auth | – | B-03 | – | BLOCKED | Hosted rate limits not visible; Upstash not configured |
| AUTH-03 | Reset token, expiry, single use, sessions | Yes | `/auth/callback`, `updatePassword` | S, T | `verifyOtp` token_hash; reset signs out other sessions; trusted devices reset | – | VERIFIED PASS | Token lifetime is hosted config (B-03) |
| AUTH-04a | Email verification and address claim | Yes | signup, callback | S | `email_confirmed_at` required by `requireUser` | – | VERIFIED PASS | – |
| AUTH-04b | Address change / invitations / linking | No | – | S | no email-change UI, no invitations, no OAuth linking | – | NOT APPLICABLE | – |
| AUTH-05a | MFA challenge and limits | Yes | `two-factor.ts`, step-up routes | T | `two-factor`, `gates`, `native-step-up`, `member-step-up` tests | – | VERIFIED PASS | Email delivery path not run end to end (B-05) |
| AUTH-05b | MFA required for admins/reviewers | Yes | `requireAdmin`, `requireReviewer` | T | `gates.test.ts`, `reviewer-authenticator.test.ts` | – | VERIFIED PASS | – |
| AUTH-05c | Alternative-path bypass (native client) | Yes | DB step-up record | T | `member-step-up.test.ts` (switch off by default) | – | VERIFIED PASS | Switch is off; until on, a direct Supabase client skips the second step (documented) |
| AUTH-05d | Recovery / backup codes | Yes | – | S | none by design (email is recovery); documented in CLAUDE.md | – | VERIFIED PASS | Owner-assisted recovery for lost authenticator |
| AUTH-06a | OIDC state/nonce/PKCE/issuer/audience | Yes | `sso/oidc.ts` | T | `sso.test.ts` | – | VERIFIED PASS | Feature off; no live IdP |
| AUTH-06b | Social OAuth | No | – | S | none configured | – | NOT APPLICABLE | – |
| AUTH-07 | Token verification | Yes | proxy `getClaims`, jose for OIDC | S, T | Supabase SDK verifies JWT; jose with algorithm allowlist | – | VERIFIED PASS | – |
| AUTH-08 | Logout, revocation, suspension | Yes | `signOut`, `/suspended` | T | `security`, `safety` tests; sign out others/everywhere | – | VERIFIED PASS | Supabase does not list devices |
| AUTH-09a | Cookie flags (app cookies) | Yes | `medyra-2fa*`, trusted device | S, T | HttpOnly, SameSite=Lax, Secure in prod | – | VERIFIED PASS | – |
| AUTH-09b | Cookie flags (Supabase session) | Yes | `@supabase/ssr` | T, L | F-05, V-09 | F-05 | VERIFIED PASS | Not HttpOnly by library design |
| AUTH-09c | Tokens in URLs / logs / caches | Yes | callback, export | S | codes never returned; `no-store` on sensitive routes; `scrubEvent` | – | VERIFIED PASS | – |
| AUTH-10 | Reauthentication for sensitive actions | Yes | `requireRecentAuth`, export | S, T | 10-minute window; export, password, deletion | – | VERIFIED PASS | – |

## C. Authorization and isolation

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ACCESS-01 | Server-side authorization everywhere | Yes | actions, routes, admin pages | T | `api-protection.test.ts`, admin `requireAdmin` guard, every `actions.ts` gate test | – | VERIFIED PASS | – |
| ACCESS-02 | Object ownership (CRUD, nested) | Yes | RLS | T | feed/network/messaging/forums/communities PGlite suites (users A/B/C) | – | VERIFIED PASS | Live two-account check done earlier (Phase 4b), not repeated |
| ACCESS-03 | No self-escalation (admin, verification) | Yes | `staff_roles`, credentials | T, D | no client write grants; V-04 | – | VERIFIED PASS | – |
| ACCESS-04 | Field allowlists / projection | Yes | column grants, `toPublicProfile` | T | rls/profile tests, `schema-names.test.ts` | – | VERIFIED PASS | – |
| ACCESS-05 | Tenant/organization isolation | No | – | S | no tenant model; registry organizations hold no member data | – | NOT APPLICABLE | – |
| ACCESS-06a | RLS on every public table | Yes | DB | T, D | V-04 (live), `function-grants.test.ts` | – | VERIFIED PASS | – |
| ACCESS-06b | Function EXECUTE grants least privilege | Yes | DB | T, D | F-02, V-03, V-04, V-14 | F-02 | VERIFIED PASS | Applied and verified on dev only; no production project exists |
| ACCESS-07 | Search/notifications/realtime/exports respect permissions | Yes | search, notifications, Realtime, export | T, D | directory hides blocked; realtime publication only `messages` under RLS; export own data only | – | VERIFIED PASS | Realtime delivery not exercised live |
| ACCESS-08 | Same rules across methods/routes | Yes | export GET→405, step-up routes | T | `api-protection.test.ts` | – | VERIFIED PASS | – |
| ACCESS-09 | Cache never per-member | Yes | `lib/cache.ts` | S | public aggregates only; `no-store` on private routes | – | VERIFIED PASS | – |

## D. Injection and untrusted input

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| INJ-01a | SQL in functions (dynamic SQL) | Yes | DB functions | S | no `execute format` with member input found in member-callable functions | – | VERIFIED PASS | – |
| INJ-01b | PostgREST filter strings | Yes | `.or()` search | S, T | `cleanText`/`cleanTerms` strip filter syntax (FINDINGS "checked") | – | VERIFIED PASS | – |
| INJ-02 | NoSQL injection | No | – | S | no NoSQL store (Redis only for counters) | – | NOT APPLICABLE | – |
| INJ-03a | Stored/reflected XSS | Yes | posts, profiles, forums | S | React escaping; no raw HTML sinks; no Markdown renderer | – | VERIFIED PASS | – |
| INJ-03b | URL-scheme XSS in links | Yes | institution links | S | `https://` CHECK constraints | – | VERIFIED PASS | – |
| INJ-04 | OS command injection | No (runtime) | – | S | no `child_process` in `src/` | – | NOT APPLICABLE | Dev scripts only |
| INJ-05 | Template injection / eval | No | – | S | no eval/Function/templating engine | – | NOT APPLICABLE | – |
| INJ-06 | LDAP / XPath | No | – | S | not present | – | NOT APPLICABLE | – |
| INJ-07 | Header / email injection, URL building | Yes | redirects, email | S, T | `safeNextPath` rejects CR/LF; Resend SDK structured fields; recipients fixed server-side | – | VERIFIED PASS | – |
| INJ-08 | CSV formula injection | No | – | S | exports are JSON only | – | NOT APPLICABLE | – |
| INJ-09 | Log injection | Yes | `reportError` | S | operation name + DB error code only | – | VERIFIED PASS | – |
| INJ-10 | Boundary validation | Yes | zod schemas + SQL CHECKs | T | `schemas` tests per feature | – | VERIFIED PASS | – |

## E. Browser, server, protocol

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WEB-01 | CSRF | Yes | server actions, export route | S | Next action origin check; SameSite=Lax | – | VERIFIED PASS | Export route has no explicit Origin check (low impact) |
| WEB-02 | SSRF | Yes | OIDC discovery, SheerID | S | fixed SheerID host; OIDC issuer admin-approved and https; pasted links never fetched | – | VERIFIED PASS | Discovery-returned endpoints not IP-filtered (admin-approved issuers only) |
| WEB-03 | Path traversal | Yes | storage paths | S, T | `<user id>/<uuid>.<ext>` built server-side; storage policies on folder | – | VERIFIED PASS | – |
| WEB-04 | Deserialization / XXE | No | – | S | no XML or native deserialization | – | NOT APPLICABLE | – |
| WEB-05 | Reachable RCE in runtime/framework | Yes | Next 16.4.6, deps | S | npm audit 0 advisories after F-08 | F-08 | VERIFIED PASS | Advisory DB coverage only |
| WEB-06 | CORS | Yes | route handlers | S | no CORS headers set (same-origin only); step-up routes use bearer token | – | VERIFIED PASS | – |
| WEB-07a | Clickjacking / headers | Yes | `next.config.ts` | L | V-08 | F-04 | VERIFIED PASS | – |
| WEB-07b | CSP script restriction | Yes | `next.config.ts` | S | F-04 | F-04 | OPEN | Needs nonces + Report-Only period |
| WEB-07c | Open redirect | Yes | `safeNextPath` | T | redirect tests | – | VERIFIED PASS | – |
| WEB-08 | Cache poisoning / deception | Yes | private routes | S | dynamic private pages, `no-store` on export/health/step-up | – | VERIFIED PASS | Netlify CDN rules not observed |
| WEB-09 | Request smuggling | No (in scope) | Netlify | S | managed edge, no custom proxy | – | NOT APPLICABLE | Provider-managed |
| WEB-10 | Realtime auth | Yes | `messages` channel | S, D | publication = `messages` only; RLS filters events | – | VERIFIED PASS | Not exercised live |

## F. Data, storage, uploads, integrity

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DATA-01a | Bucket exposure | Yes | storage | D | V-04: evidence private; avatars/covers public by URL, listing members only | – | VERIFIED PASS | Avatar of a connections-only profile is reachable by its unguessable URL (design) |
| DATA-01b | Least-privilege credentials | Yes | app keys | S | publishable key only; writer key server-side | – | VERIFIED PASS | – |
| DATA-02 | Encryption in transit / at rest | Yes | Supabase, Netlify | S | https + HSTS; provider-managed at rest | – | BLOCKED | Provider settings not visible (B-05) |
| DATA-03 | Upload allowlist and byte checks | Yes | profile images, evidence | T | `sniffImage`, `evidence.ts` byte inspection tests; bucket MIME allowlists (live) | – | VERIFIED PASS | – |
| DATA-04 | Active content (SVG/HTML/PDF) | Yes | evidence PDFs | T | SVG not accepted; PDFs openable only after inspection | – | VERIFIED PASS | No antivirus wired (`EVIDENCE_AV_REQUIRED`) |
| DATA-05 | Size/count limits | Yes | buckets, actions | D, S | 2/5 MB buckets; server action body 6 MB | – | VERIFIED PASS | No per-member storage quota |
| DATA-06 | Download authorization / signed URLs | Yes | evidence | T | 60-second signed URLs, reviewer/owner policies | – | VERIFIED PASS | – |
| DATA-07 | Constraints, FKs, cascades | Yes | schema | T, D | DATABASE_AUDIT.md §4–5; PGlite suites | – | VERIFIED PASS | – |
| DATA-08 | Concurrency / duplicates | Yes | likes, saves, requests | T | unique keys, idempotent like, one-pending-per-pair indexes | – | VERIFIED PASS | No barrier-based race tests |
| DATA-09 | Migration safety and ordering | Yes | new migration | T | F-02 migration is grant-only, no locks/backfill; order after 20261209 | – | VERIFIED PASS | – |
| DATA-10 | Backups and restore test | Yes | Supabase | – | B-04 | – | BLOCKED | – |
| DATA-11 | Deletion and retention | Yes | `admin_execute_deletion`, retention | S | 30-day request + admin; purge not scheduled | – | OPEN | Known blocker: purge and due deletions unscheduled (PRODUCTION_READINESS 6.7) |

## G. Business logic, integrations, abuse

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LOGIC-01 | Server-authoritative role/verification | Yes | badges, roles | T | `verified_badges()` per request; no client writes | – | VERIFIED PASS | – |
| LOGIC-02 | Enforced state transitions | Yes | verification, mentorship, connections | T | `machine.ts` mirrors `private.can_transition` (tests) | – | VERIFIED PASS | – |
| LOGIC-03 | Replay / idempotency | Yes | codes, webhook | T | codes single-use; webhook is a hint re-fetched from provider | – | VERIFIED PASS | – |
| LOGIC-04 | Webhook authenticity | Yes | SheerID | T | HMAC over raw body, constant-time; details re-fetched | – | VERIFIED PASS | Feature off; no timestamp header (design relies on re-fetch) |
| LOGIC-05 | Third-party timeouts / validation | Yes | SheerID, OIDC, Anthropic | T | F-03; zod on AI output | F-03 | VERIFIED PASS | Resend SDK has no explicit timeout |
| LOGIC-06 | Email delivery and escaping | Yes | `lib/email` | T | bilingual templates escaped; one retry; recipients restricted | – | VERIFIED PASS | Real delivery not run (B-05) |
| LOGIC-07a | Spam / messaging abuse / reports / blocks | Yes | DB limits, reports | T | hourly triggers, message-request limit, report/block suites | – | VERIFIED PASS | – |
| LOGIC-07b | Bot sign-up | Yes | signup | S | no CAPTCHA, open sign-up | – | OPEN | Product decision (PRODUCTION_READINESS 6.11) |
| LOGIC-08 | Server-side abuse limits | Yes | DB triggers, Upstash | T | DB hard limits always on; Upstash fail-open, unconfigured | – | VERIFIED PASS | App-level limits inactive until Upstash is set |
| LOGIC-09a | Minimisation / redaction in logs | Yes | Sentry scrub, reportError | T | `scrubEvent` tests | – | VERIFIED PASS | – |
| LOGIC-09b | Personal data in the public repository | Yes | DATABASE_AUDIT.md | S | F-07 | F-07 | BLOCKED | History rewrite is an owner decision (B-02) |
| LOGIC-09c | Truthful privacy statements | Yes | DraftNotice, SafetyNotice | T | legal-pages tests; drafts labelled | – | VERIFIED PASS | No legal review (not claimed) |
| LOGIC-10 | Billing | No | – | S | no payments | – | NOT APPLICABLE | – |

## H. Performance, availability, failure

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REL-01 | Bundle, images, layout stability | Yes | build | L | build output (PPR), V-10 | – | VERIFIED PASS | No Lighthouse/Web Vitals run |
| REL-02 | Indexes / pagination | Yes | feed, directory | S | keyset pagination; GIN on fields | – | OPEN | `ilike '%term%'` needs pg_trgm before growth (known) |
| REL-03 | Connection/memory/event loop | Yes | server | S | per-request clients; no long-lived pools in app | – | VERIFIED PASS | – |
| REL-04 | Timeouts and bounded retries | Yes | external calls | T | F-03; AI 60 s, 1 retry; email 1 retry | F-03 | VERIFIED PASS | – |
| REL-05 | Error boundaries, fail-closed | Yes | `error.tsx`, gates | T | error tests; badge/step-up fail closed | – | VERIFIED PASS | – |
| REL-06 | Queues / jobs | Yes | pg_cron expiry job | D | one hourly job live | – | VERIFIED PASS | Missed-run alerting absent |
| REL-07 | DoS via costly routes | Yes | search, uploads, webhook | S | limits on search, sizes; webhook body read before HMAC | – | VERIFIED PASS | Platform request limits not observed; no load test (not authorized) |
| REL-08 | Cost exhaustion (AI, email) | Yes | document AI, Resend | S | AI test-only + allowlist; email 5/h per member | – | VERIFIED PASS | – |
| REL-09 | Graceful degradation | Yes | services | T | `services.ts`, fail-soft tests | – | VERIFIED PASS | – |
| REL-10 | Health checks, rollback | Yes | `/api/health` | S | – | – | BLOCKED | Monitoring/rollback not configured (B-05) |

## I. Hosting, dependencies, deployment, observability

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| OPS-01a | Secrets in files/history/bundles | Yes | repo | S | pattern search tracked + history: none | – | VERIFIED PASS | Pattern-based, not exhaustive |
| OPS-01b | Personal data in repo | Yes | DATABASE_AUDIT.md | S | F-07 | F-07 | BLOCKED | B-02 |
| OPS-02a | Web dependency advisories | Yes | `package-lock.json` | S | V-02 | F-08 | VERIFIED PASS | – |
| OPS-02b | Mobile dependency advisories | Yes | `mobile/package-lock.json` | S | F-08 | F-08 | OPEN | Upstream Expo/Jest fix needed |
| OPS-02c | Install scripts / provenance | Yes | lockfile | S | npm reports `unrs-resolver` postinstall (eslint resolver); lockfile pinned | – | VERIFIED PASS | – |
| OPS-03 | CI/CD and action pinning | Yes | `.github/workflows` | S | – | – | BLOCKED | Deploy credentials and settings not visible (B-05) |
| OPS-04 | Account protection | Yes | GitHub, Netlify, Supabase | – | B-05 | – | BLOCKED | – |
| OPS-05 | Debug endpoints, default creds | Yes | `/api/sentry-test`, simulators | S, L | 404 without token; simulators dev-only; V-08 | – | VERIFIED PASS | – |
| OPS-06 | Env separation | Yes | `.env.example`, `env.ts` | S | only `NEXT_PUBLIC_*` reach the client; seed refuses non-allowlisted projects | – | VERIFIED PASS | – |
| OPS-07 | TLS, DNS, domains | Yes | medyra.ca | – | B-05 | – | BLOCKED | – |
| OPS-08 | Build compatibility, migration order | Yes | build | L | V-01 | – | VERIFIED PASS | Netlify build not run |
| OPS-09 | Security logs | Yes | `audit_logs`, `two_factor_events` | T | append-only tests | – | VERIFIED PASS | – |
| OPS-10 | Alerting | Yes | Sentry | – | B-05 | – | BLOCKED | – |

## J. AI-generated implementation quality

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BUILD-01 | Fake success / placeholders labelled | Yes | placeholders | S | `/careers` etc. say not built; illustrative UI labelled | – | VERIFIED PASS | – |
| BUILD-02 | Invented APIs | Yes | deps | L | typecheck + build against installed versions | – | VERIFIED PASS | – |
| BUILD-03 | Consistent rule implementations | Yes | redirect allowlist vs proxy | S | F-01 was such a drift; fixed | F-01 | VERIFIED PASS | – |
| BUILD-04 | Disabled safeguards / swallowed errors | Yes | src | S | `MFA_ENFORCEMENT=off` only in tests; catches report errors | – | VERIFIED PASS | – |
| BUILD-05 | Tests that fail or mirror implementation | Yes | test suite | L | F-06; new tests are behavioural (grants, timeouts, redirects) | F-06 | VERIFIED PASS | Some guards are source scans (documented) |
| BUILD-06 | Scope of edits | Yes | this diff | S | V-13 diff review | – | VERIFIED PASS | – |
| BUILD-07 | Agent exposure to untrusted content | Yes | this session | S | no instructions taken from repo data or tool output | – | VERIFIED PASS | – |

## K. AI features

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AI-01 | Prompt injection from documents | Yes (test-only) | `ai-reader.ts` | S | output is a closed zod schema, no tools, reviewer reads it as a hint | – | VERIFIED PASS | A document can still bias the extracted fields |
| AI-02 | Retrieval isolation | No | – | S | no RAG; Pinecone unconfigured, tags only, re-checked against RLS | – | NOT APPLICABLE | – |
| AI-03 | Tool/action authority | No | – | S | model has no tools; never approves | – | NOT APPLICABLE | – |
| AI-04 | Unsafe rendering of output | Yes | review panel | S | rendered as text; enums validated | – | VERIFIED PASS | – |
| AI-05 | Data leakage to provider | Yes | document check | S | only allowlisted test usernames; off in production | – | VERIFIED PASS | – |
| AI-06 | Poisoned sources | No | – | S | no knowledge base | – | NOT APPLICABLE | – |
| AI-07 | Wrong answers / escalation | Yes | document check | S | never decides; reviewer decides | – | VERIFIED PASS | – |
| AI-08 | Budgets | Yes | document check | S | 60 s timeout, 1 retry, 20/h limit (Upstash) | – | VERIFIED PASS | App limit inactive without Upstash |
| AI-09 | Provider outage / malformed output | Yes | document check | T | 20 s race + safeParse | – | VERIFIED PASS | – |

## Medyra / Supabase (section 9)

| ID | Requirement | Applies | Component | Method | Evidence | Finding | Status | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MED-01 | Private messages, evidence, private fields | Yes | RLS, storage | T, D | messaging, verification, privacy suites; V-04 | – | VERIFIED PASS | – |
| MED-02 | No self-edit of role/outcome/badge | Yes | DB | T, D | no write grants; security definer only | – | VERIFIED PASS | – |
| MED-03 | Email-domain claims scoped | Yes | work email | T | proves mailbox control only; no badge | – | VERIFIED PASS | – |
| MED-04 | MFA, deadlines, labels, suspension, appeals | Yes | gates, machine | T | gates/safety/verification suites | – | VERIFIED PASS | Appeals rework lives on unmerged branch (not audited) |
| MED-05 | No stored XSS in UGC/moderation | Yes | UI | S | INJ-03 | – | VERIFIED PASS | – |
| MED-06 | RLS/grants anon/owner/other/admin | Yes | DB | T, D | V-03, V-04 | F-02 | VERIFIED PASS | Function grants: see ACCESS-06b |
| MED-07 | Key separation | Yes | app, mobile | S | no service_role anywhere; `env.ts` refuses secret-looking keys | – | VERIFIED PASS | – |
| MED-08 | Security definer review | Yes | DB | T, D | `search_path=""` on all; F-02 | F-02 | VERIFIED PASS | Bodies not re-read one by one (193 occurrences); relied on suites |
| MED-09 | Integrations' trust boundaries | Yes | Resend, SheerID, Upstash, Sentry, Pinecone | S | fail-soft; F-03 | F-03 | VERIFIED PASS | – |
| MED-10 | Support/anonymity claims honest | Yes | forums, SafetyNotice | T | anonymity tests and stated limits | – | VERIFIED PASS | – |
