# Development roadmap — GitHub cloud orchestration

This file is the rollout plan for the **GitHub-side** autonomous development system: the
one that runs on GitHub Actions and GitHub Copilot credits, so that work can continue
while the owner computer is off.

It is **not** the product roadmap. The product roadmap is
[`docs/engineering/ROADMAP.md`](docs/engineering/ROADMAP.md) with stable epic ids, and the
task state lives in [`engineering/backlog.json`](engineering/backlog.json). Those two
files remain the single source of truth for *what Medyra builds next*. Nothing in this
file duplicates them, and the GitHub-side agents are instructed to read them rather than
invent a parallel list. If this file and the roadmap ever disagree about product scope,
the roadmap wins.

> Both of those files currently live only on the `eng/autonomous-bootstrap` branch. See
> [`DEVELOPMENT_STATUS.md`](DEVELOPMENT_STATUS.md) for why that matters.

## Why a second system at all

The existing autonomous engineering system is local: a deterministic orchestrator
(`npm run eng`), ten `medyra-*` agents and seventeen `medyra-*` skills under `.claude/`,
and a usage governor that paces the owner Claude subscription. It works, and it stays. But
it only runs while a Claude Code session is open on one machine, and `.claude/` is
git-ignored, so none of those agents or skills exist on GitHub at all.

The GitHub-side system fills exactly that gap and nothing more: scheduled, budget-capped,
human-approved work that runs in GitHub Actions on Copilot credits, reviewable and
steerable from a phone. The two systems share the roadmap and the backlog; they do not
share runtime, credentials or budget.

## Phasing

Each phase ends with something observable. A phase is not started until the previous one
has run successfully at least three times and the owner is satisfied with what it
produced. This ordering is deliberate: the cost of a misbehaving scheduled agent is paid
in credits and in review time.

### Phase C1 — Read-only daily status (this pull request)

**Shipped here.** One scheduled agentic workflow,
`.github/workflows/daily-status-review.md`, that runs on weekday mornings, reads CI runs,
open pull requests, open issues and the backlog, and writes **one issue** summarising the
state and nominating at most one candidate task.

It has no write permissions. Its only output path is `create-issue` through the gh-aw safe
outputs mechanism. It cannot edit a file, push a branch, open a pull request or comment.

Also shipped: `.github/copilot-instructions.md`, six agent definitions in
`.github/agents/`, and these three documents.

Exit criteria: three consecutive successful runs, each producing a readable issue that the
owner agrees reflects reality, with observed credit spend at or under 15 credits per run.

### Phase C2 — Issue-driven implementation, human-assigned

No new scheduled workflow. The owner assigns an existing issue to Copilot from the web or
the Agents panel, picking `frontend-developer` or `backend-developer` from the agent
dropdown. Copilot opens a draft pull request against `dev`. The deterministic CI in
`.github/workflows/ci.yml` gates it, and a human merges.

Nothing is automated in this phase. It exists to find out whether the agent definitions
produce acceptable code on this codebase before any automation acts on them.

Exit criteria: two pull requests from Copilot that pass CI and that the owner merges
without having to rewrite them.

### Phase C3 — CI failure triage

A second agentic workflow triggered on `workflow_run` completion of `ci.yml` with
conclusion `failure`. It reads the failing job log, classifies the failure, and comments
on the pull request or opens one issue. It proposes a fix in words; it does not push one.

Retry cap: a given failure is investigated at most twice, then handed to a human. The
workflow must not trigger on its own output.

Exit criteria: the triage comments are useful more often than not, and no run loop occurs.

### Phase C4 — Guarded pull requests from the scheduler

The daily workflow gains `safe-outputs.create-pull-request` with
`base-branch: dev`, `allowed-base-branches: [dev]` and `draft: true`, for tasks that pass
every eligibility condition in `.github/agents/orchestrator.md`. Still one task per run,
still a human merge, still never an approval-gated area.

Exit criteria: three such pull requests merged after human review.

### Phase C5 — Review assistance

`security-reviewer` and `qa-engineer` run on pull requests in the approval-gated
categories, as advisory reviewers that can return BLOCK. They never merge and never
approve. Their verdicts are input to the human reviewer, not a substitute for one.

### Not planned

- Any workflow that merges, approves or enables auto-merge.
- Any workflow that deploys, or that touches the Netlify production branch.
- Any workflow that runs a seed, wipe, reset or migrate script.
- Any workflow that sets `ANTHROPIC_API_KEY` or launches `claude -p`. Scheduled AI work
  runs on Copilot credits; the Claude subscription is for interactive owner sessions, and
  the usage governor exists to keep that boundary.
- Any agent-to-agent loop. Every workflow is triggered by a schedule, a human, or a
  specific GitHub event, and terminates in one artefact.

## Relationship to the local system

| | Local (`npm run eng`) | GitHub (this system) |
|---|---|---|
| Runs when | A Claude Code session is open | On a schedule, or when a human assigns work |
| AI budget | Owner Claude subscription, paced by the usage governor | GitHub Copilot AI credits, capped per run and per day |
| Agents | Ten `medyra-*` in `.claude/` (git-ignored) | Six in `.github/agents/` (committed) |
| Task source | `engineering/backlog.json` | The same file, read-only, plus `agent-ready` issues |
| Writes the backlog | Yes, it owns it | Never |
| Opens pull requests | Yes, to `dev` | From Phase C4, to `dev`, draft |
| Merges | Never | Never |

The GitHub side is deliberately the weaker of the two. It reads the backlog and does not
write it, so there is exactly one writer and no reconciliation problem.
