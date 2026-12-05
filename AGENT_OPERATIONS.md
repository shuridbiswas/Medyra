# Agent operations

How Medyra's autonomous development is operated, what the owner must set up by hand, and how to
run it from a phone.

Rewritten 2026-12-05. An earlier version of this file documented a GitHub Copilot setup
(`COPILOT_GITHUB_TOKEN`, `gh agent-task`, a `gh-aw` workflow, a coding-agent firewall
allowlist). The owner decided against Copilot, that layer has been removed from the repository,
and this file now describes the Claude Code path. Reasoning: `docs/verification/SPEC_V2_GAP_AUDIT.md`
§3. Plan: `DEVELOPMENT_ROADMAP.md`.

---

## 1. What exists, in one page

| Piece | Where | State |
|---|---|---|
| Ten `medyra-*` agents, seventeen `medyra-*` skills, guard hook | `.claude/` | on `eng/autonomous-bootstrap`, **not yet on `dev`** |
| Deterministic orchestrator | `scripts/engineering/`, `npm run eng` | same branch |
| Backlog, approvals, policy, control | `engineering/` | same branch |
| Usage governor | `scripts/engineering/lib/governor.ts` | same branch |
| Deterministic CI gate | `.github/workflows/ci.yml` | same branch — **`dev` has no CI today** |
| Daily Discord report | `.github/workflows/daily-visual-report.yml` | **on `dev`, scheduled, working.** No AI involved |
| Scheduled AI task | — | **none exists.** Deliberately not armed |

Everything in the first six rows arrives on `dev` when pull request #1 merges. That is step one of
everything below.

**There is one system, not two.** A cloud session runs the same `npm run eng` orchestrator against
the same backlog as a person on the owner's machine. Only the location differs — and with it,
whether the usage governor can read the status line.

---

## 2. Manual setup — only the owner can do these

### 2.1 BLOCKING — Merge pull request #1

Nothing else is worth doing first. A cloud session clones a branch, and `dev` does not carry the
agents or the skills, so a session started today runs with none of the knowledge they encode. It
also has no CI gate to catch what the session gets wrong.

Pull request #1 was `MERGEABLE` / `CLEAN` on 2026-12-05: 98 files.

It has not been reviewed file by file. Read at least `.claude/settings.json`,
`.claude/hooks/pre-tool-guard.mjs` and `engineering/policy.json` before merging, since those three
decide what every later run is allowed to do.

### 2.2 DONE — The default branch is `dev`

Changed 2026-11-30. It matters because a scheduled workflow only runs from the default branch, and
because `main` and `dev` have **no common ancestor** (the compare API returns 404), so no ordinary
merge between them is possible. `main` holds only a README.

### 2.3 DONE — The labels

`agent-ready`, `agent-report` and `automation` exist. An orchestrator ignores an issue without
`agent-ready`.

### 2.4 Protect `dev`

Not yet done. Require a pull request, require the `ci.yml` checks once #1 has merged, and forbid
force-pushes. Without this, nothing technically stops an automated run from pushing straight to
`dev`; the instructions say not to, but instructions are not a control.

### 2.5 The allowance, and what actually enforces it

This is the honest picture, and it is narrower than it looks.

- **What enforces:** `engineering/policy.json` through the usage governor — 25% of the weekly
  subscription allowance and 10% of each five-hour allowance, paced by day, **failing closed**
  without fresh telemetry. Specification Section 4 asks for a 40% reserve; the governor's existing
  25%/10% is stricter, so it already satisfies that and should not be loosened to match.
- **What the telemetry is:** Claude Code's status line, fields `rate_limits.five_hour` and
  `rate_limits.seven_day` (`used_percentage` 0–100, `resets_at` epoch seconds), captured by
  `scripts/engineering/usage/statusline-capture.mjs`. `npm run usage:status` shows the state and
  costs no AI.
- **What does not work:** a GitHub Actions runner has no status line, so
  `autonomous-development.yml` fails closed with a `TELEMETRY` code. That is correct behaviour.
- **What is unknown:** whether a **cloud session** exposes the status line to the capture script.
  **Untested.** This is the one experiment to run (P2 in the roadmap), and no schedule should be
  armed before its answer is written down.
- **What GitHub bills:** only Actions minutes, for `ci.yml` and the Discord report. The repository
  is public, so those are free. There is no Copilot spend any more, and GitHub spending limits are
  no longer part of this system.

Never bypass the governor, never launch `claude -p` from an agent, never set `ANTHROPIC_API_KEY`,
and never commit `engineering/.local/` (personal usage figures).

### 2.6 Keep concurrency at one

One task at a time, one session at a time, per set of files. Two sessions editing the same files
will overwrite each other, and the orchestrator's file-scope claims are what prevent it. Bounded
retries: a reproducible failure gets two attempts, then it is marked blocked and left for a human.

### 2.7 Credentials an agent must never have

- The Supabase **secret / service_role key**. It belongs in no code, no CI, no config, no chat.
- Production database credentials of any kind.
- Anything that can deploy to production.

Agents get the development project only. The seed, wipe, reset and migrate scripts are
**human-only** and locked to the dev project by `SEED_ALLOWED_PROJECT_REF`; see `SEEDING.md`.

---

## 3. Before you arm any schedule

In order, and the order is the point:

1. Merge #1 (§2.1).
2. Run P2 (§2.5): one cloud session, check `npm run usage:status`, write the answer down.
3. Arm a **read-only** scheduled task first — read state, inspect CI, pick at most one eligible
   task, write a report, change nothing. Let it run several days and read what it produces.
4. Only then let a run open a pull request.

Specification Section 3's own rule: do not claim autonomous operation until a scheduled run has
actually been tested. Nothing in this repository currently claims it, and nothing should until
step 3 has produced accurate reports.

---

## 4. Running Medyra work from a phone

Most of this is GitHub-native — the GitHub Mobile app, or github.com in a mobile browser — because
GitHub is where the durable record lives: branches, pull requests, CI, issues.

Cloud sessions themselves are started and watched in the Claude app. The exact mobile interface
for that is **not documented here, because it was not verified**; what is verified is that this
account can start a cloud session on this repository, and that its work arrives in GitHub as a
branch and a pull request. Treat GitHub as the surface you can rely on from a phone.

### Give it a task

1. Open or create the issue. Write it as **acceptance criteria**, not a wish: what should be true
   when it is done, and which files you expect to change.
2. Add **`agent-ready`**. Without it an orchestrator ignores the issue.
3. Once the backlog is on `dev` (§2.1), prefer adding the task to `engineering/backlog.json` with
   its file scope and required gates — that is what the orchestrator actually reads, and the file
   scope is what stops two runs colliding.

A vague task produces a vague change and costs another run. One clear instruction beats five
small ones.

### Check progress

Two views, answering different questions.

- **What it wrote:** the pull request. This is the evidence. Read the diff; a log explains a diff
  but is not evidence about it.
- **What it did:** the session in the Claude app, and the Actions run for anything scheduled.

The daily Discord report is a separate thing: deterministic Python, no AI, posted on a schedule.
If it stops, read its Actions run — there is no session behind it.

### Inspect a failed build

1. Pull request → **Checks**, or the **Actions** tab → the failing run.
2. Open the failing job and read the step log. Once #1 has merged, `ci.yml`'s job names are
   explicit ("lint, typecheck, tests, policy gates", "production build", "dependency advisories"),
   so the name usually tells you which gate broke.
3. To have it looked at, describe the failure in the issue or pull request. Remember the retry
   cap: two attempts at the same failure, then it comes back to you. A third attempt means the
   configuration is wrong — stop the run.

### Request a revision

Leave normal review comments, or one comment summarising what to change, and say which comment to
act on. Batch them with **Start a review** so they are addressed together.

### Approve and merge

**A human merges. Always.** Nothing automated here may merge, approve or enable auto-merge.

Before merging, check:

- CI is green, and the pull request targets **`dev`**, never `main`.
- The body contains the **real** output of `npm run lint`, `npm run typecheck`, `npm test` and
  `npm run build` — or an explicit statement of which gates were not run and why. A claim with no
  output is not evidence.
- No secret, key or token in the diff. Nothing server-only carries a `NEXT_PUBLIC_` prefix.
- **Your explicit sign-off, read on a real screen rather than a phone**, if the diff touches
  `supabase/`, `src/lib/auth/`, `src/proxy.ts`, privacy, safety, admin, verification or legal
  copy. These categories are defined in `CLAUDE.md`.
- No user-facing copy claims automated or AI moderation, end-to-end encryption, verification where
  none exists, or legal compliance.
- A **database migration is never auto-merged** and never applied to a hosted database by
  automation.

### Stop everything

- **One session:** stop it in the Claude app. Commits already pushed stay; the branch and pull
  request remain for you to keep or delete.
- **One scheduled workflow:** Actions tab → the workflow → **Disable workflow**. It stops firing
  immediately and needs no commit.
- **All Actions:** **Settings → Actions → General → Disable actions**.
- **All AI runs:** in `engineering/control.json`, set `"paused": true`, or clear
  `autonomy.executionEnabled` and `autonomy.scheduleEnabled` (all three already ship off). This is
  the one control an agent cannot undo: the file is owner-only and the guard hook protects it.
- **Nothing to undo locally.** `npm run eng` is driven by a person and does nothing on its own.
