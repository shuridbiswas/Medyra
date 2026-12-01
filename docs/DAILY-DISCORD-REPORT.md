# Daily visual report to Discord

One dashboard image, once an evening, in a private Discord channel. It answers "what
moved today" without opening GitHub.

- Workflow: [`.github/workflows/daily-visual-report.yml`](../.github/workflows/daily-visual-report.yml)
- Script: [`scripts/generate-daily-report.py`](../scripts/generate-daily-report.py)
- Output: one 1080 × 1350 PNG, dark, Medyra burgundy, readable on a phone
- No AI is involved. No model, no API key, no credits.

## What you must do by hand

Two steps. Nothing works until both are done.

### 1. Create the Discord webhook

In Discord, on the channel you want the report in: **Edit Channel → Integrations →
Webhooks → New Webhook**. Name it something you will recognise, then **Copy Webhook URL**.

The URL is a credential. Anyone holding it can post to that channel as the webhook. Do not
paste it into an issue, a pull request, a commit, or a chat with an assistant.

### 2. Store it as an Actions secret

**Settings → Secrets and variables → Actions → New repository secret**

| | |
|---|---|
| Name | `DISCORD_WEBHOOK_DAILY` |
| Secret | the webhook URL |

It must be under **Actions**, not **Agents** — those are separate stores and this workflow
runs in Actions.

If the secret is missing, the workflow still runs and still builds the image; it just does
not send anything and says so in the log. That is deliberate: a missing webhook is not a
build failure.

### 3. The workflow must be on the default branch

A scheduled workflow only runs from the repository default branch. The default branch is
`dev`, so this file has to be merged to `dev` before any schedule fires — and before the
**Run workflow** button appears on the Actions tab.

## Checking it works

From the Actions tab: **Daily visual report → Run workflow**. A manual run is not gated on
the clock, so you get a report immediately.

From a terminal, without sending anything to Discord:

```powershell
$env:GITHUB_REPOSITORY = "shuridbiswas/Medyra"; python scripts/generate-daily-report.py
```

That writes `daily-report.png` in the working directory. With no `GITHUB_TOKEN` it reads
the API unauthenticated, which works because the repository is public but is rate limited
to 60 requests an hour. Set `GITHUB_TOKEN` to a read-only token if you hit that.

Every run also uploads the PNG as a run artifact, kept 7 days, so you can see the image
even when Discord is down.

## What each number means

The script never estimates. It counts rows returned by the GitHub API, and renders
**"Not available"** when a call fails rather than showing a zero that looks like a fact.
Pull requests are excluded from every issue count: a PR is not a task on the board.

| Panel | Definition |
|---|---|
| Done today | Issues **closed** between local midnight and local midnight, in `America/Toronto` |
| In progress | Open issues **with at least one assignee** |
| Remaining | Open issues **with no assignee** |
| Overall progress | Closed issues ÷ (closed + open). Shows "Not available" when there are no issues at all |
| Completed today | Titles of up to five issues closed today |
| Active now | Titles of up to five assigned open issues |
| Failed builds and tests | Actions runs on `dev` created today whose conclusion is `failure`, `timed_out` or `startup_failure` |
| Pull requests awaiting your approval | Open, non-draft pull requests with **no** review in state `APPROVED` |
| Blocked tasks | Open issues carrying a label whose name contains `blocked` |
| Latest successful deploy | Newest GitHub deployment with a `success` status; failing that, a `success` commit status on `dev` whose context mentions Netlify |

Two of those are worth being explicit about, because they are conventions rather than
facts GitHub records:

- **"In progress" means assigned.** GitHub has no in-progress state for an issue. If you
  start using a project board column or an `in-progress` label instead, change
  `collect()` to match, or the panel will quietly mean the wrong thing.
- **"Awaiting your approval" is not the same as "requested from you."** It counts any open
  pull request nobody has approved, including ones you opened yourself.

## Timing, and why there are two cron lines

GitHub cron is UTC only and ignores daylight saving. 21:00 in Toronto is 01:00 UTC in
summer and 02:00 UTC in winter, so the workflow fires at both and the script exits
immediately unless the local hour is 21:

```yaml
REPORT_REQUIRE_LOCAL_HOUR: ${{ github.event_name == 'schedule' && '21' || '' }}
```

So one report a day, on the correct local calendar day, across the DST boundary. The
skipped run shows in the Actions tab as a successful run that did nothing, which is how you
can tell the gate is working.

GitHub also does not promise punctual cron. A scheduled run can be delayed during busy
periods, and if it slips past 21:59 local it will skip that day rather than report the
wrong day. If that matters, widen the gate to accept 21 or 22.

## Permissions and secrets

The job is read-only: `contents`, `issues`, `pull-requests`, `actions`, `deployments` and
`statuses`, all `read`. It uses the automatic `GITHUB_TOKEN`; no personal access token is
involved. `persist-credentials: false` on checkout keeps the token out of the git config.

The script prints the class of a Discord failure and its HTTP status, never the webhook
URL. It renders issue titles and counts, and no usernames.

## Limits worth knowing

- **Typography is not on-brand.** Pillow needs a font file, and the runner has DejaVu
  Sans, not Plus Jakarta Sans or Inter. Commit a licensed TTF and name it first in
  `load_font()` to fix that.
- **Pagination is capped** at five pages of 100 for issues and pull requests. Past roughly
  500 issues the counts become a floor rather than a total. Raise `max_pages` when that
  day comes.
- **Per-pull-request review calls** mean an open-PR-heavy day costs more API requests.
  Comfortable under the authenticated 5,000/hour limit; not under the unauthenticated 60.
- **No test counts.** The dashboard reports whether CI runs failed, not how many tests
  passed, because that number is not in the API response. Showing one would mean parsing
  logs, and a parsed guess is worse than an honest absence.
- The workflow **never merges, approves or deploys**, and touches no database script.
