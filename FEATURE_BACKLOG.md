# What still needs building, and what needs fixing

Written 2026-12-06. Every claim here was checked against the tree or against a page that was
fetched; where something is taken from an existing report instead, the report is named. Priorities
are about *what unblocks the product*, not about effort.

`PRODUCTION_READINESS.md` lists the fourteen launch blockers and is not repeated here. This file is
about features and defects: what is missing, what is built but cannot be used, and in what order.

## P0 — verification cannot complete, end to end, today

**1. No one can approve a verification request.** This is the single most important finding and it is
not a code defect.

`requireAdmin()` ([session.ts:161](src/lib/auth/session.ts:161)) redirects to
`/settings/security?admin_2fa=unavailable` unless `isTwoFactorConfigured()` is true, and that
function needs all three of `TWO_FACTOR_SECRET` (≥ 32 chars), `RESEND_API_KEY` and `EMAIL_FROM`
([two-factor.ts:33](src/lib/auth/two-factor.ts:33)). None of the three is set in `.env.local`
(checked by name only; no value was read). So `/admin/student-verifications` is unreachable, no
request can move past `SUBMITTED`, `approve_verification` is never called, and no badge can exist.

A member can therefore start a request, upload evidence and submit it, and then nothing can ever
happen to it. The whole feature is a one-way street.

Fix: set the three variables and confirm a `staff_roles` row with role `admin` exists for the
reviewer. In dev, `scripts/seed/modules.ts:420` creates one; production has none and needs a
deliberate insert. This is configuration, not engineering, and it blocks every other verification
item in this file.

**2. Revoke the exposed Supabase personal access token.** Blocker 1 in
`PRODUCTION_READINESS.md`; it was pasted into a chat and has been flagged repeatedly without
confirmation. Until it is revoked, account-level access is in the open.

**3. A separate production Supabase project.** The Netlify site and all previews currently point at
the dev project (`PRODUCTION_READINESS.md` blocker 4).

## P1 — built, tested, and inert for want of data

The verification machinery is thoroughly built and covered by more than forty PGlite cases,
including end-to-end approval, forged documents, duplicate identity bindings and conflicting
decisions. What it lacks is real reference data. None of this needs new code.

**4. `academic_programs` is empty, so one of the two claim types is unusable.**
`start_student_verification` refuses `CURRENT_PROGRAM_STUDENT` unless a program row exists for that
institution with `source_reviewed_at` set
([migration 20261105000001:477](supabase/migrations/20261105000001_student_verification.sql:477)),
and the migrations seed none, deliberately. So every member can only ever claim the general
`CURRENT_STUDENT`. Loading real programs from official catalogues, with `catalog_url` and a review
date, is the highest-value data work.

**5. The school-email step cannot be used, and now we know why.** `email_domains` is empty and
`email_domains_status` is `unconfirmed` for all 23 institutions. Ten official pages were read on
2026-12-06 and **not one states a student email domain** — the only candidate, Sherbrooke's
`USherbrooke.ca`, came from a summary rather than verbatim text and must not be loaded. See
`docs/verification/QUEBEC_INSTITUTION_SOURCES.md`. Opening `INSTITUTIONAL_EMAIL` needs a person to
confirm a domain on an official page, or an institutional contact. It is not obtainable by research
alone.

**6. Fifteen of the twenty-three institutions have never been researched.** Their
`OFFICIAL_ATTESTATION_REVIEW` stays `unverified`, which is honest and blocks nothing — reviewer-led
attestation review works regardless — but the registry tells those members less than it could.

**7. Verification costs money, and mostly the student's.** McGill states **$15** for a MyCreds share,
Vanier **$5.00** for a letter of attendance, Sherbrooke around **10 $** for official documents, and
UQAM bills the *requester* (Medyra) monthly. No institution offers an API; every route is a human
reading a document or typing into a web form. Asking a student to pay to be verified is a product
decision that has not been made.

## P2 — needs code, and touches credentials or safety

**8. Only two claim types exist where the specification calls for six, and five member categories
where there is one.** This is the largest genuine engineering gap in verification. It touches
`approve_verification`, `verified_badges()`, the status machine and the badge component — the exact
surfaces where a mistake grants someone a credential they do not hold. It needs a design before
code. Recorded as §4.2 of `docs/verification/SPEC_V2_GAP_AUDIT.md` (on the branch for pull
request #6).

**9. Hospitals and health networks cannot be represented at all.** `academic_institutions.kind`
covers `university` and `cegep`. Clinical placements, residencies and hospital employment have
nowhere to live. §4.1 of the same audit.

**10. Professional orders are unresearched.** Eight Quebec orders (OIIQ, CMQ, OPQ, OTSTCFQ, OPhQ,
OPPQ, OEQ, OOAQ) govern the professionals who are the product's core audience, and nothing is known
about whether membership is publicly confirmable. A cloud session is researching this now; its
output will be `docs/verification/PROFESSIONAL_ORDERS_QC.md`. Until it lands, no professional
verification can be designed, and no badge for professionals may exist.

**11. Antivirus scanning of evidence is not wired.** `EVIDENCE_AV_REQUIRED=true` is meant to hold
uploaded files closed until a scan sets `av_clean`, and nothing sets it. Members upload documents
today; the byte inspection (`evidence.ts`) is real, but a scanner is not.

**12. Nothing runs the scheduled database jobs.** `private.run_retention_purge()`,
`private.expire_credentials_job()` and due deletion requests all exist and none is scheduled
(`PRODUCTION_READINESS.md` blocker 7). Credential expiry is evaluated live in SQL on every badge
read, so an expired credential does stop showing — but evidence is retained past its deletion date
and deletion requests sit unprocessed, which is a privacy commitment not being kept.

## P3 — features not built

In roughly the order the product principles imply, not the order they were listed in the roadmap.

**13. Careers, employers and jobs.** `/careers` is the only remaining placeholder route in the app
(`ModulePage`), and employer verification does not exist. Note that the right rail promises "Roles
from verified employers", which is a promise with no process behind it yet.

**14. Articles, research and personal stories.** Core to the stated product vision and entirely
absent.

**15. Nearby communities and events.** Needs the location design to be settled first; today
`location_label` is deliberately coarse free text and no coordinates are stored.

**16. The peer-support space.** The riskiest thing in the roadmap. It needs the moderation operating
process (`PRODUCTION_READINESS.md` blocker 6) and region-appropriate crisis resources before a line
of it is written, not after.

**17. Smaller absences:** mentions, post media, per-field privacy settings, username changes,
organization profiles, and a report path to community moderators rather than only to Medyra staff.
`community_remove_comment` exists as a function with no UI.

**18. Automated or AI moderation does not exist** and must not be described as existing anywhere in
the product.

## P4 — fixes and hardening

**19. No Content-Security-Policy.** The other security headers are set
(`PRODUCTION_READINESS.md` blocker 9).

**20. Search will not scale.** Name and institution search use `ilike '%term%'`, which no ordinary
index serves. `pg_trgm` and GIN trigram indexes are needed before the member count grows
(`PRODUCTION_READINESS.md` section 1).

**21. Forum search uses the `simple` text-search configuration**, so French stemming does not work —
in a Quebec-first product. Flagged in `PRODUCTION_READINESS.md` §2b.

**22. Profile bio visibility is enforced in the application** (`restrictToCard`) rather than in the
database, unlike education, experience and skills, which are enforced by
`private.can_see_profile_details`. The asymmetry is a latent hole if a new read path forgets the
helper.

**23. Nothing gates sign-up.** No allow-list or invite codes, so a controlled test is not currently
possible (`PRODUCTION_READINESS.md` blocker 11).

**24. Retention policies for messages and ended mentorships** are undecided and need counsel
(`PRODUCTION_READINESS.md` §2c).

## What was checked for this file, and what was not

Checked directly: the admin gate and the two-factor configuration function; the absence of the three
environment variables; the empty `academic_programs` and unconfirmed email domains; that
`institution_verification_methods` is never read by `start_student_verification`, so the registry's
method status is advisory; that no `TODO`, `FIXME` or `HACK` exists anywhere in `src` or the
migrations; the existing verification test coverage; and ten institution pages, fetched and read on
2026-12-06.

Taken from existing reports without re-checking: the fourteen launch blockers, the Phase 6 and 7
addenda, and the §4.1/§4.2 audit entries.

Not checked: anything requiring a running server or a signed-in session, including whether the
member-facing verification pages render correctly; the live dev Supabase project's current contents;
and the fifteen unresearched institutions.
