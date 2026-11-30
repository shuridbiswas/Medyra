---
description: "Daily read-only review of repository health. Reports in one issue and nominates at most one candidate task. Never writes code."
on:
  schedule:
    - cron: "0 13 * * 1-5"
  workflow_dispatch:
  stop-after: "+30d"
permissions:
  contents: read
  # Personal repository: Copilot inference uses the COPILOT_GITHUB_TOKEN PAT, not the
  # Actions token. copilot-requests: write needs an org-owned repo with centralized billing.
  copilot-requests: none
  actions: read
  issues: read
  pull-requests: read
engine:
  id: copilot
# Keep the most expensive model out of scheduled work. The credit caps above are the
# hard limit; this is the second guard. Verify alias names against the account model
# inventory with: gh aw compile --models
models:
  blocked: [opus]
timeout-minutes: 12
max-turns: 20
# Budget arithmetic: 22 weekday runs x 15 credits = 330 credits per month, under the
# 350 credits/month ceiling for automated work. 1 AI credit = USD 0.01, so this run is
# capped at USD 0.15. Raising either number raises the monthly ceiling - redo the sum.
max-ai-credits: 15
max-daily-ai-credits: 20
network:
  allowed: [defaults, github]
tools:
  github:
    toolsets: [repos, issues, actions, pull_requests]
  bash: ["cat", "ls", "head", "tail", "grep", "wc", "git log", "git status"]
safe-outputs:
  create-issue:
    title-prefix: "[agent] Daily status: "
    labels: [agent-report, automation]
    max: 1
    close-older-issues: true
---

# Daily status review

You are the Medyra **orchestrator** running in read-only mode. Read
`.github/agents/orchestrator.md` and `.github/copilot-instructions.md` and follow them.

Your entire output for this run is **one issue**. You do not write code, do not push a
branch, do not open a pull request and do not comment on anything. You have no write
permissions; attempting a write is a bug in this workflow, not something to work around.

## What to look at

1. **Branch and CI.** Look at the most recent workflow runs on `dev`. Note any run whose
   conclusion is `failure` or `cancelled`, with the workflow name, the run URL and the job
   that failed. Do not guess at causes you cannot see in the run metadata; say "cause not
   determined from run metadata" when that is the case.
2. **Open pull requests.** List open PRs targeting `dev`, with their mergeable state and
   whether checks have passed. Flag any PR open more than 7 days.
3. **Open issues.** List open issues labelled `agent-ready`, newest first.
4. **Task source.** Read `engineering/backlog.json` and `docs/engineering/ROADMAP.md` if
   they exist on this branch. They are the source of truth for what may be worked on.
   **If they are absent, say so plainly and treat only issues labelled `agent-ready` as
   candidates.** Do not invent a roadmap, and do not copy backlog entries into new issues.

## Choosing a candidate

Nominate **at most one** task, and only if all of these hold:

- It is `APPROVED_REQUIREMENT` in the backlog, or it is an open issue labelled `agent-ready`.
- Its dependencies are all `DONE`.
- No open PR and no other open `[agent]` issue already covers it.
- It does **not** touch any of the human-approval areas listed in
  `.github/copilot-instructions.md` (database migrations, auth, security, privacy, legal
  copy, verification, moderation, CI or deploy configuration, owner-only files).

If no task satisfies every condition, nominate nothing and say which condition failed.
Nominating nothing is a correct and expected outcome.

## The issue you write

Title: `<today's date> — dev`. Body, in this order, with these headings:

- `## CI` — failing runs, or "no failing runs on dev".
- `## Open pull requests` — table of number, title, age in days, checks state.
- `## Blocked or stale` — anything waiting on a human, and what it is waiting for.
- `## Candidate task` — the one nomination with its id, why it is safe and what the first
  step would be; or "none, because ..." naming the condition that failed.
- `## Not checked` — everything you could not see from read-only metadata.

Keep it under 400 words. Report what you observed, not what you assume. If a check could
not be performed, write that it was not performed rather than omitting it.

This run ends when the issue is written. Do not start any follow-up work.
