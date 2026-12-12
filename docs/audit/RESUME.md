# Resume checkpoint

**State (2026-12-11):** audit complete within the recorded scope. All work is committed on the local branch `eng/website-audit` in the worktree `.claude/worktrees/website-audit`, based on `bc99e00`. Nothing has been pushed, merged, deployed or applied.

## Changed files

- Fixes: `src/lib/auth/redirect.ts`, `src/features/auth/actions.ts` (F-01); `supabase/migrations/20261211000001_revoke_anon_member_functions.sql` (F-02); `src/features/verification/providers/sheerid.ts`, `src/features/verification/sso/oidc.ts` (F-03); `next.config.ts`, `ARCHITECTURE.md` (F-04); `src/lib/supabase/{session-cookie,server,proxy,client}.ts` (F-05); `scripts/seed/montreal/schema-check.test.ts` (F-06); `scripts/seed/audit.ts`, `DATABASE_AUDIT.md`, `scripts/seed/seed.test.ts` (F-07); `package.json`, `package-lock.json` (F-08); five `src/app/verification/**/page.tsx` (F-10).
- New tests: `supabase/tests/function-grants.test.ts`, `src/lib/supabase/session-cookie.test.ts`, `src/app/verification/page-language.test.ts`, plus additions to `redirect.test.ts`, `providers.test.ts`, `sso.test.ts`, `seed.test.ts`.
- Records: `docs/audit/*`.

## Remaining actions (owner)

1. Review the branch, then push it and open a PR into `dev`.
2. Done 2026-12-11: migrations `20261209000001`, `20261209000002`, `20261211000001` applied to dev and verified (V-14); DATABASE_AUDIT.md refreshed. A future production project needs the same migrations.
3. Decide what to do about the email addresses in git history (B-02).
4. Work through B-03 to B-06 when there is account access.

## Next investigation, if the audit resumes

- A nonce-based `script-src` CSP in Report-Only mode (WEB-07b).
- A live test of the second sign-in step with a real inbox (TESTING.md), then confirm a deep link survives a real emailed code.
- Re-run the audit on the wave-1 branches once they are merged.

## Commands

```
npm run lint; npm run typecheck; npm test; npm run build
npx vitest run supabase/tests/function-grants.test.ts
```
