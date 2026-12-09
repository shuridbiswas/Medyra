-- Two gaps found in the 2026-12-09 review against the verification master specification.
--
-- 1. The reviewer authenticator switch only looked at the session's "aal" claim, which proves that SOME
--    authenticator factor exists. Anyone who knows an administrator's password and has no app linked
--    could enrol one and pass it. The step the app itself verified (emailed code or app code) never
--    reached the database. Now the app, holding the server-only writer key, records "this session passed
--    the second step"; with the switch ON a reviewer function needs that record AND aal2. The switch
--    itself stays OFF here: only a person turns it on, from /admin/security.
--
-- 2. A member could delete a reviewed file while more information was requested and upload different
--    bytes at the same path, and approval still trusted the old inspection. Now:
--      - a file with any review result cannot be deleted or re-uploaded by its owner (a withdrawn request
--        can still clear its files);
--      - a clean inspection stores the id of the stored object it was about, and approval requires that
--        same object to still be there. Rows already inspected have no such id and must be inspected
--        again before they can support an approval.
--
-- Recovery if reviewers are locked out (for example the writer key is not set), run as the project owner:
--   update private.reviewer_security set mfa_required = false where id;

-- ---------------------------------------------------------------------------
-- 1. Session-bound second-step record
-- ---------------------------------------------------------------------------
create table private.reviewer_stepups (
  session_id text primary key,
  user_id uuid not null,
  granted_at timestamptz not null default now(),
  constraint reviewer_stepups_session_shape check (char_length(session_id) between 8 and 64)
);
revoke all on private.reviewer_stepups from public, anon, authenticated;

-- Called by the app's server after it verified the second step. The writer key (server-only) is the
-- credential; the user and session ids are what it vouches for. Only administrators can hold a record.
create function public.record_reviewer_stepup(p_secret text, p_user uuid, p_session text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.writer_key_ok(p_secret) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_user is null or p_session is null or char_length(p_session) not between 8 and 64 then
    return false;
  end if;
  if not exists (select 1 from public.staff_roles r where r.user_id = p_user and r.role = 'admin') then
    return false;
  end if;
  insert into private.reviewer_stepups (session_id, user_id, granted_at)
    values (p_session, p_user, now())
    on conflict (session_id) do update set granted_at = now()
      where private.reviewer_stepups.user_id = excluded.user_id;
  delete from private.reviewer_stepups where granted_at < now() - interval '2 days';
  return true;
end;
$$;
revoke all on function public.record_reviewer_stepup(text, uuid, text) from public;
grant execute on function public.record_reviewer_stepup(text, uuid, text) to anon, authenticated;

-- This session passed the authenticator app (aal2) and the app recorded the second step, recently.
create function private.reviewer_session_confirmed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
     and exists (
       select 1 from private.reviewer_stepups g
       where g.session_id = (select auth.jwt()) ->> 'session_id'
         and g.user_id = (select auth.uid())
         and g.granted_at > now() - interval '12 hours'
     )
$$;
revoke execute on function private.reviewer_session_confirmed() from public, anon, authenticated;

create or replace function private.reviewer_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.mfa_required from private.reviewer_security s), false)
      or private.reviewer_session_confirmed()
$$;

create or replace function public.reviewer_security_status()
returns table (required boolean, confirmed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query select s.mfa_required, private.reviewer_session_confirmed() from private.reviewer_security s;
end;
$$;

-- Turning it on needs a confirmed session too, so it cannot be switched on by someone who could not then
-- use the reviewer functions, and cannot be switched on while the server cannot record the second step.
create or replace function public.set_reviewer_mfa_required(p_required boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not private.reviewer_session_confirmed() then
    raise exception 'Confirm with your authenticator app first (sign out and in again if you just did).' using errcode = 'insufficient_privilege';
  end if;
  update private.reviewer_security
    set mfa_required = coalesce(p_required, false), changed_at = now(), changed_by = (select auth.uid())
    where id;
  perform private.vaudit('verification.reviewer_mfa', 'policy', null, jsonb_build_object('required', coalesce(p_required, false)));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Evidence files are tied to what was inspected
-- ---------------------------------------------------------------------------
alter table public.student_verification_evidence add column inspected_object_id uuid;

create function private.evidence_object_id(p_path text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from storage.objects o
  where o.bucket_id = 'student-verification-evidence' and o.name = p_path
  limit 1
$$;
revoke execute on function private.evidence_object_id(text) from public, anon, authenticated;

-- Usable for approval: no file, or a file whose clean inspection was about the object that is stored now.
create function private.evidence_inspected(e public.student_verification_evidence)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select e.private_storage_path is null
      or (e.scan_status in ('static_ok', 'av_clean')
          and e.inspected_object_id is not null
          and e.inspected_object_id = private.evidence_object_id(e.private_storage_path))
$$;
revoke execute on function private.evidence_inspected(public.student_verification_evidence) from public, anon, authenticated;

-- True once a reviewer has recorded anything about the file. Used by the owner's Storage policies.
create function private.evidence_path_locked(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.student_verification_evidence e
    where e.private_storage_path = p_path and e.deleted_at is null
      and (e.scan_status <> 'pending' or e.validation_status <> 'pending' or e.authenticity <> 'NOT_CHECKED')
  )
$$;
revoke execute on function private.evidence_path_locked(text) from public, anon;
grant execute on function private.evidence_path_locked(text) to authenticated;

drop policy "evidence files: owner deletes while open or after withdrawing" on storage.objects;
create policy "evidence files: owner deletes unreviewed files, or any after withdrawing"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-verification-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.student_verification_requests r
      where r.id::text = (storage.foldername(name))[2] and r.user_id = (select auth.uid())
        and (
          r.status = 'WITHDRAWN'
          or (r.status in ('AWAITING_EVIDENCE', 'MORE_INFORMATION_REQUIRED')
              and not (select private.evidence_path_locked(objects.name)))
        )
    )
  );

drop policy "evidence files: owner uploads while evidence is open" on storage.objects;
create policy "evidence files: owner uploads while evidence is open"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-verification-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.student_verification_requests r
      where r.id::text = (storage.foldername(name))[2] and r.user_id = (select auth.uid())
        and r.status in ('AWAITING_EVIDENCE', 'MORE_INFORMATION_REQUIRED')
    )
    and not (select private.evidence_path_locked(name))
  );

-- ---------------------------------------------------------------------------
-- Inspection and approval, now bound to the stored object
-- ---------------------------------------------------------------------------
create or replace function public.set_evidence_scan(p_evidence uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare e public.student_verification_evidence;
begin
  perform private.require_reviewer();
  if p_status not in ('static_ok', 'quarantined') then
    raise exception 'Unknown scan result.' using errcode = 'check_violation';
  end if;
  select * into e from public.student_verification_evidence where id = p_evidence;
  if not found then raise exception 'Evidence not found.' using errcode = 'no_data_found'; end if;
  -- Locks the request, so this cannot run in the middle of an approval.
  perform private.assigned_request(e.request_id);
  select * into e from public.student_verification_evidence where id = p_evidence for update;
  if e.scan_status = 'quarantined' and p_status <> 'quarantined' then
    raise exception 'A quarantined file stays quarantined. Ask the member for a new one.' using errcode = 'check_violation';
  end if;
  -- A clean result is tied to the stored object it was about. Replacing the file creates a new object,
  -- so approval can tell the reviewed file from a swapped one.
  if p_status = 'static_ok' and e.private_storage_path is not null
     and private.evidence_object_id(e.private_storage_path) is null then
    raise exception 'That file is no longer in storage.' using errcode = 'check_violation';
  end if;
  update public.student_verification_evidence
    set scan_status = p_status,
        inspected_object_id = case when p_status = 'static_ok' then private.evidence_object_id(e.private_storage_path) else inspected_object_id end,
        validation_status = case when p_status = 'quarantined' then 'rejected' else validation_status end,
        authenticity = case when p_status = 'quarantined' then 'NOT_CHECKED' else authenticity end
    where id = p_evidence;
  perform private.vaudit('verification.scan', 'evidence', p_evidence, jsonb_build_object('scan_status', p_status));
end;
$$;

create or replace function public.approve_verification(p_request uuid, p_claim text, p_expires_at timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_reviewer();
  r public.student_verification_requests;
  d public.verification_review_details;
  pol public.verification_policy;
  inst public.academic_institutions;
  expiry timestamptz;
  cap timestamptz;
  cid uuid;
begin
  r := private.assigned_request(p_request);
  if r.user_id = me then
    raise exception 'You cannot approve your own request.' using errcode = 'insufficient_privilege';
  end if;
  if p_claim not in ('CURRENT_STUDENT', 'CURRENT_PROGRAM_STUDENT') then
    raise exception 'Unknown credential type.' using errcode = 'check_violation';
  end if;
  -- Only what was asked for can be granted, and a program claim needs program evidence.
  if p_claim = 'CURRENT_PROGRAM_STUDENT' and r.requested_claim_type <> 'CURRENT_PROGRAM_STUDENT' then
    raise exception 'The member did not request a program credential.' using errcode = 'check_violation';
  end if;
  if r.method = 'INSTITUTIONAL_EMAIL' or r.method = 'FEDERATED_INSTITUTION_LOGIN' then
    raise exception 'This method cannot establish enrolment on its own.' using errcode = 'check_violation';
  end if;

  select * into d from public.verification_review_details where request_id = p_request;
  if not found
     or not d.issuer_verified
     or d.identity_linkage <> 'matched'
     or not d.enrolment_confirmed
     or d.binding_hash is null then
    raise exception 'Complete the checklist first: issuer, identity match, current enrolment and identity reference.' using errcode = 'check_violation';
  end if;
  if not (
    exists (
      select 1 from public.student_verification_evidence e
      where e.request_id = p_request and e.validation_status = 'validated' and e.deleted_at is null
        and private.evidence_inspected(e)
    )
    or d.registrar_result = 'confirmed'
  ) then
    raise exception 'Validate at least one piece of evidence or record a confirmed registrar response.' using errcode = 'check_violation';
  end if;
  if p_claim = 'CURRENT_PROGRAM_STUDENT' and not d.program_confirmed then
    raise exception 'Program evidence has not been confirmed, so only a student credential can be granted.' using errcode = 'check_violation';
  end if;
  if p_claim = 'CURRENT_PROGRAM_STUDENT'
     and d.registrar_result is distinct from 'confirmed'
     and not exists (
       select 1 from public.student_verification_evidence e
       where e.request_id = p_request and e.validation_status = 'validated' and e.deleted_at is null
         and private.evidence_inspected(e)
         and e.authenticity in ('ISSUER_VALIDATED', 'DIGITAL_SIGNATURE_VALIDATED', 'REGISTRAR_CONFIRMED')
     ) then
    raise exception 'Record how you know a validated document is genuine, or a confirmed registrar response, before approving a program credential.' using errcode = 'check_violation';
  end if;
  if d.term_end is not null and d.term_end < current_date then
    raise exception 'The confirmed academic term has already ended.' using errcode = 'check_violation';
  end if;

  select * into pol from public.verification_policy;
  select * into inst from public.academic_institutions where id = r.institution_id;
  cap := now() + make_interval(days => pol.max_lifespan_days);
  if d.term_end is not null then
    expiry := least(cap, (d.term_end + 1)::timestamptz);
  else
    -- No term end was confirmed, so no date is invented: use Medyra's conservative window.
    expiry := now() + make_interval(days => pol.unknown_term_days);
  end if;
  if p_expires_at is not null then
    if p_expires_at <= now() then
      raise exception 'The expiry must be in the future.' using errcode = 'check_violation';
    end if;
    expiry := least(expiry, p_expires_at);
  end if;

  -- One real student, one account. The lock closes the race between two reviewers.
  perform pg_advisory_xact_lock(hashtextextended(r.institution_id::text || ':' || d.binding_hash, 0));
  if exists (
    select 1 from public.student_verified_credentials c
    where c.institution_id = r.institution_id and c.binding_hash = d.binding_hash and c.user_id <> r.user_id
      and c.revoked_at is null and c.expired_at is null and c.expires_at > now()
  ) then
    raise exception 'This identity is already verified on another account.' using errcode = 'check_violation';
  end if;

  -- A renewal replaces the earlier credential of the same scope.
  update public.student_verified_credentials set expired_at = now(), updated_at = now()
    where user_id = r.user_id and institution_id = r.institution_id and claim_type = p_claim
      and coalesce(academic_program_id, '00000000-0000-0000-0000-000000000000') =
          coalesce(case when p_claim = 'CURRENT_PROGRAM_STUDENT' then r.requested_program_id end, '00000000-0000-0000-0000-000000000000')
      and revoked_at is null and expired_at is null;

  insert into public.student_verified_credentials
    (user_id, institution_id, academic_program_id, claim_type, issuer, verification_method, verified_by,
     academic_term_start, academic_term_end, expires_at, source_reference_id, binding_hash)
  values (r.user_id, r.institution_id, case when p_claim = 'CURRENT_PROGRAM_STUDENT' then r.requested_program_id end,
          p_claim, coalesce(d.issuer_name, inst.name), r.method, me, d.term_start, d.term_end, expiry, p_request, d.binding_hash)
  returning id into cid;

  perform private.transition_request(p_request, 'APPROVED', 'approved');
  update public.student_verification_requests
    set reviewed_at = now(), reviewed_by = me, expires_at = expiry, decision_reason_code = 'approved',
        student_message = null
    where id = p_request;
  perform private.notify_verification(r.user_id, p_request);
  perform private.vaudit('verification.approve', 'request', p_request, jsonb_build_object('claim', p_claim, 'credential', cid));
  return cid;
end;
$$;
