# How student verification works today

Written 2026-12-08 from the code and database migrations on branch `eng/ai-document-check` (the AI check on that branch is not committed yet). It was **not** re-checked against the live database, so anything an administrator changed there by hand is not reflected.

## Contents

1. [The short version](#1-the-short-version)
2. [Who does what](#2-who-does-what)
3. [What is on and what is off](#3-what-is-on-and-what-is-off)
4. [The pieces](#4-the-pieces)
5. [Request statuses](#5-request-statuses)
6. [The member's journey, step by step](#6-the-members-journey-step-by-step)
7. [The reviewer's journey, step by step](#7-the-reviewers-journey-step-by-step)
8. [Approval: every rule](#8-approval-every-rule)
9. [The badge](#9-the-badge)
10. [After approval: expiry, renewal, revocation](#10-after-approval-expiry-renewal-revocation)
11. [The AI document check](#11-the-ai-document-check)
12. [External providers (off)](#12-external-providers-off)
13. [University sign-in (not wired to any screen)](#13-university-sign-in-not-wired-to-any-screen)
14. [The database](#14-the-database)
15. [Files, retention and deletion](#15-files-retention-and-deletion)
16. [Emails and notifications](#16-emails-and-notifications)
17. [Security rules](#17-security-rules)
18. [Settings](#18-settings)
19. [Limits](#19-limits)
20. [Problems and gaps found](#20-problems-and-gaps-found)
21. [Where the code is](#21-where-the-code-is)

---

## 1. The short version

A member who is a student at a Quebec university or CEGEP asks to be verified. They choose their school, say how they will prove it, add evidence and submit. A Medyra administrator reviews the evidence, fills in a checklist and approves or rejects. Approval creates a **credential** with an expiry date. While that credential is valid, a blue **Verified** badge appears next to the member's name. When it expires or is revoked, the badge disappears at once.

Nothing is verified automatically. A school email, an upload, a pasted link, an AI reading or a provider answer can never create a badge by itself. Only one database function, `approve_verification`, creates a credential, and only an administrator assigned to the request can run it.

There are two things a member can be verified as:

| Claim | Meaning |
| --- | --- |
| `CURRENT_STUDENT` | Currently enrolled at the school |
| `CURRENT_PROGRAM_STUDENT` | Currently enrolled in one specific program at the school |

It says nothing about a licence to practise any profession, and the badge says so.

```
Member                         Database                          Reviewer
------                         --------                          --------
Choose school, program, method
        |------------------->  request: DRAFT
School email code (or skip)
        |------------------->  AWAITING_EVIDENCE
Add file or share link
Accept consent, submit
        |------------------->  SUBMITTED  ------------------->   Start review
                               UNDER_REVIEW  <---------------
                                                                 Inspect file, open it
                                                                 (optional AI reading)
                                                                 Fill checklist
                                                                 Approve / Reject / Ask for more
                               APPROVED + credential  <-------
Badge appears everywhere
                               EXPIRED or REVOKED later; badge disappears
```

## 2. Who does what

| Role | How the system knows | What they can do |
| --- | --- | --- |
| Member | Signed in, onboarding finished, not suspended | Start, add evidence, submit, withdraw their own requests |
| Reviewer | A row in `staff_roles` with role `admin`, plus a sign-in confirmed with an emailed code or a linked authenticator app (and, once switched on, the app is required) | Everything in section 7 |
| Anyone else | | Sees only the badge, and only if signed in |

A reviewer can never review or approve their own request.

## 3. What is on and what is off

| Part | State |
| --- | --- |
| Document or share-link review by a person | **Working.** This is the real verification route. |
| Registrar confirmation (UQAM and Laval only) | Available. It is manual: the reviewer contacts or checks the school outside Medyra. |
| School-email code | Built, but **never offered**: no school email domain has been confirmed in the database. |
| Program-specific verification | Built, but **no programs are loaded** by the migrations, so only general student status can be requested. A development seed can add clearly labelled test programs. |
| AI document check | **Test documents only**, development only. See section 11. |
| External providers (SheerID and others, plus a simulator) | **Off.** All six are disabled in the database. |
| University sign-in | **Not available.** Server code exists; no screen has a button for it and no university is connected. |
| Antivirus scanning of uploads | **Not built.** |
| Automatic approval | **Does not exist.** |

## 4. The pieces

- **Screens**: Next.js server pages. Forms post to server actions. The verification screens need no browser JavaScript logic of their own.
- **Server actions**: validate input, then call a database function as the signed-in person.
- **Database** (Supabase Postgres): holds the rules. Members and reviewers have **no direct write access** to requests, evidence, checklists or credentials. Changes happen only inside `security definer` functions that re-check who is calling.
- **Storage**: a private bucket, `student-verification-evidence`.
- **No service-role key** anywhere in the app. It uses only the publishable key.

Pages:

| Address | Purpose |
| --- | --- |
| `/verification` | Redirects to `/verification/student` |
| `/verification/student` | Start a request, or work on one (`?request=<id>`) |
| `/verification/student/status` | Current badge and open requests |
| `/verification/student/history` | All requests and credentials |
| `/admin/student-verifications` | Reviewer queue |
| `/api/verification/providers/sheerid/webhook` | For SheerID to call (off) |
| `/api/verification/student/return` | Where a university sign-in would return (unused) |

Members reach verification from **Settings**. The member screens are mostly available in English and French (`?lang=fr`); a few parts, such as the provider panel, are English only. The reviewer screen is English only.

## 5. Request statuses

| Status | Shown to the member as | Can move to |
| --- | --- | --- |
| `DRAFT` | Draft | `AWAITING_EMAIL_VERIFICATION`, `AWAITING_EVIDENCE`, `WITHDRAWN` |
| `AWAITING_EMAIL_VERIFICATION` | Waiting for school email code | `AWAITING_EVIDENCE`, `WITHDRAWN` |
| `AWAITING_EVIDENCE` | Add your official evidence | `SUBMITTED`, `WITHDRAWN` |
| `SUBMITTED` | Submitted, waiting for a reviewer | `UNDER_REVIEW`, `WITHDRAWN` |
| `UNDER_REVIEW` | Under review | `APPROVED`, `REJECTED`, `MORE_INFORMATION_REQUIRED`, `WITHDRAWN` |
| `MORE_INFORMATION_REQUIRED` | More information needed | `SUBMITTED`, `WITHDRAWN` |
| `APPROVED` | Approved | `EXPIRED`, `REVOKED` |
| `REJECTED` | Not approved | final |
| `WITHDRAWN` | Withdrawn | final |
| `EXPIRED` | Expired | final |
| `REVOKED` | Revoked | final |

The database function `private.can_transition` holds this list. A trigger on the requests table refuses any other change, even from the table owner, and also refuses changing a request's owner, school, claim, program or method. The file `machine.ts` repeats the list for the app, and a test compares every pair so the two cannot drift apart.

## 6. The member's journey, step by step

Every member action first runs `requireMember()` (signed in, email confirmed, two-step code if configured, onboarding done, not suspended), then a rate-limit check. The member's identity always comes from the session, never from the form.

### Step 1 to 3: country, school, program and method

- Country is fixed text: "Canada (Quebec)".
- The member picks a school from two groups: Universities, and CEGEPs and colleges. 23 are loaded (12 universities, 11 colleges).
- Program: "General student status (no program)", or a program that a person has reviewed against the school's catalogue.
- Method, one of:

| Method on screen | Code | Offered at |
| --- | --- | --- |
| Official enrolment evidence | `OFFICIAL_ATTESTATION_REVIEW` | Every school |
| Issuer-backed document share | `ISSUER_BACKED_DOCUMENT_SHARE` | Université de Montréal, McGill |
| Registrar confirmation | `REGISTRAR_CONFIRMATION` | UQAM, Université Laval |

**Button: Start verification** runs `startVerification`, which calls `start_student_verification(institution, program, claim, method)`. The claim is `CURRENT_PROGRAM_STUDENT` if a program was chosen, otherwise `CURRENT_STUDENT`.

The database checks: the caller is a member; the claim and method are valid; the school is active; a gated method is recorded for that school as `documented` or `requires_permission`; a program belongs to the school and has been reviewed; fewer than 5 requests created in the last 24 hours; no other open request for the same school, claim and program. It then creates the request as `DRAFT` and writes a `created` history event.

### Step 4: school email (optional)

Shown while the request is `DRAFT` or `AWAITING_EMAIL_VERIFICATION`. Because no domain is confirmed today, members see: "Medyra has not confirmed an email domain for this institution, so this step is skipped." and press **Skip this step** (`skip_email_step`), which moves the request to `AWAITING_EVIDENCE`.

If a domain were confirmed:

1. `sendInstitutionalCode` makes a random 6-digit code and stores only keyed hashes of the code and the address (`create_email_challenge`). The database checks the domain, allows 5 codes an hour with 60 seconds between them, cancels earlier codes and sets a 15-minute life.
2. The code is emailed to the school address.
3. `confirmInstitutionalCode` sends the hash of what was typed to `verify_email_challenge`, which answers `ok`, `wrong`, `expired`, `locked` (5 wrong tries), `invalid` or `in_use` (that address already confirmed another account at that school).
4. On `ok` the request records the date and domain and moves to `AWAITING_EVIDENCE`.

This proves control of an address only. It never verifies enrolment.

### Step 5 and 6: add evidence

The page shows the school's official instructions and links, then a list headed **Before you send anything** (English and French, `BEFORE_SENDING` in `content.ts`): what to send and never to send, who can open the file, that a person decides, what other members see, deletion, withdrawal, what the badge means, and that the wording is a draft. Uploading a file or adding a reference requires ticking "I have read “Before you send anything” and agree to send this." The server refuses to store anything without it. The tick itself is not saved; the saved consent record is the one at step 7.

What appears depends on the method:

| Method | Upload a file | Paste a share number or link |
| --- | --- | --- |
| Official enrolment evidence | Yes | Yes |
| Issuer-backed document share | No | Yes |
| Registrar confirmation | No | No (nothing is needed) |

**Uploading a file** (`uploadEvidence`):

1. The server reads the real bytes (`inspectEvidence`). It accepts only PDF, JPG or PNG identified by their first bytes, at most 5 MB, matching the declared type, and not truncated. PDFs containing scripts, launch actions, embedded files, XFA forms, auto-open actions, form submission or encryption are refused.
2. The file is stored at `<member id>/<request id>/<random id>.<ext>`, with caching turned off.
3. `add_verification_evidence` records the type, size, SHA-256 fingerprint and a deletion date (90 days ahead). It allows at most 5 items per request, only while the request is waiting for evidence, and only under the member's own folder.
4. If recording fails, the file is removed again.

**Pasting a reference** (`addReference`): 4 to 500 characters; if it looks like a link it must start with `https://`. It is stored as plain text. Medyra never opens it.

### Step 7: consent and submit

The member reads:

> Medyra collects the document or reference you add, the institution and program you choose, and the decision. It does this only to check that you are a current student. Only Medyra's verification reviewers can open your evidence, through short-lived links. Evidence is deleted after a retention period (currently 90 days, pending legal review) and is never used for anything else. Only the credential scope, institution, method and dates are shown to other members. You can withdraw at any time.

They tick "I have read this and agree to a review of my evidence." and press **Submit for review** (`submitVerification`). `submit_student_verification` requires the current consent version (`student-verification-2026-11-draft`) and at least one item of evidence (except for registrar confirmation). It moves the request to `SUBMITTED`, stores the consent version and time, and clears any old reviewer note. A "received" email is sent.

The consent text is a draft that no lawyer has approved. It does not mention the AI check, which is one reason that check is limited to test documents.

### Step 8: waiting, and what can happen

- **More information needed**: the member sees the reviewer's note, adds evidence and submits again.
- **Approved**: the page shows the expiry date and the scope.
- **Not approved**: the page shows the reason and any short note. A new request can be started.
- **Withdraw request** (any open status): `withdraw_student_verification` marks the files due immediately, the app deletes them from Storage, and `clear_withdrawn_evidence` clears each record only if its file is really gone. The member is told whether everything was deleted.

### The reminder on the home page

An unverified student (by member type or career stage) sees a reminder at the top of the home page that cannot be dismissed (`nudge.ts`, `components/verification-nudge.tsx`). Its wording follows the open request: not started, unfinished, waiting for review, or more information needed. It is not shown to verified members, to members who are not students (they have no way to verify), or when the check fails.

## 7. The reviewer's journey, step by step

Address: `/admin/student-verifications`. `requireAdmin()` gives a plain "not found" page to anyone without the admin role, and requires a sign-in confirmed with an emailed code (or a linked authenticator app) whatever `MFA_ENFORCEMENT` says. Every action then checks a rate limit. The review page uses `requireReviewer()`: when the authenticator app is required (migration `20261114000002`, off until an administrator turns it on, see [REVIEWER_AUTHENTICATOR.md](REVIEWER_AUTHENTICATOR.md)), the database itself refuses reviewer functions, evidence files and verification settings without it.

Tabs: Pending requests (`SUBMITTED`), Under review, More information required, Approved, Rejected, Expired / revoked, Audit history. Each list shows up to 100, oldest submission first.

The detail panel shows the member's name and username, request id, school, claim, method, status, whether a school email was confirmed, the term, the evidence, and the history.

### 7.1 Start review

`claim_student_verification` refuses your own request, moves it to `UNDER_REVIEW`, assigns it to you, creates an empty checklist and writes an audit entry. All later steps require the request to be assigned to you.

### 7.2 Inspect file

`inspectEvidenceFile` downloads the stored file and runs the same byte checks again, because a member could upload straight to Storage and skip the first check. The result is saved with `set_evidence_scan` as `static_ok` or `quarantined`. This is **not** an antivirus scan, and the page says so. Only the assigned reviewer can save it, a quarantine is permanent (the member sends a new file), and a failed download records nothing.

These rules, and the others marked **(20261114)** below, come from migration `20261114000001_verification_review_guards.sql`. It had not been applied to the development database when this was written.

### 7.3 Open (60 s link)

Only for a file marked `static_ok` or `av_clean`. A link that works for 60 seconds is created. If `EVIDENCE_AV_REQUIRED=true`, only `av_clean` files open, and since nothing sets that value yet, no file would open at all. The Storage rules allow only the assigned reviewer (or the file's owner) to read it. **(20261114)** The reviewer cannot read a quarantined file. An uninspected one is still readable by them, because the app reads it with their access in order to inspect it.

### 7.4 Mark validated / Reject item

`review_evidence` sets an item to `validated` or `rejected`. A file cannot be validated before it passes inspection.

**(20261114)** Each item also has a genuineness finding (`set_evidence_authenticity`): issuer confirmed, digital signature checked, registrar confirmed, cannot be verified, or looks tampered with. A positive finding needs an inspected file. Items read by the AI check use the finding in its panel, which is copied to the item.

### 7.5 Verification checklist

Saved with `record_verification_checks`:

| Field | Meaning |
| --- | --- |
| I validated the issuer and the document's authenticity | Appearance, logos, signatures or QR codes alone do not count |
| Issuer | Free text |
| Identity linkage | `unchecked`, `matched`, `mismatch`, `ambiguous` |
| Identity reference from the document | For example a student number. Turned into a keyed hash on the server; the number itself is never stored. Leave blank to keep the saved one. |
| Current enrolment confirmed for the present term | Tick box |
| The exact program is confirmed by official evidence | Tick box |
| Term start, term end | Leave the end blank if not confirmed |
| Registrar / issuer validation result | `not_requested`, `pending`, `confirmed`, `not_confirmed`, `ambiguous` |
| Reviewer notes | Private, up to 2000 characters |

### 7.6 The three decisions

- **Approve supported claim**: choose "Current student" or, if it was requested, "Current program student", and optionally an earlier expiry date. See section 8.
- **Request more information**: a note of up to 500 characters that the member sees.
- **Reject**: a reason (`not_current`, `program_not_confirmed`, `identity_mismatch`, `unverifiable_document`, `duplicate_identity`, `wrong_institution`, `other`) and an optional note.

Each decision notifies the member in the app and tries to email them.

### 7.7 After a decision

For each credential issued from the request: **Revoke** (`revoked_error`, `revoked_fraud`, `revoked_member_request`, `identity_mismatch`, `other`) or **Move expiry earlier**.

### 7.8 Audit history tab

Shows the last 100 audit entries and two maintenance buttons: **Run expiry check now** and **Delete files that are due**.

## 8. Approval: every rule

`approve_verification(request, claim, expiry)` does everything in one transaction. If any rule fails, nothing changes.

1. The caller is an administrator.
2. The request is `UNDER_REVIEW`, assigned to the caller, and locked while it is decided.
3. The caller is not the request's owner.
4. A program claim is allowed only if the member asked for a program.
5. The method is not school email or federated login.
6. The checklist has: issuer verified, identity `matched`, current enrolment confirmed, and an identity reference.
7. Either at least one evidence item is `validated` and, if it is a file, still passes inspection **(20261114)**, **or** the registrar result is `confirmed`.
8. For a program claim, "program confirmed" is ticked, and **(20261114)** either a validated item has a positive genuineness finding or the registrar result is `confirmed`.
9. The confirmed term has not already ended.

**Expiry date:**

| Situation | Expiry |
| --- | --- |
| Term end confirmed | The day after the term ends, but no more than 365 days from now |
| No term end | 90 days from now |
| Reviewer gave a date | The earlier of that date and the rule above |

**One real person, one account:** the database takes a lock on the school plus identity hash, and refuses if the same hash holds an active credential on a different account.

It then ends any earlier credential of the same scope, creates the new credential, moves the request to `APPROVED`, adds an in-app notification and writes an audit entry.

The identity hash is `HMAC-SHA256` over the school id and the identifier (spaces removed, lower case), keyed with `VERIFICATION_SECRET` (or `TWO_FACTOR_SECRET`). Duplicate detection only works if reviewers type the same kind of identifier each time, and changing the secret breaks matching with older credentials.

## 9. The badge

- `verified_badges(user ids)` returns only credentials that are not revoked, not ended and not past `expires_at`, judged at the moment of the call.
- `getBadges()` calls it on every page request, for up to 200 people, with no caching. If anything fails, the answer is "Not Verified".
- One component draws it, `verification-chip.tsx`: a grey **Not Verified** pill, or a blue **Verified** pill that opens the credential ("Student", "Nursing Student" and so on), school, method, date last verified, and "Credential scope: student status, not professional licensure".
- Shown on profiles, posts, comments, member cards, mentors, community members, named forum authors, Settings and the status page. Anonymous forum content never has one.

## 10. After approval: expiry, renewal, revocation

- **Expiry** takes effect on the badge by itself, because the date is checked on every read.
- **The tidy-up job** (`private.expire_credentials_job`) marks elapsed credentials, moves their requests to `EXPIRED`, and sends one in-app reminder 14 days before expiry. The migration schedules it hourly with `pg_cron` where that extension exists. Whether it is scheduled on the live database was not checked. A reviewer can run it by hand.
- **Renewal** is a new request. Approving it ends the old credential of the same scope.
- **Revocation** (`revoke_student_credential`) removes the badge immediately, moves the request to `REVOKED`, notifies the member and is audited.
- **Move expiry earlier** (`set_credential_expiry`) **(20261114)** accepts only a future date before the current expiry. A later date needs a new request with current proof.

## 11. The AI document check

An optional reading aid for the reviewer. It does not approve, reject or judge whether a document is genuine.

### When it is available

All of these must be true, or the panel explains why not:

- `NEXT_PUBLIC_APP_ENV` is not `production`
- `DOCUMENT_AI_API_KEY` is set
- `VERIFICATION_WRITER_KEY` is set (32 characters or more) and its SHA-256 is in `verification_writer_keys`
- The member's username is listed in `DOCUMENT_AI_TEST_USERNAMES`
- The request is under your review and not your own
- The file passed inspection

### What happens on "Run AI check"

1. Permissions are checked, then the test list. A member who is not listed is refused **before** the file is downloaded.
2. The file is downloaded and its bytes are inspected again.
3. It is sent to the model `claude-opus-5-5` at `https://api.anthropic.com` with today's date. The member's name is not sent separately, though the document contains one. One retry, 60-second timeout, SDK logging off.
4. The model must answer in a fixed structure: document type, language, issuer name, student name, enrolment status, term start and end, program name, whether only general health words appear, and concerns from a fixed list. There is no field for a decision.
5. Impossible or reversed dates are discarded and flagged.
6. Medyra compares on its own server: the name against the member's name, the issuer against the school's names, and the program against the school's reviewed programs (exact match only).
7. `record_document_analysis` stores the result in `document_program_analysis`. **No name and no document text are stored.** Running it again resets the reviewer's finding.

Concerns: name unclear, dates unclear, program unclear, poor image, partial document, possible editing, inconsistent layout, not a school document, marked as sample or test, contains instructions to the reader.

### The suggestion

| Suggestion | When |
| --- | --- |
| Doesn't qualify | Admission letter or diploma; enrolment past or future; term ended |
| Needs a closer look | Not an enrolment proof; status unknown; no end date; school, name or program not matched; any concern |
| Looks fine | None of the above. This says nothing about whether it is genuine. |

### From suggestion to checklist

1. The reviewer records **their own** finding (`set_document_authenticity`): issuer confirmed, digital signature checked, registrar confirmed, cannot be verified, or looks tampered with.
2. **Copy into checklist** (`apply_document_analysis_to_review`) works only if: the finding is one of the first three; it is a current-enrolment document; the term has an end date that has not passed and starts no more than 31 days ahead; the name and school match; the requested program matches exactly; the file passed inspection; and an identity reference is already saved.
3. Copying fills the checklist and marks the item validated. The reviewer still has to press approve.

### Error messages

| Message begins | Meaning |
| --- | --- |
| "The AI key was not accepted" | Wrong or revoked key |
| "The AI service is busy" | Rate limited |
| "Could not connect to the AI service" | Network or certificate problem |
| "The AI service returned an error (number)" | The service answered with an error |
| "The AI declined to read this document" | Refusal |
| "The result could not be saved" | Writer key does not match the database |

### Tested so far

Automated tests use a simulated model. On 2026-12-08 the reading step was run once against the real service with a fake, clearly marked test document, and it read every field correctly and flagged it as a test. **A successful run from the button in the app, including saving the result, has not been confirmed.**

On this development computer, security software (CrowdStrike) inspects the connection. The local server is started with `--use-system-ca` (in `.claude/launch.json`, which is not in Git) so it can connect. Whoever runs that inspection may be able to read what is sent. Use fake documents only.

## 12. External providers (off)

Lets a company such as SheerID confirm student status. No contract or account exists.

**To appear at all** a provider must be `enabled` in `verification_provider_configs` with contract state `sandbox` or `live`, for the matching environment. SheerID also needs `VERIFICATION_LIVE_PROVIDERS_ENABLED=true`, `SHEERID_ENABLED=true` and its credentials. All are disabled today. Only SheerID and a development simulator have code; InAcademia, MyCreds, CANARIE and ID.me are table rows only.

**Flow:**

1. The member chooses the provider. `start_provider_request` creates a request with method `PROVIDER_VERIFICATION` (general claim only) already in `AWAITING_EVIDENCE`. `start_provider_attempt` records an attempt (5 a day, expires in 2 days).
2. For SheerID, the server creates a session and sends the browser to SheerID's page.
3. A result is recorded in one of two ways: SheerID calls the webhook, or an administrator presses **Check provider result**.
   - Webhook: verifies an HMAC signature, looks up the attempt, fetches the real result from SheerID rather than trusting the message, applies the policy and records it through `ingest_provider_result`, which requires the writer key.
4. The policy (`decideProof`) answers `proof_received`, `requires_review`, `provider_pending`, `rejected` or `provider_error`. Test results are refused in production. Anything uncertain goes to review.
5. Results only move an attempt forward, and a repeated message changes nothing. A usable result adds an unvalidated `provider_result` evidence item.
6. The member still has to accept consent and submit.
7. The reviewer may copy a **strong** result into the checklist (`apply_provider_result_to_review`): strong account link, issuer validated, subject hash present, not expired.
8. Approval is the normal `approve_verification`.

SheerID's answer is always treated as a partial account link, so it always needs manual checks. A trigger keeps attempt states in step with the request's outcome.

## 13. University sign-in (not wired to any screen)

Server actions (`startUniversitySso`, `cancelUniversitySso`) and the return route exist and are tested with a local fake identity provider. No page calls them, all eight university rows in `institution_sso_connections` are only "researched", and no university has agreed to anything.

If it were connected: a random one-time `state` is stored hashed (10 minutes, 10 attempts a day); the browser goes to the approved university's sign-in page; on return the same Medyra member must be signed in; the identity token is fully validated; only an exact `student@<approved domain>` affiliation counts. The result would be a private, 14-day **provisional** note (the database caps it at 30 days), `sso_confirmed_only`, `review_required` (that university identity already belongs to another account) or `failed`. It would never create a badge. Medyra would never see a school password.

Two helper modules, `documents/policy.ts` (`decideDocument`) and the text analyzer in `documents/analysis.ts`, are written and tested but nothing in the app uses them. The AI check uses its own suggestion rules.

## 14. The database

### Migrations, in order

| Migration | What it adds |
| --- | --- |
| `20261105000001_student_verification` | The core tables, functions, rules, bucket and 23 schools |
| `20261106000001_audit_log_account_deletion` | Lets accounts be deleted without breaking the general audit log |
| `20261107000001_provider_verification` | Provider settings, attempts, events |
| `20261108000001_provider_requests` | Joins providers to the normal request flow; writer keys |
| `20261109000001_student_sso_documents` | University sign-in and document analysis |
| `20261111000001_verification_source_validation` | Corrects Université de Montréal's registrar method; "documented" now requires a source link |
| `20261112000001_requestable_methods` | The database refuses methods a school has no procedure for |
| `20261112000002_udem_registrar_link` | Removes a misleading link |
| `20261113000001_file_deletion` | Makes sure files really leave Storage |

### Tables

"Staff" means administrators. No table below can be written directly by a member.

**Reference data** (members read; administrators edit in SQL):

| Table | Holds |
| --- | --- |
| `verification_policy` | One row: `max_lifespan_days` 365, `unknown_term_days` 90, `reminder_days` 14, `evidence_retention_days` 90, `consent_version` |
| `academic_institutions` | `slug`, names (English, French), `kind`, `city`, `website`, `email_domains`, `email_domains_status`, `registrar_url`, `documents_url`, instructions, `integration_status`, `active` |
| `institution_verification_methods` | Per school and method: `documented`, `requires_permission` or `unverified`, with source link |
| `program_categories` | 16 health and social-service categories |
| `academic_programs` | `institution_id`, `category`, `official_name`, `name_fr`, `aliases`, `credential_level`, `classification`, `catalog_url`, `source_reviewed_at`, `active`. Members see only reviewed ones. |

**Requests and results:**

| Table | Holds | Who reads |
| --- | --- | --- |
| `student_verification_requests` | `user_id`, `institution_id`, `requested_program_id`, `requested_claim_type`, `method`, `status`, dates, `assigned_to`, `reviewed_by`, `expires_at`, `decision_reason_code`, `student_message`, consent version and time, school-email date and domain | Owner, staff |
| `student_verification_evidence` | `request_id`, `private_storage_path`, `evidence_type`, `source_reference`, `mime_type`, `size_bytes`, `sha256`, `retention_delete_at`, `deleted_at`, `scan_status`, `validation_status` | Owner, staff |
| `verification_review_details` | The checklist, `binding_hash`, `reviewer_notes` | Staff only |
| `student_verified_credentials` | `user_id`, `institution_id`, `academic_program_id`, `claim_type`, `issuer`, `verification_method`, `verified_by`, `verified_at`, term dates, `expires_at`, `revoked_at`, `expired_at`, `reminded_at`, `source_reference_id`, `binding_hash` | Owner (not the hash), staff |
| `verification_review_events` | Status history. Append-only. | Owner, staff |
| `verification_audit_log` | Who did what, ids and decisions only. Append-only. | Staff |
| `institutional_email_challenges` | Hashed address and code, attempts, expiry | Nobody; functions only |
| `storage_deletions` | Files still to be removed after account deletion | Staff |

**Providers, sign-in and AI:**

| Table | Holds | Who reads |
| --- | --- | --- |
| `verification_provider_configs` | One row per provider: `enabled`, `environment`, `claims`, `contract_state` | Members; staff edit |
| `verification_attempts` | One try with a provider: state, link strength, validity | Owner (not the private hashes), staff |
| `verification_provider_events` | Each result received, once | Staff |
| `verification_writer_keys` | SHA-256 of the server's writer key | No client access |
| `institution_sso_connections` | University connection settings | Members see only usability fields; staff edit |
| `institution_sso_attempts` | Each university sign-in try | Owner, staff |
| `verified_institutional_subjects` | One university identity to one account | No client access |
| `document_program_analysis` | The AI check's fields and the reviewer's finding | Staff |

### Rules the tables enforce on their own

- One open request per member, school, claim and program.
- One active credential per member, school, claim and program.
- A program claim has a program; a general claim does not.
- A revoked credential must have a reason.
- Evidence must have a file or a reference unless deleted.
- A method cannot be called "documented" without a source link.
- The simulator can only be set to `development`.

### Functions members call

`start_student_verification`, `skip_email_step`, `create_email_challenge`, `verify_email_challenge`, `add_verification_evidence`, `submit_student_verification`, `withdraw_student_verification`, `clear_withdrawn_evidence`, `verified_badges`, `start_provider_request`, `start_provider_attempt`, `set_attempt_progress`, `start_sso_attempt`, `cancel_sso_attempt`, `my_provisional_affiliations`.

### Functions only reviewers can use

Each checks `private.is_admin()` first: `claim_student_verification`, `record_verification_checks`, `set_evidence_scan`, `review_evidence`, `request_more_information`, `reject_verification`, `approve_verification`, `revoke_student_credential`, `set_credential_expiry`, `expire_student_credentials`, `due_evidence_deletions`, `mark_evidence_deleted`, `clear_storage_deletions`, `verification_notice_recipient`, `record_provider_result`, `apply_provider_result_to_review`, `set_document_authenticity`, `apply_document_analysis_to_review`.

### Functions that need the writer key

`provider_attempt_context`, `ingest_provider_result`, `sso_attempt_context`, `complete_sso_attempt`, `record_document_analysis`. The web server calls these without a signed-in user, proving itself with `VERIFICATION_WRITER_KEY`. The database compares its SHA-256. They can only record information; none can approve.

### History events and audit actions

- History: `created`, `email_code_sent`, `email_verified`, `email_step_skipped`, `provider_started`, `evidence_added`, `submitted`, `review_started`, `more_information_requested`, `rejected`, `approved`, `withdrawn`, `revoked`, `expired`.
- Audit (prefix `verification.`): `claim`, `checks`, `scan`, `evidence_review`, `more_information`, `reject`, `approve`, `revoke`, `set_expiry`, `expiry_run`, `evidence_purge`, `provider_result`, `apply_provider`, `sso_result`, `document_authenticity`, `apply_document`.

Running the AI check writes **no** audit entry.

## 15. Files, retention and deletion

Bucket `student-verification-evidence`: private, 5 MB, PDF, JPEG and PNG only.

| Action | Who | When |
| --- | --- | --- |
| Upload | Owner | Only into their own request while it is waiting for evidence |
| Read | Owner, or the assigned reviewer | Any time. Administrators can also see files that are due for deletion. |
| Delete | Owner | While waiting for evidence, or after withdrawing |
| Delete | Administrators | Only files that are due or queued |

- Each item is due **90 days after upload**. Nothing runs this automatically: a reviewer presses **Delete files that are due**.
- Withdrawing deletes at once.
- Deleting an account queues the files in `storage_deletions` and removes the database rows; the audit log keeps its entries with the actor blanked.
- A record is marked deleted only after the file is really gone from Storage.
- Requests, checklists, notes and credentials have no automatic expiry of their own.
- Evidence is not sent to Sentry, Pinecone or ProductBridge. The only outside service that can receive a file is the AI check, for listed test members.

## 16. Emails and notifications

Emails go through Resend, are short, bilingual and point to the status page. They never contain evidence or reviewer notes.

| Event | Email | In-app notification |
| --- | --- | --- |
| School-email code | Yes, to the school address | No |
| School email confirmed | Yes | No |
| Request submitted | Yes | No |
| More information, rejected, approved, revoked | Yes | Yes |
| Expiring soon, expired | No | Yes (only when the tidy-up job runs) |

With Resend's test sender, email is delivered only to the address that owns the Resend account. A failed email never blocks a decision. The in-app notification reads "Student verification has an update for you", whatever the event, and opens the status page.

## 17. Security rules

- The database, not the screen, decides. Forging a form cannot change a status or create a credential.
- Row level security limits reading to the owner and administrators.
- Private helper functions cannot be run by clients.
- Reviewer actions are audited in the same transaction.
- Both history tables are append-only.
- Errors sent to monitoring contain an operation name and code only.
- Member-facing errors show the database's own plain sentence or "Something went wrong."
- Limits: administrators can see evidence records and checklists for all requests, not only their own (file access is limited to the assigned reviewer). Administrators can look up the email of a member whose request exists, to send notices. The writer-key functions have no lockout against guessing; they rely on the key being long and random.

## 18. Settings

Names only. Real values belong in `.env.local`, never in Git.

| Name | Used for | If missing |
| --- | --- | --- |
| `TWO_FACTOR_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` | Emailed sign-in codes and emails | The reviewer page stays closed without codes |
| `VERIFICATION_SECRET` | Hashing identifiers, school emails and codes | Falls back to `TWO_FACTOR_SECRET` |
| `EVIDENCE_AV_REQUIRED` | `true` keeps files closed until antivirus passes | Treated as false |
| `DOCUMENT_AI_API_KEY`, `DOCUMENT_AI_TEST_USERNAMES` | AI check | AI check off |
| `VERIFICATION_WRITER_KEY` | Server writes (AI, providers, sign-in) | Those are off |
| `NEXT_PUBLIC_APP_ENV` | `production` switches the AI check off | |
| `VERIFICATION_ENV` | `development`, `staging`, `production` for providers and sign-in | `development` |
| `VERIFICATION_LIVE_PROVIDERS_ENABLED`, `SHEERID_ENABLED`, `SHEERID_PROGRAM_ID`, `SHEERID_ACCESS_TOKEN`, `SHEERID_WEBHOOK_SECRET` | SheerID | SheerID off |
| `STUDENT_SSO_CLIENT_SECRET`, `NEXT_PUBLIC_SITE_URL` | University sign-in | Sign-in unavailable |

Note: the AI check switches itself off only when `NEXT_PUBLIC_APP_ENV` is `production`, which `netlify.toml` sets for the live deploy. Preview and branch deploys are labelled `preview`, so the check could run there if its settings were added to them. The test-username list would still apply. Do not add the AI settings to Netlify.

## 19. Limits

| Limit | Value | Enforced by |
| --- | --- | --- |
| Requests created | 5 per member per 24 hours | Database |
| Evidence items | 5 per request | Database |
| File size | 5 MB (server action body limit 6 MB) | Storage, database, app |
| School-email codes | 5 per hour, 60 s apart, 15 min life, 5 wrong tries | Database |
| Provider attempts | 5 per 24 hours | Database |
| University sign-in tries | 10 per 24 hours | Database |
| Member actions | 30 per 10 minutes | Upstash, only when configured |
| Reviewer actions | 120 per minute | Upstash, only when configured |
| AI checks | 20 per hour per reviewer | Upstash, only when configured |
| Emails | 5 per hour per member | Upstash, only when configured |

Upstash is not configured on the development computer, so only the database limits apply there.

## 20. Problems and gaps found

Items 1 to 8 come from reading the code on 2026-12-08. They have **not** been reproduced by clicking through the app. Items 1, 3, 4 and 12 are fixed in the code (not yet committed or deployed; 4 and 12 also need migration 20261114 applied); the rest are open.

1. **Fixed: verification notifications had no text.** They now read "Student verification has an update for you" and open the status page. The sentence stays neutral because one notification type covers every outcome.
2. **"Download my data" leaves verification out.** The export does not include requests, evidence records, credentials or history. This matters for privacy law.
3. **Fixed: provider credentials would have been mislabelled.** `PROVIDER_VERIFICATION` now shows as "External verification provider" instead of "Official enrolment evidence". Providers are off today.
4. **Fixed: a second administrator could quarantine a good file by accident.** A failed download now records nothing, and only the assigned reviewer can save an inspection result.
5. **A request cannot be handed over.** Once assigned, only that reviewer can act. There is no release or reassign button.
6. **Some uploads are never cleaned up.** A member could put files straight into their request folder without an evidence record. The retention button does not find these; account deletion does.
7. **Renewing leaves the old request showing Approved**, although its credential has ended.
8. **Provider requests are hard to find.** A request waiting for a provider result is in `AWAITING_EVIDENCE`, which no reviewer tab lists.

Known gaps and choices:

9. No antivirus scanning.
10. Retention deletion is not scheduled.
11. Approval can rest on the reviewer's "registrar confirmed" choice alone, with no file validated. It is only as trustworthy as that reviewer's check. The checklist is not shown on the page after a decision.
12. **Fixed (20261114): an expiry could be pushed past the confirmed term end.** It can now only move earlier.

Still open after 20261114: until the authenticator app is switched on, the database accepts any administrator session as a reviewer (it never checks the emailed sign-in code); and the assigned reviewer can read a file before it is inspected.
13. No appeal tool; a member starts a new request.
14. No confirmed school email domains and no loaded programs.
15. The consent and policy texts are drafts without legal review. Quebec Law 25 has not been assessed.
16. Only students can be verified. The welcome page's wording about verified professionals and employers goes further than the product does.
17. Older notes in this folder are partly out of date, for example statements that migrations are not applied or that the AI check has never reached the real service.

## 21. Where the code is

```
supabase/migrations/2026110*, 2026111*     database rules
src/app/verification/                       member pages
src/app/admin/student-verifications/        reviewer page
src/app/api/verification/                   provider webhook, sign-in return
src/features/student-verification/
  actions.ts          member steps
  admin-actions.ts    reviewer steps, including the AI check
  queries.ts          reads and getBadges()
  machine.ts          statuses and which methods are offered
  evidence.ts         file byte inspection
  crypto.ts           keyed hashes
  content.ts          English and French wording
  components/wizard.tsx
src/features/verification/
  documents/          AI reader, settings, suggestion, name and program matching
  providers/          provider policy, SheerID, simulator
  server/             writer-key calls, webhook processing
  sso/                university sign-in
  components/         provider panels, AI check panel
src/components/verification-chip.tsx        the badge
src/lib/storage-cleanup.ts                  removes queued files
scripts/seed/verification.ts                labelled development test data
```

Tests: `supabase/tests/` (`student-verification`, `verification-registry`, `provider-verification`, `provider-journey`, `student-sso`), plus the `*.test.*` files beside the code.
