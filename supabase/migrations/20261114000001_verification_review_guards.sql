-- Reviewer guards for student verification. Each rule below was already intended; some were only
-- enforced by the review page, which a direct database call goes around.
--
--   1. A credential's expiry can only be moved earlier. Later needs a new request with current proof.
--   2. A file counts toward approval only while its inspection result is still clean.
--   3. Only the assigned reviewer records an inspection, and a quarantine is final.
--   4. Storage no longer lets the reviewer open a quarantined file.
--   5. A program credential needs a recorded reason to believe the document is genuine.
--
-- Not covered: the database cannot tell the app's own inspection from the same reviewer calling it
-- directly, so a file that has not been inspected yet is still readable by its assigned reviewer.

-- ---------------------------------------------------------------------------
-- Authenticity is a property of one item, so a newly added file starts unchecked.
-- ---------------------------------------------------------------------------
alter table public.student_verification_evidence
  add column authenticity text not null default 'NOT_CHECKED',
  add constraint sve_authenticity_valid check (authenticity in (
    'NOT_CHECKED', 'ISSUER_VALIDATED', 'DIGITAL_SIGNATURE_VALIDATED', 'REGISTRAR_CONFIRMED',
    'UNVERIFIABLE', 'SUSPECTED_TAMPERING'
  ));

update public.student_verification_evidence e
  set authenticity = a.authenticity
  from public.document_program_analysis a
  where a.evidence_id = e.id and a.authenticity <> 'NOT_CHECKED';

-- The document-check panel keeps its own finding; approval reads the item. Keep them the same,
-- including the reset when a document is analysed again.
create function private.copy_analysis_authenticity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.student_verification_evidence set authenticity = new.authenticity where id = new.evidence_id;
  return new;
end;
$$;

revoke execute on function private.copy_analysis_authenticity() from public, anon, authenticated;

create trigger document_analysis_authenticity
  after update of authenticity on public.document_program_analysis
  for each row execute function private.copy_analysis_authenticity();

create function public.set_evidence_authenticity(p_evidence uuid, p_state text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare e public.student_verification_evidence;
begin
  perform private.require_reviewer();
  if p_state is null or p_state not in (
    'ISSUER_VALIDATED', 'DIGITAL_SIGNATURE_VALIDATED', 'REGISTRAR_CONFIRMED', 'UNVERIFIABLE', 'SUSPECTED_TAMPERING'
  ) then
    raise exception 'Unknown authenticity result.' using errcode = 'check_violation';
  end if;
  select * into e from public.student_verification_evidence where id = p_evidence and deleted_at is null;
  if not found then raise exception 'Evidence not found.' using errcode = 'no_data_found'; end if;
  perform private.assigned_request(e.request_id);
  if p_state in ('ISSUER_VALIDATED', 'DIGITAL_SIGNATURE_VALIDATED', 'REGISTRAR_CONFIRMED')
     and e.private_storage_path is not null and e.scan_status not in ('static_ok', 'av_clean') then
    raise exception 'Inspect the file before confirming it is genuine.' using errcode = 'check_violation';
  end if;
  update public.student_verification_evidence set authenticity = p_state where id = p_evidence;
  perform private.vaudit('verification.evidence_authenticity', 'evidence', p_evidence, jsonb_build_object('state', p_state));
end;
$$;

revoke all on function public.set_evidence_authenticity(uuid, text) from public, anon;
grant execute on function public.set_evidence_authenticity(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Inspection results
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
  update public.student_verification_evidence
    set scan_status = p_status,
        validation_status = case when p_status = 'quarantined' then 'rejected' else validation_status end,
        authenticity = case when p_status = 'quarantined' then 'NOT_CHECKED' else authenticity end
    where id = p_evidence;
  perform private.vaudit('verification.scan', 'evidence', p_evidence, jsonb_build_object('scan_status', p_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- Approval (unchanged apart from the two evidence rules)
-- ---------------------------------------------------------------------------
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
        and (e.private_storage_path is null or e.scan_status in ('static_ok', 'av_clean'))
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
         and (e.private_storage_path is null or e.scan_status in ('static_ok', 'av_clean'))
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

-- ---------------------------------------------------------------------------
-- Expiry: earlier only
-- ---------------------------------------------------------------------------
create or replace function public.set_credential_expiry(p_credential uuid, p_expires_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare current_expiry timestamptz;
begin
  perform private.require_reviewer();
  select expires_at into current_expiry from public.student_verified_credentials
    where id = p_credential and revoked_at is null and expired_at is null
    for update;
  if not found then
    raise exception 'That credential is not active.' using errcode = 'no_data_found';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'The expiry must be in the future.' using errcode = 'check_violation';
  end if;
  if p_expires_at >= current_expiry then
    raise exception 'An expiry can only be moved earlier. To extend it, the member verifies again with current proof.' using errcode = 'check_violation';
  end if;
  update public.student_verified_credentials set expires_at = p_expires_at, reminded_at = null, updated_at = now()
    where id = p_credential;
  perform private.vaudit('verification.set_expiry', 'credential', p_credential, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the assigned reviewer reads recorded items only, and never a quarantined one
-- ---------------------------------------------------------------------------
drop policy "evidence files: owner or assigned reviewer read" on storage.objects;
create policy "evidence files: owner or assigned reviewer read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'student-verification-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or ((select private.is_admin()) and exists (
        select 1 from public.student_verification_evidence e
        join public.student_verification_requests r on r.id = e.request_id
        where e.private_storage_path = objects.name
          and e.deleted_at is null
          and e.scan_status <> 'quarantined'
          and r.assigned_to = (select auth.uid())
      ))
    )
  );
