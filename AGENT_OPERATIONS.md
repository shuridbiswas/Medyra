# Agent operations

How to run, steer, pay for and stop the GitHub-side autonomous development system.

- What is being rolled out and in what order: [`DEVELOPMENT_ROADMAP.md`](DEVELOPMENT_ROADMAP.md)
- What is verified and what is not: [`DEVELOPMENT_STATUS.md`](DEVELOPMENT_STATUS.md)
- What the agents are told: [`.github/copilot-instructions.md`](.github/copilot-instructions.md)
  and [`.github/agents/`](.github/agents)

---

## 1. What exists, in one page

**Two separate systems. Both stay.**

The **local** system is the deterministic orchestrator (`npm run eng`), the ten `medyra-*`
agents and seventeen `medyra-*` skills under `.claude/`, the backlog in
`engineering/backlog.json`, the roadmap in `docs/engineering/ROADMAP.md`, and the usage
governor that paces the Claude subscription. It owns the backlog. It runs only while a
Claude Code session is open on the owner machine. `.claude/` is git-ignored, so those
agents and skills are not in the GitHub repository at all.

The **GitHub** system is what this adds: `.github/copilot-instructions.md`, six agent
definitions in `.github/agents/`, and agentic workflows in `.github/workflows/` that run
on GitHub Actions using GitHub Copilot AI credits. It **reads** the roadmap and the
backlog and never writes them, so there is exactly one writer and nothing to reconcile.

Nothing in the local system was modified. No existing workflow, script or config file was
changed. The six existing workflows (`ci.yml`, `autonomous-development.yml`,
`maintenance.yml`, `preview-validation.yml`, `dev-migration.yml`,
`production-release.yml`) are untouched.

**The Claude subscription is never used by scheduled GitHub work.** No workflow added here
sets `ANTHROPIC_API_KEY` or launches `claude -p`. Copilot credits pay for scheduled work;
the Claude subscription is for interactive owner sessions only.

---

## 2. Manual setup — only the owner can do these

**Two steps were since performed on your instruction** and are marked **DONE**: the default
branch (§2.2) and the labels (§2.5). Everything else in this section is still untouched.
Those steps need billing access or secret creation, which an agent does not have and must
not have. Until the step marked **BLOCKING** is done, the daily workflow fails at its
secret-validation step.

**Start with §2.4**, which is numbered where it is only to keep the section stable: if the
account has no Copilot coding-agent entitlement, nothing else here is worth doing. Then
work through the rest in order. Each step says where to click and how to tell it worked.

### 2.1 BLOCKING — Create `COPILOT_GITHUB_TOKEN`

gh-aw needs a token to call Copilot inference. The usual option,
`permissions: copilot-requests: write`, uses the Actions token and needs no secret — **but
the gh-aw documentation states it requires an organization-owned repository with
centralized Copilot billing and is not available in personal repositories.**
`shuridbiswas/Medyra` is a personal repository, so a personal access token is required.
The workflow sets `copilot-requests: none` to make that explicit.

1. Create a **fine-grained** personal access token. Pre-filled link from the gh-aw docs:
   `https://github.com/settings/personal-access-tokens/new?name=COPILOT_GITHUB_TOKEN&description=GitHub+Agentic+Workflows+-+Copilot+engine+authentication&user_copilot_requests=read`
   Otherwise: **github.com → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**, resource owner **your user account** (not
   an organisation), and under **Permissions → Account permissions** set **Copilot
   Requests** to **Read**.
   A classic PAT does not work. An OAuth token (prefix `gho_`) is rejected. The token owner
   needs an active Copilot licence.
2. Store it as an **Actions** secret, because the agentic workflow runs in GitHub Actions:
   **repository → Settings → Secrets and variables → Actions → New repository secret**,
   name exactly `COPILOT_GITHUB_TOKEN`.
   Or, with the CLI: `gh aw secrets set COPILOT_GITHUB_TOKEN --value "<token>"`.
3. Set an expiry you will actually renew, and put the date in your calendar. When it
   expires the workflow fails at the validation step with a clear message, which is the
   right failure mode.

**Do not** confuse this with **Settings → Secrets and variables → Agents**, which is a
different store used by the Copilot coding agent environment. Copilot cannot read Actions
secrets, and Actions cannot read Agents secrets. This token goes in **Actions**.

### 2.2 DONE — The default branch is `dev`

A scheduled workflow runs **only from the repository default branch**, and it has to be
there to appear in the Actions UI for manual dispatch.

**Changed on 2026-11-30: the default branch is now `dev`** (it was `main`). So merging this
pull request into `dev` is what arms the daily schedule — nothing further is needed.

An earlier draft of this file told you to merge `dev` into `main` instead. That was wrong,
and it is worth recording why: **`main` and `dev` have no common ancestor.**
`GET /repos/<owner>/<repo>/compare/main...dev` returns HTTP 404 "No common ancestor". `main`
was a two-commit placeholder containing only `README.md`; the real application has always
lived on `dev`. A normal merge between them is impossible, and forcing one with
`--allow-unrelated-histories` would have produced a mess. Changing the default branch was
the correct fix.

The same fact matters for the Copilot coding agent, which branches from the default branch:
before this change it would have started from a repository containing one README and no
source at all.

**Consequence to decide on.** Because `dev` is now the default, merging this pull request
starts the weekday schedule immediately. Without the §2.1 token every run fails at secret
validation, so you would get a failed-run notification each weekday. Pick one: create the
token before merging; or merge and disable the workflow in the **Actions** tab until the
token exists. The `stop-after` guard expires the workflow on 2026-12-30 either way, so it
cannot fail indefinitely.

You can also exercise everything by hand first: see §5.

### 2.3 Merge the engineering branch, so there is a task source and a CI gate

`origin/dev` has no `.github/`, no `engineering/`, no `scripts/engineering/` and no
`docs/engineering/`. They exist only on `eng/autonomous-bootstrap`.

Two things follow. The orchestrator agent has no backlog or roadmap to read on `dev` and
will correctly report them as missing. And `ci.yml` is not on `dev`, so a pull request to
`dev` gets no automatic gate — including this one.

**Pull request #1 (`eng/autonomous-bootstrap` → `dev`, 98 files) already does this** and
was MERGEABLE / CLEAN when last checked. Merging it gives `dev` the backlog, the roadmap
and `ci.yml`. Worth doing before Phase C2. Until then the system still works, just with
issues labelled `agent-ready` as its only task source.

Pull requests #1 and #2 share no files — the two changed-file lists were compared and the
overlap is empty — so they merge cleanly in either order.

### 2.4 BLOCKING — The account cannot run a coding agent yet

**This blocks Phase C2 outright.** Measured on 2026-12-01, with the `copilot` scope on the
token (`gh auth refresh -h github.com -s copilot`):

| Command | Result |
|---|---|
| `gh agent-task list` | exit 0, returns `[]` — reading sessions works |
| `gh agent-task create --base dev --custom-agent frontend-developer --from-file <brief>` | **`failed to create job: 403 Forbidden`** |

Reading is allowed and creating is not, so this is not a token-scope problem.
**Settings → Copilot** shows the plan badge as **Free**, and a paid plan — Pro, Pro+,
Business or Enterprise — is required for the GitHub.com cloud coding agent. A second
possible cause is the coding agent not being enabled for this repository under
**Settings → Copilot**; both are worth checking, but the Free badge is the likely one.

Until that changes: Phase C2 cannot start, no issue can be assigned to Copilot, and the
Phase C1 workflow in this pull request cannot do inference either, since it bills the same
Copilot allowance. The Discord daily report (`docs/DAILY-DISCORD-REPORT.md`) is unaffected
— it uses no AI at all.

The same page carries **Cloud Sandbox paid usage**, which was **Disabled**. That is the
environment the coding agent runs in. If you enable it, set a spending budget on that page
in the same visit (§2.6); without one there is no ceiling.

If you belong to an organisation that applies Copilot policies, an org owner can block
specific repositories, and the relevant enterprise control sits under **enterprise
Settings → AI controls → Copilot → Features & clients**. The exact enable procedure for a
personal repository is not stated on the documentation page that covers it (the page
returns 404 as of 2026-11-30), so treat this step as "verify in the UI", not as a recipe.

### 2.5 DONE — The labels the agents rely on

All three were created on 2026-11-30 and need no action. They are listed here so you know
what they mean (**Issues → Labels** to change them):

| Label | Used for |
|---|---|
| `agent-ready` | You have approved this issue for agent work. The orchestrator will only consider issues carrying it. |
| `agent-report` | Applied automatically to the daily status issue. |
| `automation` | Applied automatically. Useful for filtering and for muting notifications. |

`agent-ready` is your main steering lever. An issue without it is invisible to the
orchestrator.

### 2.6 Set spending controls that actually enforce

Prompt text does not limit spending. Two layers do.

**Layer 1 — in the workflow (already committed).** `max-ai-credits: 15` per run,
`max-daily-ai-credits: 20`, `timeout-minutes: 12`, `max-turns: 20`,
`models.blocked: [opus]`, and `stop-after: "+30d"` on the schedule. The arithmetic:
22 weekday runs × 15 credits = 330 credits/month, under the 350 credits/month ceiling. One
AI credit is USD 0.01, so a run is capped at USD 0.15 and the month at about USD 3.30. If
you raise either number, redo that sum.

**Layer 2 — a GitHub budget, which is the real backstop.**
**github.com → Settings → Billing and licensing → Budgets and alerts → New budget**.

- Budget type: a **SKU-level** budget for the Copilot cloud agent or Copilot AI credits,
  or a **Bundled AI credits** budget. A **Product-level** budget covers GitHub Actions.
- Scope: for a personal account, the whole account or a single repository. Scope it to
  `Medyra` if you want this repository ringfenced.
- **Tick "Stop usage when budget limit is reached".** Without it a budget only sends email
  at 75%, 90% and 100% and usage carries on. User-level budgets always hard-stop.
- Suggested starting point: a Copilot budget of **USD 4.00** per month for this repository,
  which is above the 330-credit plan and below anything that could surprise you. Plus a
  GitHub Actions product budget of whatever overage you are willing to pay — the Actions
  minutes and the cloud sandbox draw on a separate allowance from AI credits.
- To refuse all AI-credit overage outright: a Bundled AI credits budget set to **USD 0**
  with stop-usage enabled. Inline completions stay unlimited at zero.

Two cautions from the GitHub documentation. A budget only applies to metered usage from the
date you create it, so the first cycle can still overrun. And overlapping product and
SKU budgets can block usage in ways you did not intend — start with one.

Your plan allowance matters for calibration: Copilot Pro includes 1,500 AI credits a
month, Pro+ 7,000. A 350-credit ceiling for automated work sits inside the Pro allowance,
so the budget is there to catch a mistake, not to pay a bill.

**Not confirmed:** the dedicated GitHub Actions *spending limit* page for a personal
account returns 404 as of 2026-11-30, so the exact path and whether the default is a USD 0
hard stop were not verified. Check **Settings → Billing and licensing** in the UI and do
not assume you are protected until you have seen the control.

### 2.7 Limit concurrency

Already handled in the workflow: gh-aw compiles a concurrency group
(`gh-aw-${{ github.workflow }}`) with cancel-in-progress off, and the engine-level default
group allows one agent job per engine across all agentic workflows. So two agentic runs
cannot execute at once.

The Copilot coding agent works one task and one branch at a time per session. If you want
to be certain you are never paying for two sessions, assign one issue at a time and wait
for its pull request.

### 2.8 Protect the branches

**Settings → Rules → Rulesets** (or Branches → branch protection):

- On `dev`, now the default branch and the one that matters: require a pull request,
  require review, and require status checks once `ci.yml` is on `dev`. Do not grant any
  bypass to Copilot. **Do not enable auto-merge.** No agent here may merge.
- `main` is a two-commit placeholder holding only `README.md`, with no shared history with
  `dev` (see §2.2). Nothing in this system targets it. Protecting it costs nothing, but it
  is no longer the branch to worry about. Decide separately whether to keep it at all —
  that is a repository-hygiene question, not an automation one.
- Leave **Settings → Actions → General → Allow GitHub Actions to create and approve pull
  requests** **off** for now. Phase C1 only creates issues and does not need it. You will
  need to revisit it at Phase C4, when the scheduler starts opening pull requests. The
  gh-aw documentation does not name this setting, but if pull request creation is blocked
  the safe output falls back to opening an issue instead, so the failure is visible rather
  than silent.
- Never grant a ruleset bypass to Copilot.

### 2.9 Restrict the coding agent internet access

**Repository → Settings → Copilot → Internet access** (the "Copilot in the cloud"
section). Keep the firewall **enabled** and keep the recommended allowlist. Add a domain
only when a task genuinely needs it. The firewall covers the agent shell tool; it does not
cover MCP servers or setup steps, so it is a boundary, not a guarantee. Blocked requests
surface as a warning on the pull request.

The agentic workflow has its own, separate network restriction already committed:
`network: { allowed: [defaults, github] }`.

### 2.10 Credentials the agents must never have

For the avoidance of doubt, and because this is a standing project rule rather than a
preference:

- **The Supabase secret / `service_role` key is never added** to the application, to
  Actions secrets, to Agents secrets, to a workflow, or to any config file. Not for an
  agent, not for CI, not temporarily. Only the publishable key is ever used.
- No agent gets production credentials of any kind. If a task ever needs database access,
  it uses the development Supabase project with the publishable key.
- The seed, wipe, reset and migrate scripts stay human-only and development-only. No
  workflow added here calls them.
- Do not put `ANTHROPIC_API_KEY` in this repository. Scheduled AI work runs on Copilot
  credits by design.

### 2.11 Optional — the CLI, if you want to change a workflow yourself

```powershell
winget install --id GitHub.cli
```

```powershell
gh extension install github/gh-aw
```

Do not pin a gh-aw version between 0.83.3 and 0.85.4; those were retired for a security
advisory (GHSA-8h78-hpm7-29gg). This repository was compiled with v1.2.2.

### 2.12 Watching a coding agent from the terminal

`gh` ships `gh agent-task` (aliases `gh agent`, `gh agents`). It is **in preview and
subject to change without notice**, so do not build a routine on it you would mind
rewriting. Verified present in gh v2.106.0.

```powershell
& "$env:ProgramFiles\GitHub CLI\gh.exe" agent-task list
```

```powershell
& "$env:ProgramFiles\GitHub CLI\gh.exe" agent-task view 3 --follow
```

`--follow` streams the session log into your terminal as the agent works; `--log` prints it
without following, `--web` opens it in a browser, and `--json` makes it scriptable. A task
is addressed by pull request number, session id, or session URL.

Starting a task this way lets you name the agent and the base branch explicitly, rather
than relying on a dropdown being present:

```powershell
& "$env:ProgramFiles\GitHub CLI\gh.exe" agent-task create --base dev --custom-agent frontend-developer --from-file task.md
```

`--custom-agent` takes the file name without its extension, so `frontend-developer`
resolves to `.github/agents/frontend-developer.md`. This is the clearest confirmation that
the six agent definitions in this pull request are addressable rather than merely
documented.

**Known state on this machine:** `gh agent-task list` succeeds and returns `[]`, but
`gh agent-task create` fails with `403 Forbidden`, so no session can be started on this
account today. See §2.4 — the plan is Free, and the cloud coding agent needs a paid one.
Add the scope with `gh auth refresh -h github.com -s copilot` if `list` itself is refused.

---

## 3. The daily status workflow

`.github/workflows/daily-status-review.md` is the source. `daily-status-review.lock.yml`
beside it is **generated** — never hand-edit it.

Runs weekdays at 13:00 UTC, plus manual dispatch. It reads CI runs, open pull requests,
open issues, and the backlog and roadmap if present, and writes **one issue** titled
`[agent] Daily status: <date> — dev`.

What it cannot do, enforced by the compiled workflow rather than by its prompt:

- No write permissions. `contents: read`, `actions: read`, `issues: read`,
  `pull-requests: read`.
- The GitHub tool list in the lock file contains only read operations. The only write path
  is the `safeoutputs` server exposing `create_issue`, which a separate job applies. The
  agent itself never holds a write token.
- It cannot edit a file, push a branch, open a pull request or comment.
- It stops: 12-minute timeout, 20 turns, 15 AI credits, 20 credits a day, and the whole
  schedule expires 30 days after compilation via `stop-after: "+30d"`.

**`stop-after` is a dead-man switch, and it is deliberate.** Thirty days after the lock
file was compiled the schedule stops firing. To extend it, edit the `.md`, recompile, and
commit both files. An automation nobody is maintaining turns itself off instead of running
unattended forever.

It is triggered only by a schedule or by a human, and its single output is an issue. No
workflow in this repository is triggered by issue creation, so it cannot trigger itself.
Keep that true: if you ever add a workflow that triggers on `issues`, exclude the
`automation` label from it.

### Changing it

```powershell
gh aw compile daily-status-review --validate --strict
```

```powershell
gh aw validate daily-status-review --strict
```

Commit the `.md` **and** the `.lock.yml` together. Editing only the Markdown body does not
need a recompile, but any frontmatter change does, and a stale lock file is what actually
runs.

---

## 4. Running Medyra work from a phone

All of this is GitHub-native: the GitHub Mobile app, or github.com in a mobile browser.

### Give an agent a task

1. Open or find the issue. Write the task as acceptance criteria, not as a wish: what
   should be true when it is done, and which files you expect to change.
2. Add the **`agent-ready`** label. Without it the orchestrator ignores the issue.
3. Assign it to **Copilot**, and where the interface offers an agent dropdown, pick
   `frontend-developer`, `backend-developer`, `qa-engineer` or `devops-engineer`.
4. Copilot opens a draft pull request against `dev` and works there.

A caution worth having, narrowed to what is actually unconfirmed: the GitHub documentation
lists the surfaces that honour `.github/agents/`, and **GitHub Mobile is not among them**.
That is about *choosing a custom agent*, not about Mobile generally — Mobile is documented
for assigning work, watching sessions, commenting, reviewing and merging (see "Check
progress" below). If the agent dropdown is not available on your phone, you have three
ways out: assign the issue to Copilot without choosing an agent, and it will still read
`.github/copilot-instructions.md`; pick the agent from github.com in a mobile browser; or
start the task from a terminal with `gh agent-task create --custom-agent <name>` (§2.12),
which names the agent explicitly. Copilot notes in the pull request description which
custom agent it used, so you can check afterwards which one you got.

### Check progress

There are four views, and they answer different questions.

- **What it is thinking:** the agents panel (reachable from any page on GitHub), the
  repository's **Agents** tab, or github.com/copilot. Open a session to get the log and
  overview — GitHub documents it as showing Copilot's internal reasoning and the tools it
  used, plus token usage and session length, updating as the agent works. Cloud sessions
  are shared by default, so they appear under "All sessions" for anyone with repository
  access.
- **What it actually wrote:** the pull request. Commits are authored by Copilot with you as
  co-author, are signed and show as Verified, and **each commit message links back to the
  session log**. Copilot keeps the pull request title and body up to date as it goes, so
  the body is a running summary rather than a stale first draft. Read the diff; the log
  explains the diff but is not evidence about it.
- **On your phone:** tap **Copilot** in the bottom-right of GitHub Mobile and sessions are
  listed under "Agent sessions". You can open one to check progress and send a follow-up to
  redirect it.
- **In a terminal:** `gh agent-task view <pr> --follow` streams the log (§2.12).

To steer a run that is going wrong, either type into the prompt box below the session log —
it takes effect after the current tool call finishes — or comment `@copilot` on the pull
request, which it obeys only from people with write access. Batch review comments with
**Start a review** so it acts on them together. **Every steering message costs credits**, so
one clear instruction beats five small ones.

The daily status issue is a separate thing entirely: one issue a day, labelled
`agent-report`, written by the gh-aw workflow in Actions, not by a Copilot session. It has
no session log — you read its Actions run instead.

### Inspect a failed build

1. Pull request → **Checks**, or the **Actions** tab → the failing run.
2. Open the failing job and read the step log. The job names in `ci.yml` are explicit
   ("lint, typecheck, tests, policy gates", "production build", "dependency advisories"),
   so the name usually tells you which gate broke.
3. To have an agent look at it, comment on the pull request describing the failure and
   mention Copilot, or open an issue, label it `agent-ready`, and assign it with the
   `devops-engineer` agent.

Remember the retry cap: a given failure gets two attempts, then it comes back to you. If
you see a third attempt at the same failure, something is wrong with the configuration and
you should stop the session.

### Request a revision

Review the pull request on your phone and leave normal review comments, or a single
comment summarising what to change, then ask Copilot to address them. Be specific about
which comment to act on. Vague feedback produces a vague revision and costs another run.

### Approve and merge

**A human merges. Always.** No agent here may merge, approve or enable auto-merge.

Before you merge, check:

- CI is green, and the pull request targets **`dev`**, never `main`.
- The pull request body contains the **real** output of `npm run lint`, `npm run typecheck`,
  `npm test` and `npm run build` — or an explicit statement of which gates were not run
  and why. A claim with no output is not evidence.
- No secret, key or token appears in the diff. No `NEXT_PUBLIC_` prefix on anything
  server-only.
- If the diff touches `supabase/`, `src/lib/auth/`, `src/proxy.ts`, privacy, safety,
  admin, verification or legal copy, it needs **your explicit sign-off** and is worth
  reading on a real screen rather than a phone. Those categories are listed in
  `.github/copilot-instructions.md`.
- No user-facing copy claims automated or AI moderation, end-to-end encryption,
  verification where none exists, or legal compliance.

Then **Merge pull request** from the mobile app. Squash is fine.

### Stop everything

- **One session:** Agents tab → the session → **Stop session**. Commits already pushed
  stay; the branch and pull request remain for you to keep or delete.
- **One scheduled workflow:** Actions tab → the workflow → **Disable workflow**. It stops
  firing immediately and needs no commit.
- **All Actions:** **Settings → Actions → General → Disable actions**.
- **Spending:** set the budget to USD 0 with stop-usage enabled, as in §2.6. This is the
  only one of these that cannot be undone by an agent.
- **Nothing to undo locally.** The local `npm run eng` system is independent of all of the
  above and is unaffected.

---

## 5. Exercising it before you merge

Until this pull request lands on `dev` the schedule will not fire and the manual-dispatch
button will not appear, because the workflow is not yet on the default branch. You can
still check the parts that matter:

- **The agent definitions and instructions work from any branch.** Assign an issue to
  Copilot and point the task at this branch; `.github/agents/` and
  `.github/copilot-instructions.md` are read from the branch the agent works on.
- **The workflow compiles.** `gh aw validate daily-status-review --strict` locally, which
  is what was run to validate this pull request.
- **Dry run the logic yourself.** The workflow body in
  `.github/workflows/daily-status-review.md` is plain Markdown. Reading it tells you
  exactly what the daily issue will contain.

---

## 6. Expanding past the daily review

Do not add Phases C3 to C5 at once. One workflow at a time, validated, observed for a few
runs, then the next. Each new workflow must have, before it is committed:

1. An explicit termination condition — `timeout-minutes`, `max-turns`, `max-ai-credits`
   and, for anything scheduled, `stop-after`.
2. Credit caps whose arithmetic fits inside the monthly ceiling. Write the sum in a
   comment, as the daily workflow does, so the next person can check it.
3. A trigger that is a schedule, a human action or a specific GitHub event — never its own
   output, and never another agentic workflow output.
4. Read-only permissions plus a `safe-outputs` write path. Never a write token on the
   agent job.
5. A retry cap where it reacts to a failure.
6. `gh aw compile --validate --strict` and `gh aw validate --strict` both clean, with the
   output pasted in the pull request.
7. Both the `.md` and the `.lock.yml` committed.

And the standing rules, which no phase relaxes: target `dev`, never merge, never deploy,
never run a database script, never add the Supabase secret or `service_role` key, never
set `ANTHROPIC_API_KEY`, never claim automated moderation or legal compliance.
