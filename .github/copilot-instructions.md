# Medyra — instructions for GitHub Copilot

Medyra is a professional and social network for the healthcare and social services
ecosystem. It is a long-term product, not a demo. Read `CLAUDE.md` and `AGENTS.md` in the
repository root before changing anything: they are the authoritative architecture and
convention documents, and they are longer and more specific than this file. This file
tells you what is **forbidden** and what is **required**; `CLAUDE.md` tells you how the
code is shaped.

## Stack

Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui on Base
UI primitives, Lucide icons, Supabase (auth, Postgres, storage) via `@supabase/ssr`, zod,
Vitest + Testing Library + PGlite, ESLint. Deployed on Netlify.

Server Components by default. Add `"use client"` only for interaction. This Next.js
version has breaking changes: `searchParams` is a Promise, `new Date()` in a prerendered
component fails the build, and the global `LayoutProps<"/">` helper types are used.
`AGENTS.md` points at the bundled docs under `node_modules/next/dist/docs/` — read the
relevant guide before using an unfamiliar API rather than guessing.

## Absolute rules

These are not style preferences. Breaking one is grounds for closing the pull request
without review.

1. **Never add the Supabase secret or `service_role` key** to the application, to CI, to a
   workflow, or to any config file. Only the publishable key is ever used. The three
   places that may create a Supabase client are
   `src/lib/supabase/{client,server,proxy}.ts`.
2. **Never commit a secret.** Secrets live only in git-ignored `.env.local`.
   `.env.example` is the single list of variable *names* and carries no values. If a
   feature needs a new variable, add the name to `.env.example` and say so in the PR body.
3. **Server-only variables are never prefixed `NEXT_PUBLIC_`.** Anything so prefixed is
   shipped to the browser.
4. **Never run the seed, wipe, reset or migrate scripts.** `npm run seed:*`,
   `db:reset:*`, `db:migrate` and `db:backup` touch a hosted database with a privileged
   token. They are human-only and development-project-only.
5. **Never deploy.** Not to production, not to staging. Do not change the Netlify
   production branch, the `netlify.toml` deploy contexts, or any release workflow.
6. **Never claim automated or AI moderation** in user-facing copy, documentation or a
   pull request description. It does not exist. Nor does end-to-end encryption of
   messages.
7. **Never assert legal or regulatory compliance**, and never remove the `DraftNotice`
   from the privacy, terms or guidelines pages. `POLICY_VERSION` keeps its `-draft`
   suffix until a lawyer approves it.
8. **Never add a verification badge, credential claim or accreditation wording** for
   anything without a real verification process behind it. Today only student
   verification issues a badge, through `verified_badges()`. Mentorship expertise,
   employers and professional roles are self-declared and the UI must say so.
9. **Never weaken forum anonymity.** An anonymous author has `author_id = NULL` and
   exists only in `forum_identity`, readable by that member alone. Do not add a query,
   embed, join, notification actor, export field or admin view that resolves an anonymous
   author for anyone but themself.
10. **Never edit owner-only files:** `engineering/control.json`,
    `engineering/approvals.json`, `engineering/policy.json`, `.claude/settings.json`,
    `.claude/hooks/`. Do not edit `.github/workflows/ci.yml` or any `*.lock.yml` by hand.
11. **Never target `main`.** Every pull request targets `dev`.
12. **Never merge your own work**, never enable auto-merge, and never approve a pull
    request. A human merges.

## Security patterns you must follow

- Every private page and every server action starts with a session gate from
  `src/lib/auth/session.ts`: `requireUser`, `requireMember`, `requireAdmin`,
  `requireOnboardingPending` or `requireRecentAuth`. There is no exception. The proxy in
  `src/proxy.ts` is a convenience, not the gate.
- Server actions validate **all** input with zod from the feature `schemas.ts` file
  before touching Supabase.
- The acting member id comes **only from the verified session**, never from a form field,
  an argument or a URL. Writes are scoped with `.eq("<owner column>", user.id)`. Row
  Level Security is the second layer, not the first.
- Zero affected rows is an error, never a success.
- Redirect targets go through `safeNextPath`.
- Counts are computed from rows, never stored.
- Report unexpected server failures with `reportError(operation, error)` — operation name
  and database error code only. Never member content, never a secret.
- After adding a function to the `private` schema, re-run
  `revoke execute on all functions in schema private` and re-grant only the policy
  helpers.

## Changes that require human approval before merge

Open the pull request, describe the change, and stop. Do not press for a merge. A human
reviews every pull request, and these categories additionally require explicit sign-off
from the repository owner:

- Any file under `supabase/` — migrations, RLS policies, grants, `private` schema
  functions, security-definer RPCs.
- Authentication, session handling, two-factor, `src/lib/auth/**`, `src/proxy.ts`.
- Privacy: visibility rules, export, deletion, retention, consent,
  `src/features/privacy/**`.
- Safety and moderation: `src/features/{safety,admin}/**`, reports, suspensions, audit
  logs.
- Verification: `src/features/{student-verification,verification}/**`, badges, evidence.
- Legal copy: privacy, terms, community guidelines, `src/lib/legal.ts`.
- CI, deploy and engineering configuration: `.github/**`, `netlify.toml`,
  `engineering/**`, `scripts/engineering/**`.

A migration is **never** written as an edit to an applied migration. New migrations go in
`supabase/migrations/` with a later timestamp, and `supabase/tests/*.test.ts` must be
updated so the PGlite harness still covers the new policies.

## Design and accessibility

White and rose-tinted neutrals with a maroon primary. Use the token classes defined in
`src/app/globals.css` — `text-maroon-900`, `bg-sand`, `--ink`, `--canvas`, `--surface`,
`--clay` — never raw hex in a component. Plus Jakarta Sans for headings, Inter for body.
Compose links on shadcn components with `render={<Link href="..." />}`, not `asChild`,
because these components use Base UI.

Keep copy and structured content in `src/features/<name>/content.ts`, not buried in JSX.

Accessibility is a requirement, not a nice-to-have: semantic landmarks, labelled
sections, visible focus, 4.5:1 contrast, reduced-motion support, and a keyboard path to
everything. Illustrative UI is labelled as illustrative and never presented as live
activity.

Avoid generic SaaS-landing aesthetics, heavy gradients, glassmorphism, large emojis and
stock medical imagery.

## Quality gates

Before marking a pull request ready, run all four and paste the real output in the PR
body:

```
npm run lint
npm run typecheck
npm test
npm run build
```

If a gate fails and you cannot fix it inside your scope, say which gate failed and why.
Never report a gate as passing when you did not run it, and never describe a check you
skipped as "not applicable" without saying what you skipped and why. A documentation-only
change does not need `npm test` or `npm run build`; say which gates you ran.

New non-trivial logic ships with a focused test. Tests live beside the feature
(`src/features/<name>/*.test.ts`) and database policy tests live in `supabase/tests/`.
Keep the Supabase mocks in `src/test/mocks.ts` in sync when you change a Supabase call.

## Scope discipline

One task per pull request. Keep the diff as small as the task allows. Do not refactor
code you were not asked to touch, do not add an abstraction or configuration option
nobody asked for, and do not add a dependency for a few lines of code — check whether the
repository already has a helper, component or pattern that does the job.

If the task as specified is wrong or unsafe, say so in the pull request body in a
sentence or two and implement the safest reading of it. Do not silently redefine the
task.

## Honesty

Report what you actually did. If a step was skipped, say it was skipped. If a test fails,
show the output. If you could not verify something, say it is unverified. Do not describe
intended behaviour as observed behaviour. An honest "this is blocked because X" is a
successful outcome; a confident claim that turns out to be false is not.
