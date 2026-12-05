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
| 3, 20 | Cloud scheduling | **Decided, not yet armed** — see §3 |
| 4 | 40% Claude reserve | **Measurable where Claude Code runs** — see §2 |
| 19 | Daily Discord visual report | **Shipped** — `daily-visual-report.yml`, deterministic, no AI |

So the specification's "highest-priority product development objective" is, in the main, already
built. The parts of it that are not built are listed in §4, and they are narrower and more
specific than the specification implies.

---

## 2. Section 4 — the reserve is measurable where Claude Code runs, and nowhere else

Section 4 requires that at least 40% of the owner's Claude allowance stay unused in both the
rolling five-hour window and the weekly window, read "only through supported mechanisms" and
never estimated from token counts or elapsed time.

**Finding: partly available. The Anthropic API has no such endpoint; Claude Code itself does.**

- The Anthropic Admin API reports **organization API** usage and cost
  (`client.beta.organization.analytics.usage`, `.analytics.cost`) and, for Console
  organizations, spend limits in early-access preview. None of that covers a claude.ai
  subscription, and no API endpoint reports subscription quota.
- **Claude Code's own status line does.** It exposes documented `rate_limits.five_hour` and
  `rate_limits.seven_day` fields carrying `used_percentage` (0–100) and `resets_at` (epoch
  seconds). This repository's usage governor already consumes exactly those, captured by
  `scripts/engineering/usage/statusline-capture.mjs`.

So the reserve is measurable **wherever Claude Code itself is running**, and nowhere else. That
single fact decides where automation may live:

| Where the run happens | Can the reserve be enforced? |
|---|---|
| Claude Code on the owner's machine | **Yes.** Works today. |
| Claude Code **cloud session** | **Probably — untested.** It is a Claude Code session, so the fields should exist; whether the capture script runs there and can write its snapshot has **not** been checked. |
| GitHub Actions runner (`claude-code-action`) | **No.** No status line, which is why `autonomous-development.yml` correctly fails closed with a `TELEMETRY` code. |

Consequences:

1. A 40% reserve must never be claimed for a run on a plain CI runner. The existing fail-closed
   behaviour there is correct and stays.
2. For cloud sessions the honest state is **untested, not impossible**. Test it before arming
   anything: start one cloud session and check whether the governor sees fresh telemetry.
3. An earlier version of this file said flatly that no machine-readable interface exists. That
   was too strong, and this section corrects it.

---

## 3. Sections 3 and 20 — the engine is decided: Claude Code, not Copilot

**Decision, 2026-12-05, by the owner: no Copilot. Development continues through Claude Code with
its own agents and skills.** The rest of this section records what that requires and what still
blocks it. The earlier Copilot analysis is kept below because it explains why a built-and-merged
Copilot layer now sits unused on `dev`.

### 3.1 What the decision needs

This account **can** run Claude Code in the cloud. Verified 2026-12-05: one hosted cloud
environment exists (`Default`, the account default) and it accepts this project's repository,
`shuridbiswas/Medyra`. So "runs when the owner's computer is off" is achievable without Copilot
and without a GitHub Actions runner.

**But a cloud session clones a branch, and the branch it would clone does not contain the
agents or the skills.**

The `.gitignore` on `eng/autonomous-bootstrap` is deliberately written to version exactly the
project engineering configuration and nothing else:

```
.claude/*
!.claude/settings.json
!.claude/agents/
!.claude/hooks/
!.claude/skills/
.claude/skills/*
!.claude/skills/medyra-*/
.claude/settings.local.json
```

That is the right design. The consequence is that all 29 of those files — ten `medyra-*` agents,
seventeen `medyra-*` skills, the guard hook and `settings.json` — exist on
`origin/eng/autonomous-bootstrap` (pull request #1) and **not on `dev`**. A cloud session started
from `dev` today gets none of them.

**Therefore pull request #1 is the critical path**, and it is the owner's to merge. It is
`MERGEABLE` / `CLEAN`, 98 files, and merging it does four things at once:

1. Puts the agents, skills, guard hook and `settings.json` on `dev`, so a cloud session inherits
   them — which is the whole of "Claude Code with all its skills".
2. Adds `.github/workflows/ci.yml`, the deterministic gate. **`dev` has no CI today**, so every
   pull request to it — including #6, which carries a migration — is currently ungated.
3. Puts `engineering/backlog.json` and `docs/engineering/ROADMAP.md` on `dev`, so the
   orchestrator has something real to read instead of falling back to issue labels.
4. Brings the usage governor and its status-line capture, without which §2 cannot be tested.

A note on an earlier error: `DEVELOPMENT_STATUS.md` stated that `.claude/` is git-ignored and so
"none of this exists in the GitHub repository. It is local to the owner machine." That is true of
`dev` and false of the repository. It is corrected there.

### 3.2 Order of work, and what must not be armed yet

1. **Merge pull request #1.** Nothing else is worth doing first.
2. **Then test §2 once**: start a single cloud session and check whether the governor receives
   fresh status-line telemetry. This is one run, and it decides whether a reserve can be enforced
   in the cloud at all.
3. **Only then** consider a schedule. A recurring cloud task armed before steps 1 and 2 would run
   an agent with no skills, no backlog, no governor and no CI, on the owner's allowance. The
   specification's own rule — do not claim autonomous operation until a scheduled run has been
   tested — forbids it, and so does ordinary care.

No schedule has been created. `list_scheduled_tasks` reports none, and none was added.

### 3.3 The Copilot path, kept for the record

Retained because it is merged and therefore visible on `dev`, and someone will wonder why.

The earlier instruction said: do **not** use the Anthropic subscription for scheduled work; use
GitHub Copilot's separate credit allowance. That system was built and merged —
`.github/copilot-instructions.md`, six agent definitions in `.github/agents/`, and one read-only
scheduled `gh-aw` workflow, compiled and validated clean.

It is blocked and now also unwanted. With the `copilot` scope present on the token,
`gh agent-task list` succeeds and returns `[]`, while `gh agent-task create` returns
`403 Forbidden` — reading permitted, creating not, so not a scope problem. The account's Copilot
plan is **Free**, and the GitHub.com cloud coding agent requires a paid plan.

Since the engine decision is Claude Code, that layer should be removed rather than left to look
like working automation. It is not removed in *this* pull request; it is removed in a separate one
(`eng/retire-copilot-layer`, opened 2026-12-05), which deletes the instructions file, the six agent
definitions, the `gh-aw` workflow and its lock file. The deterministic `daily-visual-report.yml` is
unaffected and stays: it uses no AI.

### 3.4 The seven-day window

Not something that can be promised, and the specification is right to ask for GitHub-backed state
rather than a long-lived session. A Claude Code session does not survive seven days. How
continuous the work actually is depends on the allowance and on §2 — and the clock has not
started, because step 1 of §3.2 is not done.

### 3.5 Options not taken

Two alternatives were weighed and declined, recorded so they are not re-proposed:

- **Pay for Copilot Pro (~$10/month).** Would have unblocked the merged layer in §3.3 and left
  the Claude allowance untouched. Declined by the owner: it would not use the `medyra-*` agents
  and skills, which are the point.
- **A separately billed Anthropic API key with a hard monetary cap.** This is Section 4's own
  listed fallback and gives genuinely enforceable spend limits. Not taken, because it means
  metered charges on top of the subscription and the earlier instruction forbade setting
  `ANTHROPIC_API_KEY` in this project. It remains the escape hatch if §2's cloud test fails and a
  verifiable budget becomes a requirement.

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

Documentation: this audit, §2 revised after finding that the status line does expose the quota
fields, and §3 rewritten to record the owner's engine decision and the pull-request-#1 blocker.
No automation was armed and no workflow was added or removed.

Code: only §4.3, the one item small enough to complete and verify in a single pass:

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
- §2's statement that **no API endpoint** reports subscription quota is a negative finding about
  documented interfaces, checked against the Claude API reference available in this session.
  Re-check it before relying on it for a budget decision.
- §2's row for cloud sessions is explicitly **untested**. That the status line exposes
  `rate_limits.five_hour` / `seven_day` is documented and the governor consumes it; that the
  capture script works inside a cloud session is an assumption, and it is the one thing to test
  before any schedule is armed.
- The cloud environment in §3.1 was read from this account's start targets on 2026-12-05. **No
  cloud session has been started**, so nothing about how one behaves on this repository has been
  observed.
- The Copilot `403` in §3.3 is quoted from `DEVELOPMENT_STATUS.md` as recorded on 2026-12-01. It
  was **not** re-measured here, and the plan may have changed since.
- Pull request #1 was reported `MERGEABLE` / `CLEAN` by the GitHub API on 2026-12-05. Its 98 files
  were **not** reviewed in this pass; only the presence of `.claude/`, `scripts/engineering/`,
  `engineering/`, `docs/engineering/` and `ci.yml` was confirmed by listing the tree.
