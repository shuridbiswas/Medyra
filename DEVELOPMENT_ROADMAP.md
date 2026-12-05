# Development roadmap — cloud autonomous development

Rewritten 2026-12-05, when the owner decided the engine. This file replaces an earlier version
that planned five phases on GitHub Copilot; that plan is retired and its code is removed. The
reasoning is in `docs/verification/SPEC_V2_GAP_AUDIT.md` §3.

## The decision

**Development continues through Claude Code, with this repository's own `medyra-*` agents and
skills. Not Copilot.**

Why: the ten agents and seventeen skills in `.claude/` are the accumulated knowledge of how to
work on Medyra safely — the RLS rules, the anonymity sweep, the honest-limits check, the seed
safety rules. Copilot cannot read them. An engine that ignores them is not cheaper, it is
different work.

Copilot was also blocked in fact: the account's plan is Free, and the GitHub.com cloud coding
agent needs a paid one (`gh agent-task create` returns `403`, while `list` succeeds).

## What makes this possible

Claude Code can run as a **cloud session**: it clones the repository, works, and pushes a branch,
with no dependence on the owner's computer being switched on. Verified 2026-12-05: this account
has one hosted cloud environment (`Default`) and it accepts `shuridbiswas/Medyra`.

The usage reserve of specification Section 4 is measurable here and nowhere else. Claude Code's
status line exposes documented `rate_limits.five_hour` and `rate_limits.seven_day` fields
(`used_percentage`, `resets_at`), which `scripts/engineering/lib/governor.ts` already consumes. A
GitHub Actions runner has no status line, which is why `autonomous-development.yml` correctly
fails closed. Whether a *cloud session* exposes it is **untested**, and that is phase P2.

## Phasing

Each phase ends in something checkable. No phase begins before the previous one is done, and
nothing is armed on a promise.

### P1 — Put the agents and skills on `dev` (blocking everything)

**Merge pull request #1.** It is the critical path and it is the owner's to merge.

A cloud session clones a branch. The `.gitignore` on `eng/autonomous-bootstrap` deliberately
versions the project engineering configuration (`!.claude/settings.json`, `!.claude/agents/`,
`!.claude/hooks/`, `!.claude/skills/medyra-*/`), and all 29 of those files are on that branch and
**not on `dev`**. So a cloud session started today gets none of them.

Merging #1 also:

- adds `.github/workflows/ci.yml`, the deterministic gate — **`dev` has none today**, so every
  pull request to it is currently ungated, migrations included;
- puts `engineering/backlog.json` and `docs/engineering/ROADMAP.md` where an orchestrator can
  read them instead of falling back to issue labels;
- brings the usage governor and its status-line capture, without which P2 cannot be run.

**Done when:** `git ls-tree origin/dev -- .claude/` lists the agents and skills, and a pull
request to `dev` shows CI checks.

### P2 — Test the telemetry once

Start **one** cloud session and check whether the governor receives fresh status-line telemetry
(`npm run usage:status`, which costs no AI). This single run decides whether a reserve can be
enforced in the cloud at all.

**Done when:** the answer is written down, either way. If telemetry is absent, the honest
positions are a manual-activation-only mode, or specification Section 4's own fallback of a
separately billed API key with a hard monetary cap. Do not proceed to P3 on a guess.

### P3 — One read-only scheduled cloud task

A single scheduled task that reads repository state, inspects failing CI, picks at most one
eligible backlog task, and writes a report. **No code changes, no pull requests.** Run it for
several days and read what it produces before giving it any write capability.

**Done when:** it has run on schedule at least three times and its reports are accurate.

### P4 — Implementation, one task at a time

Only then does a scheduled run implement a backlog task: branch, change, gates, pull request
against `dev`, stop. One task per run, one run at a time, bounded retries.

**Done when:** three consecutive runs produce pull requests that pass CI and need no correction.

### P5 — CI triage and review assistance

Investigate a failed run and propose a fix as a pull request; summarise a diff for review. Both
only after P4 is stable, and both with the same retry cap.

## Not planned

- **No automatic merging, ever.** A human merges. Nothing here may approve, merge or enable
  auto-merge.
- **No production deployment, and no migration applied to a hosted database by automation.**
- **No `ANTHROPIC_API_KEY` in this project** unless P2 fails and the owner chooses Section 4's
  metered fallback deliberately.
- **No Copilot.** Removed, not merely disabled.
- **No automated or AI moderation of member content.** Out of scope for the product, and never
  to be claimed in the UI.

## Relationship to the local system

There is one system, not two. `npm run eng -- status|report|next|cycle` is the same deterministic
orchestrator whether a person runs it on the owner's machine or a cloud session runs it. The
backlog, roadmap, approvals and governor are the same files. The only difference is where the
process happens, and therefore whether the status line is available to measure the allowance.

Owner-only files stay owner-only in both places: `engineering/{control,approvals,policy}.json`,
`.claude/settings.json`, `.claude/hooks/`. The guard hook is not to be bypassed.
