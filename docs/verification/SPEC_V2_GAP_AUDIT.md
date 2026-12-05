# Master specification v2.0 — gap audit

Audited 2026-12-05 against the working tree on `eng/github-cloud-orchestration`.

This file answers one question: **of what the v2.0 master specification asks for, what already
exists, what is genuinely missing, and what is blocked?** It exists because the specification
describes a large amount of work that has already shipped, and building it again would be waste.

Status words used below mean exactly this:

- **Shipped** — implemented, with tests, in the tree today.
- **Partial** — the foundation exists; a named piece of the specification does not.
- **Missing** — not built.
- **Blocked** — cannot be done from this machine, or needs a paid plan, credential or human decision.

---

## 1. Verdict summary

| Spec section | Subject | Status |
|---|---|---|
| 7 | Six separable verification claims | **Partial** — only two student claims exist |
| 8 | Institution directory | **Partial** — universities/CEGEPs only; no hospitals |
| 9 | Institution picker | **Shipped** — wizard step 2, searchable, bilingual |
| 10 | Institutional email verification | **Shipped** — hashed one-time codes, expiry, limits |
| 11 | Five member categories | **Missing** — student only |
| 12 | Document verification + AI analysis | **Shipped** — private bucket, byte inspection, `document_program_analysis` |
| 13 | Verification states and badges | **Partial** — states and badges ship; the 60-day policy does not |
| 14 | Admin review | **Shipped** — `/admin/student-verifications` |
| 15 | UX, bilingual, resumable | **Shipped** — 8-step resumable wizard, EN/FR via `?lang=fr` |
| 16 | Database and security | **Shipped** — RLS, security-definer RPCs, append-only audit |
| 17 | Automated testing | **Shipped** — PGlite policy suites + unit suites |
| 3, 20 | Cloud scheduling | **Blocked** — see §3 |
| 4 | 40% Claude reserve | **Blocked / unverifiable** — see §2 |
| 19 | Daily Discord visual report | **Shipped** — `daily-visual-report.yml`, deterministic, no AI |

So the specification's "highest-priority product development objective" is, in the main, already
built. The parts of it that are not built are listed in §4, and they are narrower and more
specific than the specification implies.

---

## 2. Section 4 — the 40% Claude reserve is not enforceable, and must not be claimed

Section 4 requires that at least 40% of the owner's Claude allowance stay unused in both the
rolling five-hour window and the weekly window, and requires that this be read "only through
supported mechanisms" and never estimated from token counts or elapsed time.

**Finding: no such mechanism exists.** Checked against the current Claude API reference:

- The Admin API does expose **organization** usage and cost analytics
  (`client.beta.organization.analytics.usage`, `.analytics.cost`) and, for Console
  organizations, spend limits in early-access preview.
- Those cover **API** consumption billed to a Console organization. There is **no documented,
  machine-readable interface that reports Claude Code / Pro / Max subscription quota** — not the
  five-hour window, not the weekly window, not the reset time.

The repository already reached the same conclusion independently: the existing usage governor
(`scripts/engineering/lib/governor.ts`, on `eng/autonomous-bootstrap`) reads the Claude Code
status line on the owner's own machine, because there is nothing else to read. A GitHub runner
has no status line, so the governor fails closed with a `TELEMETRY` code. That is correct
behaviour, not a defect.

Per Section 4's own fail-closed rule, the reserve is therefore recorded as:

> **UNVERIFIABLE.**

Consequences that follow from the specification's own text, not from preference:

1. Unattended subscription-based coding **must not** be activated while presenting a 40%
   guarantee, because the guarantee cannot be measured.
2. The honest alternatives are the three the specification itself lists, and they are the three
   options in §3.
3. Nothing in this repository should state or imply that a subscription reserve is enforced.

---

## 3. Section 3 and 20 — the execution engine is an open decision, and it contradicts the earlier instruction

This is the one thing that genuinely blocks progress, and it needs the owner's answer.

**The earlier instruction** (acted on last week, shipped as pull request #2) said: do **not** use
the Anthropic subscription for scheduled work; use GitHub Copilot's separate credit allowance.
That system was built: `.github/copilot-instructions.md`, six agent definitions in
`.github/agents/`, and one read-only scheduled `gh-aw` workflow, compiled and validated clean.

**It is now measured as blocked.** With the `copilot` scope present on the token,
`gh agent-task list` succeeds and returns `[]`, while `gh agent-task create` returns
`403 Forbidden`. Reading is permitted and creating is not, so it is not a scope problem. The
account's Copilot plan is **Free**, and the GitHub.com cloud coding agent requires a paid plan.
The same allowance bills inference for the scheduled workflow, so both are blocked.

**Specification v2.0 reverses the earlier instruction.** Section 2 names "Claude Code Cloud" as
the AI coding surface, and Section 4 asks to preserve 40% of the *Claude* allowance — which only
makes sense if Claude is the engine. These two instructions cannot both be followed.

Three real options. Each is viable; none is free.

| | Option A — pay for Copilot | Option B — Claude on the subscription | Option C — separately billed Anthropic API |
|---|---|---|---|
| What it costs | Copilot Pro, ~$10/month | nothing extra | metered API spend |
| What it unblocks | everything already built in PR #2 | `claude-code-action` in Actions | the same, on a different credential |
| Budget enforcement | real: GitHub spending limits with "stop usage when budget reached" | **none that can be verified** (§2) | real: a hard monetary cap |
| Keeps the Claude allowance intact | yes | no — consumes it, unmeasured | yes |
| Honest activation state | can be armed | must ship **paused**, manual-only | can be armed |
| Contradicts the earlier instruction | no | yes | yes (it forbade `ANTHROPIC_API_KEY`) |

**Recommendation: Option A.** It is the cheapest, it is the only one that both leaves the Claude
allowance untouched and has a budget control that actually enforces, and the system it unblocks
is already written, compiled and validated. Options B and C are the specification's own
fallbacks and remain available.

Until this is answered, Sections 3, 4 and 20 cannot be implemented honestly, and no scheduled
AI run should be armed.

**The seven-day autonomous window of Section 3 is also not something that can be promised.** A
Claude Code session does not survive seven days; the specification acknowledges this and asks for
GitHub-backed state instead, which is the right design. But "seven days of autonomous
development" will only be as continuous as the chosen engine and its budget allow, and with the
engine undecided the clock has not started.

---

## 4. What is genuinely missing

This is the real backlog that the specification implies, with the duplicated work removed.

### 4.1 Hospitals and health authorities are not representable

`academic_institutions.institutions_kind_valid` allows only `university`, `cegep`, `college`.
Section 8 asks for hospitals, CIUSSS/CISSS health authorities and research organisations, and
Section 11 asks to verify employment and research affiliation at them. None of those can be
stored today.

Note the constraint that must be preserved: `institutions_domains_need_confirmation` forbids a
non-empty `email_domains` unless `email_domains_status = 'confirmed'`. So institutions may be
added with **empty** domain lists and `unconfirmed` status, and no domain may be recorded until a
person has checked an official source. Section 8's "do not fabricate accepted email domains" is
already enforced in SQL. Keep it that way.

### 4.2 Only two claim types exist

`svr_claim_valid` and `svc_claim_valid` allow `CURRENT_STUDENT` and `CURRENT_PROGRAM_STUDENT`
only. Section 7 requires six separable claims (institutional affiliation, program enrolment,
employment affiliation, academic position, professional licensing, research affiliation) and
Section 11 requires five member categories.

This is the largest genuinely-missing piece, and it is **security-critical**: it changes the
credential-issuing path (`approve_verification`), the badge resolver (`verified_badges()`), the
status machine (`machine.ts`) and the admin review checklist. It should be designed before it is
written, not improvised, and it must not weaken the existing rule that mailbox control alone
never establishes a role or a licence.

### 4.3 No 60-day submission policy

Section 13 and acceptance criterion 9 require a 60-day window to submit evidence.
`verification_policy` carries `max_lifespan_days`, `unknown_term_days`, `reminder_days` and
`evidence_retention_days` — but no submission grace window. Addressed in this change (§6).

Criterion 10 ("unverified members retain their permitted accounts and content") is already true:
nothing in the product revokes access for being unverified.

### 4.4 Professional orders are not researched

Section 11 names eight Quebec professional orders. Nothing in the tree references them. Before
any code: determine per order whether an authorised verification mechanism exists. The
specification is explicit that a registry must not be assumed to offer an API and must not be
scraped. Expect the answer to be manual review for most or all of them.

---

## 5. Section 22 deliverables — most already exist under other names

Creating the specification's file list verbatim would produce near-duplicates of files that are
already maintained. Mapping:

| Spec asks for | Already exists as |
|---|---|
| `CLAUDE.md`, `ARCHITECTURE.md`, `TESTING.md` | same names, maintained |
| `DEVELOPMENT_ROADMAP.md`, `DEVELOPMENT_STATUS.md` | same names, added in PR #2 |
| `docs/AUTONOMOUS-DEVELOPMENT.md` | `AGENT_OPERATIONS.md` + `docs/engineering/AUTONOMOUS_ENGINEERING.md` |
| `docs/VERIFICATION-ROADMAP.md` / `-STATUS.md` | `docs/engineering/ROADMAP.md` + this file |
| `docs/INSTITUTION-DIRECTORY.md` | `docs/verification/QUEBEC_INSTITUTION_SOURCES.md`, `INSTITUTION_PARTNERSHIPS.md`, `INSTITUTION_SSO_APPROVAL_MATRIX.md` |
| `docs/VERIFICATION-SECURITY.md` | `docs/verification/STUDENT_VERIFICATION_SECURITY.md`, `STUDENT_PRIVACY_SECURITY_CHECKLIST.md` |
| `docs/DISCORD-REPORTING.md` | `docs/DAILY-DISCORD-REPORT.md` |
| `docs/AGENT-DECISIONS.md`, `docs/AGENT-BLOCKERS.md` | **missing** — but `DEVELOPMENT_STATUS.md` already carries "Not verified" and "Blocked on the owner" sections serving the same purpose |

Recommendation: keep one canonical file per fact, as `CLAUDE.md` requires, and do not create the
duplicates.

---

## 6. Changed in this pull request

Only §4.3, the one item small enough to complete and verify in a single pass:

- Migration `20261110000001_verification_submission_grace.sql` adds
  `verification_policy.submission_grace_days` (default 60, range 7–365) with a range check.
- `src/features/student-verification/machine.ts` gains `submissionDeadline()`, which derives the
  member's deadline from the policy and their profile creation date.
- Bilingual copy in `content.ts` states the window and that nothing is revoked when it passes.
- Tests cover the default, the range check, and the deadline derivation.

Nothing else in §4 is attempted here. §4.1, §4.2 and §4.4 are larger than one pass and §4.2
touches the credential path, so they are left as named, scoped work rather than started and
abandoned half-done.

---

## 7. Not verified

- The hosted development database has **not** been touched. The migration in §6 exists as a file
  and has been exercised in PGlite only; it has not been applied to `medyra-dev`.
- The Copilot findings in §3 are quoted from `DEVELOPMENT_STATUS.md`, which recorded them on
  2026-12-01. They were **not** re-measured in this pass; the plan may have changed since.
- No scheduled workflow has ever executed. Compilation and validation are not execution.
- The claim in §2 that no subscription-quota interface exists was checked against the Claude API
  reference available in this session. It is a negative finding about documented interfaces, and
  it should be re-checked before anyone relies on it for a budget decision.
