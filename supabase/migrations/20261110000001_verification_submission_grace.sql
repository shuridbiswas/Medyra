-- Verification submission grace window.
--
-- Medyra policy gives a member a window, counted from when they joined, to add their verification
-- evidence. When it passes nothing is taken away: the member keeps their account, their posts and
-- every permission they had, and their profile simply stays Not Verified until they submit. The
-- window exists so the product can state a date instead of saying "soon", and so a reminder has
-- something to count towards.
--
-- Deliberately not done here: no job revokes anything when the window passes, and none should be
-- added. See docs/verification/SPEC_V2_GAP_AUDIT.md section 4.3.

alter table public.verification_policy
  add column if not exists submission_grace_days integer not null default 60;

-- A separate named constraint rather than a rewrite of verification_policy_ranges, which belongs
-- to an already-applied migration.
alter table public.verification_policy
  drop constraint if exists verification_policy_grace_range;

alter table public.verification_policy
  add constraint verification_policy_grace_range
  check (submission_grace_days between 7 and 365);

-- select and update on this table are granted at table level to authenticated (and update is
-- gated by the "policy: staff update" row policy), so the new column needs no further grant.

comment on column public.verification_policy.submission_grace_days is
  'Days from joining in which a member is asked to submit verification evidence. Advisory: nothing is revoked when it passes.';
