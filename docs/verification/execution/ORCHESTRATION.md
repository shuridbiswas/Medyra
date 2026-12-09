# Verification build: how the work is split and merged

This file is the rulebook for building what the master verification spec (`MEDYRA_VERIFICATION_CLAUDE_CODE_MASTER_SPEC.md`, section 12) still lists as open. Task state is in `tasks.json`; failures and blockers go in `failures.md` and `blockers.md` in this folder.

## Roles

| Role | Does | Never does |
|---|---|---|
| Integrator (the main session) | Creates worktrees and briefs, merges branches one at a time into `eng/verification-integration`, runs the four gates after each merge, keeps `tasks.json` | Edits a writer's files while the writer is running |
| Writer | Implements one task in its own worktree and branch, writes its own tests and docs, commits, reports | Touches files outside its list, edits an applied migration, uses a migration timestamp outside its range, merges anything |
| Tester | Reads a writer's branch cold (no writer context), runs the gates, tries to break the new rules (bypass, wrong user, replay, stale state), writes missing tests on its own branch | Weakens or deletes a test to get green |
| Reviewer | Read-only pass against the spec: coverage, wording claims, secrets, grants, `private` schema revokes | Writes code |

Writers and testers are different agents for the same task. A task is done only when the tester's report is attached to `tasks.json`.

## Rules every agent follows

1. Read `CLAUDE.md` first. Its rules about badges, anonymity, the `private` schema, WHERE on updates/deletes, `h.reset()` and honest wording apply.
2. One writer per set of files. A file in another writer's list is read-only.
3. New migrations only, never edit an applied one. Use the timestamp range in your brief. After adding functions to `private`, repeat the revoke and re-grant pattern the previous migrations use.
4. Any new route handler goes in `src/lib/api-protection.test.ts`. Any new `actions.ts` calls a session gate. Admin pages call `requireAdmin()` or `requireReviewer()`.
5. No new badge wording, no claim of verification, accreditation or automation that does not exist. Registry data is "unconfirmed" until a person checks an official source; never invent an institution, domain, programme, registrar contact or licence authority fact. If you do not know a fact, record it in `blockers.md` and leave it out.
6. No service_role key, no new secret that is not listed in `.env.example`, no external call that is not behind a flag that is off by default.
7. Before reporting: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all pass on your branch. Report what you did not test.
8. Do not apply migrations to the dev project. The integrator does that after merge.
9. Commit on your branch with the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Do not push.

## Migration timestamp ranges

| Range | Owner |
|---|---|
| 20261120xxxxxx | Registry and missing organization (T03, workflow U) |
| 20261121xxxxxx | Review, more information, appeals (T08, workflows Q, R) |
| 20261122xxxxxx | Jobs, outbox, deletion, export, storage sweep (T09) |
| 20261123xxxxxx | Hardening of existing functions (T02 leftovers) |
| 20261130xxxxxx | Work email (T04, workflow C) |
| 20261131xxxxxx | Employment and roles (T06, workflows F, G, J) |
| 20261132xxxxxx | Professional registration (T07, workflows H, I) |

## Waves

- **Wave 1 (parallel):** W1-REGISTRY, W1-APPEALS, W1-JOBS, W1-HARDEN, W1-DOCS. File ownership is disjoint; only W1-HARDEN may replace existing SQL functions.
- **Wave 2 (parallel, after wave 1 is merged):** W2-WORKEMAIL, W2-EMPLOYMENT, W2-PROFESSIONAL.
- **Wave 3:** W3-TRACE (traceability, coverage, acceptance report, runbooks update), then an independent read-only security and spec review.

T10 (provider and SSO integrations) is blocked on external agreements and stays disabled; it is recorded in `blockers.md`, not built.

## Merge procedure

1. Tester report is clean.
2. `git merge --no-ff <branch>` into `eng/verification-integration`.
3. Run the four gates. If they fail, the writer of the later-merged branch fixes it.
4. Update `tasks.json` and `checkpoint.md`.
5. After a wave, the integrator applies migrations to dev with `npm run db:migrate` and opens one PR to `dev`.
