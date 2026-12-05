# Development status

Last updated: 2026-11-30. This file records what is **actually true and verified**, and
what is not. It is written to be contradicted by evidence, not to look complete. Where
something was not checked, it says so.

## Product

Shipped and described in `CLAUDE.md`: public welcome pages; Supabase email/password auth
and onboarding; professional profiles; the member home feed; the professional network
(connections, follows, saved items, notifications); production-readiness, security and
trust work (two-step email sign-in, reports and moderation, privacy export and deletion);
communities and forums with anonymous posting; private messaging and mentorship; and
Quebec student verification with optional external providers.

1152 tests across 72 files pass locally, measured on 2026-12-05 (an earlier version of this file
said ~526, which had gone stale). Verification status per epic (live-verified, unit-verified,
or not activated) is tracked in `docs/engineering/ROADMAP.md`, which is more precise than
this summary.

**Specification v2.0 gap audit (2026-12-05):** most of the v2.0 master specification's
verification sections are already shipped. What exists, what is missing and what is blocked is
recorded with evidence in `docs/verification/SPEC_V2_GAP_AUDIT.md`; read it before implementing
anything from Sections 3, 4 or 20. In short:

- **Engine decided by the owner on 2026-12-05: Claude Code with its own agents and skills, not
  Copilot.** The merged Copilot layer on `dev` is blocked (Free plan) and now unwanted; it is
  deleted by a separate pull request on `eng/retire-copilot-layer`, and §3.3 records why.
- **The 40% reserve is measurable wherever Claude Code runs**, through the status line's
  documented `rate_limits.five_hour` / `seven_day` fields — which the governor already consumes.
  It is **not** measurable on a plain CI runner. Whether it works in a **cloud session** is
  untested and is the one experiment worth running.
- **Pull request #1 is the critical path.** It is `MERGEABLE` / `CLEAN` and it alone puts the
  agents, skills, guard hook, backlog, roadmap, governor and `ci.yml` on `dev`. Until it merges, a
  cloud session has no skills and `dev` has no CI gate at all.
- **No schedule has been armed**, deliberately. Merge #1, test the telemetry once, then schedule.

Not built: careers and employer features, professional verification, articles and research,
stories, nearby communities and events, peer-support spaces. Automated or AI moderation
does not exist and is not claimed anywhere in the product.

## Automation that already existed before this pull request

This is the inventory, so that it is clear what the GitHub-side system adds and what it
leaves alone.

**Local autonomous engineering system** — works, stays, untouched:

- Ten `medyra-*` agents in `.claude/agents/` and seventeen `medyra-*` skills in
  `.claude/skills/`. **Corrected 2026-12-05:** an earlier version of this file said `.claude/`
  is git-ignored and therefore local to the owner's machine. That is true of `dev` and false of
  the repository. The `.gitignore` on `eng/autonomous-bootstrap` deliberately versions the
  project engineering configuration — `!.claude/settings.json`, `!.claude/agents/`,
  `!.claude/hooks/`, `!.claude/skills/medyra-*/` — and all 29 of those files are on
  `origin/eng/autonomous-bootstrap` (pull request #1). They are **not** on `dev`, which is why a
  cloud session started from `dev` would inherit none of them. See
  `docs/verification/SPEC_V2_GAP_AUDIT.md` §3.1.
- A deterministic orchestrator in `scripts/engineering/` run as
  `npm run eng -- status|report|next|cycle|validate|preflight`.
- A task backlog in `engineering/backlog.json`, with states, approvals, dependencies,
  file scopes and required gates.
- A roadmap with stable epic ids in `docs/engineering/ROADMAP.md`.
- A usage governor (`scripts/engineering/lib/governor.ts`,
  `docs/engineering/USAGE_GOVERNOR.md`) that admits or refuses every AI run against 25% of
  the weekly subscription allowance and 10% of each five-hour allowance, fails closed
  without fresh telemetry, and is subscription-only.
- Owner-only files: `engineering/{control,approvals,policy}.json`, `.claude/settings.json`,
  `.claude/hooks/`. A guard hook blocks secret reads and destructive commands for every
  session.
- Unattended execution is **off**, pending the activation checklist in
  `docs/engineering/AUTONOMOUS_ENGINEERING.md`.

**GitHub Actions workflows** — six, all on the `eng/autonomous-bootstrap` branch:

| Workflow | What it does | AI |
|---|---|---|
| `ci.yml` | lint, typecheck, tests, `eng validate`, secret scan, migration lock, production build, dependency advisories | no |
| `autonomous-development.yml` | the local orchestrator in Actions, Claude via `claude-code-action`, manual dispatch only, schedule commented out | yes, Claude |
| `maintenance.yml` | scheduled maintenance checks | no |
| `preview-validation.yml` | Netlify preview validation | no |
| `dev-migration.yml` | development migration helper | no |
| `production-release.yml` | release sequencing | no |

`autonomous-development.yml` is currently refused by its own usage governor: the governor
telemetry comes from the Claude Code status line on the owner machine, which a GitHub
runner does not have, so the job fails closed with a `TELEMETRY` code. That is intended
behaviour, and it is a large part of why a Copilot-based path is worth having.

### Branch reality, which affects everything below

**Verified by `git ls-tree` on 2026-11-30:**

- `origin/dev` contains **no** `.github/`, **no** `engineering/`, **no**
  `scripts/engineering/`, **no** `docs/engineering/`.
- `origin/main` contains **no** `.github/`. In fact it contains nothing but `README.md`:
  two commits, `Initial commit` and `Update README.md`.
- **`main` and `dev` have no common ancestor.** The GitHub compare API returns HTTP 404
  "No common ancestor between main and dev". They are unrelated histories, so no ordinary
  merge between them is possible.
- All of the engineering directories exist only on `origin/eng/autonomous-bootstrap`, which
  is open as pull request #1 against `dev` (98 files, MERGEABLE / CLEAN when last checked).
- The repository is **public**.
- The default branch **was** `main`. It was **changed to `dev` on 2026-11-30**, because the
  two consequences below made `main` unusable as a default.

Consequences:

1. **A scheduled workflow only runs from the default branch.** With `main` as the default
   this could never have worked, since the workflow cannot be merged there. Now that `dev`
   is the default, merging this pull request is what arms the daily schedule — and it will
   then fail every weekday until `COPILOT_GITHUB_TOKEN` exists, so read
   `AGENT_OPERATIONS.md` §2.2 before merging.
2. **The Copilot coding agent branches from the default branch.** Before the change it
   would have started from a repository containing one README and no source at all, so
   Phase C2 could not have worked either. This was the sharpest reason to change it.
3. The backlog and roadmap that the orchestrator agent is told to read are still not on
   `dev`. Until pull request #1 merges, the agent will correctly report them as absent and
   fall back to issues labelled `agent-ready`. It is instructed to say so plainly rather
   than invent a roadmap. Issue #3 (FEAT-001) was written as a self-contained spec for
   exactly this reason.
4. The deterministic `ci.yml` does not exist on `dev` either, so a pull request to `dev`
   gets no automatic gate today — including this one. Merging pull request #1 fixes that
   and is worth doing before Phase C2. Pull requests #1 and #2 share no files, so they
   merge cleanly in either order.

## What this pull request adds

Additive only. No existing file is modified, renamed or deleted. `git status` on this
branch shows new files and nothing else.

- `.github/copilot-instructions.md` — repo-wide instructions for Copilot: stack,
  absolute rules, security patterns, the approval-gated categories, design and
  accessibility requirements, quality gates, scope discipline, honesty.
- `.github/agents/` — six agent definitions: `orchestrator`, `frontend-developer`,
  `backend-developer`, `security-reviewer`, `qa-engineer`, `devops-engineer`.
- `.github/workflows/daily-status-review.md` and its compiled
  `daily-status-review.lock.yml` — one read-only scheduled agentic workflow.
- `DEVELOPMENT_ROADMAP.md`, `DEVELOPMENT_STATUS.md`, `AGENT_OPERATIONS.md`.

## Verified

Run locally on 2026-11-30 against the files in this branch:

- `gh aw compile daily-status-review --validate --strict` — exit code 0,
  `1 succeeded, 0 warnings`.
- `gh aw validate daily-status-review --strict` — exit code 0,
  `1 succeeded, 0 warnings`. Per the gh-aw CLI reference this is equivalent to
  `compile --validate --no-emit --zizmor --actionlint --poutine`, so schema, strict mode,
  actionlint, zizmor and poutine all passed. gh-aw version v1.2.2. A standalone
  `actionlint` binary is not installed on this machine; the one that ran is the one gh-aw
  invokes.
- The compiled lock file records `"strict":true`, a materialised
  `"stop_time":"2026-12-30 ..."` from `stop-after: "+30d"`, `GH_AW_MAX_AI_CREDITS: "15"`,
  `GH_AW_MAX_DAILY_AI_CREDITS: "20"`, `"models":{"allowed":[],"blocked":["opus"]}` and
  `"threat_detection":{"mode":"enabled"}`.
- The GitHub MCP tool list in the lock file contains only read operations
  (`issue_read`, `list_*`, `get_*`, `search_*`). The only write capability is the
  `safeoutputs` server exposing `create_issue`.
- All six agent files parse as YAML, carry the required `description`, use only keys
  documented in the GitHub custom-agent configuration reference, and have bodies well
  under the 30,000-character limit.

## Not verified

Stated plainly, because none of it can be checked from this machine:

- **The workflow has never run.** It has been compiled and validated, not executed. No
  issue has been produced by it.
- **Copilot inference is not configured.** The lock file requires a
  `COPILOT_GITHUB_TOKEN` secret, which does not exist yet. Until the owner creates it, the
  workflow will fail at its secret-validation step. See `AGENT_OPERATIONS.md`.
- **Actual credit cost per run is unknown.** 15 credits is a cap, not a measurement.
- **Whether the Copilot coding agent picks up `.github/agents/` on this repository** has
  not been observed. It is now better supported than documentation alone: `gh` v2.106.0
  exposes `gh agent-task create --custom-agent <name>`, whose own help states the flag
  resolves `my-agent` to `my-agent.md`. So the mechanism is addressable by name. Still not
  an observation of a run on this repository.
- **The account cannot start a coding agent. This is measured, not inferred.** With the
  `copilot` scope on the token, `gh agent-task list` succeeds and returns `[]`, while
  `gh agent-task create` fails with `403 Forbidden`. Reading is permitted and creating is
  not, so it is not a scope problem. **Settings → Copilot** shows the plan as **Free**, and
  the GitHub.com cloud coding agent needs a paid plan. Phase C2 is blocked until that
  changes, and so is inference for the Phase C1 workflow, which bills the same allowance.
  See `AGENT_OPERATIONS.md` §2.4. The Discord daily report is unaffected: no AI is involved
  in it.
- **GitHub Mobile and custom agents.** The documentation lists the surfaces that honour
  `.github/agents/` and GitHub Mobile is not among them, so *choosing a custom agent* on a
  phone is unconfirmed. Mobile is documented for assigning work, watching agent sessions
  (Copilot button → "Agent sessions"), sending follow-ups, reviewing and merging. The
  mobile procedure in `AGENT_OPERATIONS.md` is written to that distinction.
- **`gh agent-task` is in preview**, by its own help text, and may change without notice.
- **Model aliases.** `models.blocked: [opus]` compiles, but model catalogues vary by
  account, so whether `opus` is the right alias for this account has not been confirmed.
  `gh aw compile --models` warns about aliases absent from the active inventory; it has not
  been run against an authenticated account.
- **No project quality gate was run**, because this branch changes no application code:
  no `src/`, no `supabase/`, no `package.json`. `npm run lint`, `npm run typecheck`,
  `npm test` and `npm run build` were **not executed** for this change.

## Blocked on the owner

The GitHub-side system cannot work until the manual steps in `AGENT_OPERATIONS.md` are
done. Most involve billing and account settings, which are not available to an agent and
were not attempted.

Done since this file was first written: the default branch is now `dev` (§2.2), and the
`agent-ready`, `agent-report` and `automation` labels exist (§2.5).

**`COPILOT_GITHUB_TOKEN` is now the one blocker** for the scheduled workflow. Note that it
is *not* needed for Phase C2 — a human assigning an issue to Copilot uses the account's own
Copilot entitlement, not an Actions secret. Still outstanding: the spending budget with
"Stop usage when budget limit is reached" ticked (§2.6), branch protection on `dev` (§2.8),
and the coding-agent firewall allowlist (§2.9).
