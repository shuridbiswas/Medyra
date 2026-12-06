-- Only offer a verification method the institution actually has a procedure for, and enforce it
-- where it cannot be bypassed.
--
-- Background. The member-facing picker already hid ISSUER_BACKED_DOCUMENT_SHARE and
-- REGISTRAR_CONFIRMATION at institutions with no row in institution_verification_methods, but
-- start_student_verification never read that table: it checked only that the method was one of the
-- three requestable names. The filter was therefore presentation, not a rule. A forged form could
-- open a REGISTRAR_CONFIRMATION request at, say, Dawson College, which publishes no such procedure,
-- and the request would sit in the reviewer queue naming a route that does not exist.
--
-- Walking the flow in the running app on 2026-12-06 also showed the narrower version of the same
-- problem: an 'unverified' method was still offered. After 20261111000001 downgraded Universite de
-- Montreal's REGISTRAR_CONFIRMATION, that method has no source_url, so there is no page to send a
-- member to and no procedure to name, yet it stayed in the picker.
--
-- The rule, mirrored in isRequestableMethod() in src/features/student-verification/machine.ts:
--
--   OFFICIAL_ATTESTATION_REVIEW  always requestable. It names no institutional procedure: the
--                                member obtains an official document however the school offers one
--                                and a Medyra reviewer validates it. This is what keeps the
--                                fifteen unresearched institutions verifiable.
--   ISSUER_BACKED_DOCUMENT_SHARE requestable where a row exists with status 'documented' or
--   REGISTRAR_CONFIRMATION       'requires_permission'. 'requires_permission' means the procedure
--                                exists but Medyra has no agreement for automated receipt, which
--                                still leaves the member-initiated route, so it stays available.
--                                'unverified' means no known procedure, and is refused.
--
-- No credential is issued, revoked or changed here. Open requests are untouched: this gates the
-- creation of new ones only, so nothing a member has already submitted is invalidated.

create or replace function public.start_student_verification(
  p_institution uuid, p_program uuid, p_claim text, p_method text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  inst public.academic_institutions;
  new_id uuid;
begin
  if me is null or not private.is_member() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_claim not in ('CURRENT_STUDENT', 'CURRENT_PROGRAM_STUDENT') then
    raise exception 'Unknown credential type.' using errcode = 'check_violation';
  end if;
  -- Federated login and school-email-only are not requestable methods.
  if p_method not in ('ISSUER_BACKED_DOCUMENT_SHARE', 'OFFICIAL_ATTESTATION_REVIEW', 'REGISTRAR_CONFIRMATION') then
    raise exception 'That verification method is not available.' using errcode = 'check_violation';
  end if;
  select * into inst from public.academic_institutions where id = p_institution and active;
  if not found then
    raise exception 'Unknown institution.' using errcode = 'no_data_found';
  end if;
  -- A method that names an institutional procedure needs the registry to record one.
  if p_method <> 'OFFICIAL_ATTESTATION_REVIEW' and not exists (
    select 1 from public.institution_verification_methods m
    where m.institution_id = p_institution
      and m.method = p_method
      and m.status in ('documented', 'requires_permission')
  ) then
    raise exception 'That verification method is not available for this institution.'
      using errcode = 'check_violation';
  end if;
  if p_claim = 'CURRENT_PROGRAM_STUDENT' then
    if not exists (
      select 1 from public.academic_programs g
      where g.id = p_program and g.institution_id = p_institution and g.active and g.source_reviewed_at is not null
    ) then
      raise exception 'Choose a program from the institution''s list.' using errcode = 'check_violation';
    end if;
  elsif p_program is not null then
    raise exception 'A program can only be requested with a program credential.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.student_verification_requests
        where user_id = me and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have started several requests today. Please try again tomorrow.' using errcode = 'check_violation';
  end if;
  insert into public.student_verification_requests (user_id, institution_id, requested_program_id, requested_claim_type, method)
    values (me, p_institution, p_program, p_claim, p_method)
    returning id into new_id;
  insert into public.verification_review_events (request_id, actor_id, from_status, to_status, event)
    values (new_id, me, null, 'DRAFT', 'created');
  return new_id;
exception when unique_violation then
  raise exception 'You already have an open request for this.' using errcode = 'check_violation';
end;
$$;

comment on function public.start_student_verification(uuid, uuid, text, text) is
  'Opens a student verification request. Refuses a method the institution has no recorded procedure for; OFFICIAL_ATTESTATION_REVIEW needs none. Mirrored by isRequestableMethod() in the application.';

-- CREATE OR REPLACE keeps the function's existing privileges, so this is a no-op in practice. It is
-- re-asserted because a silent ACL reset on a security definer function would be a privilege
-- regression, and this is cheap to state.
revoke execute on function public.start_student_verification(uuid, uuid, text, text) from public, anon;
grant execute on function public.start_student_verification(uuid, uuid, text, text) to authenticated;
