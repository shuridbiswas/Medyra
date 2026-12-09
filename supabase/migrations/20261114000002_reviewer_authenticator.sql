-- Verification decisions can require the administrator's authenticator app, checked by the database
-- itself (the session's "aal" claim, which only Supabase Auth sets).
--
-- Applying this changes nothing yet: the requirement starts OFF. It is switched on from the app by
-- an administrator who has just passed their authenticator app, so it cannot be turned on before
-- that works.
--
-- Recovery (lost device), in the Supabase SQL editor, by whoever owns the project:
--   update private.reviewer_security set mfa_required = false;
--
-- Still readable by an administrator without the app: the request, credential, event, attempt and
-- audit rows (statuses and ids, no evidence).
-- Limits: an administrator account that has not set up an app yet can still be set up by whoever
-- knows its password. Moderation and other administrator areas are not covered by this switch.

create table private.reviewer_security (
  id boolean primary key default true check (id),
  mfa_required boolean not null default false,
  changed_at timestamptz,
  changed_by uuid
);
insert into private.reviewer_security (id) values (true);
revoke all on private.reviewer_security from public, anon, authenticated;

-- True unless the requirement is on and this session has not passed the second step.
create function private.reviewer_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.mfa_required from private.reviewer_security s), false)
      or coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
$$;

revoke execute on function private.reviewer_mfa_ok() from public, anon;
grant execute on function private.reviewer_mfa_ok() to authenticated;

create function public.reviewer_security_status()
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
  return query
    select s.mfa_required, coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
    from private.reviewer_security s;
end;
$$;

-- Both directions need the app, whatever the current setting is.
create function public.set_reviewer_mfa_required(p_required boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirm with your authenticator app first.' using errcode = 'insufficient_privilege';
  end if;
  update private.reviewer_security
    set mfa_required = coalesce(p_required, false), changed_at = now(), changed_by = (select auth.uid());
  perform private.vaudit('verification.reviewer_mfa', 'policy', null, jsonb_build_object('required', coalesce(p_required, false)));
end;
$$;

revoke all on function public.reviewer_security_status(), public.set_reviewer_mfa_required(boolean) from public, anon;
grant execute on function public.reviewer_security_status(), public.set_reviewer_mfa_required(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Every reviewer function
-- ---------------------------------------------------------------------------
create or replace function private.require_reviewer()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not private.reviewer_mfa_ok() then
    raise exception 'Confirm with your authenticator app first.' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end;
$$;

-- This one checked the role on its own.
create or replace function public.record_provider_result(
  p_attempt uuid, p_event_hash text, p_outcome text, p_state text, p_linkage text,
  p_issuer_validated boolean, p_valid_until timestamptz, p_subject_hash text, p_digest text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := private.require_reviewer();
begin
  return private.apply_provider_result(p_attempt, p_event_hash, p_outcome, p_state, p_linkage,
    p_issuer_validated, p_valid_until, p_subject_hash, p_digest, me);
end;
$$;

-- ---------------------------------------------------------------------------
-- Direct reads and writes. Restrictive policies add to the existing ones and change nothing for
-- members who are not administrators.
-- ---------------------------------------------------------------------------
create policy "reviewer app: evidence items" on public.student_verification_evidence
  as restrictive for select to authenticated
  using (
    not (select private.is_admin())
    or (select private.reviewer_mfa_ok())
    or exists (select 1 from public.student_verification_requests r where r.id = request_id and r.user_id = (select auth.uid()))
  );

create policy "reviewer app: checklist" on public.verification_review_details
  as restrictive for select to authenticated
  using ((select private.reviewer_mfa_ok()));

create policy "reviewer app: document analysis" on public.document_program_analysis
  as restrictive for select to authenticated
  using ((select private.reviewer_mfa_ok()));

-- Evidence files: the owner still reads their own; other buckets are untouched.
create policy "reviewer app: evidence files read" on storage.objects
  as restrictive for select to authenticated
  using (
    bucket_id <> 'student-verification-evidence'
    or (storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.reviewer_mfa_ok())
  );

create policy "reviewer app: evidence files delete" on storage.objects
  as restrictive for delete to authenticated
  using (
    bucket_id <> 'student-verification-evidence'
    or (storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.reviewer_mfa_ok())
  );

-- Verification settings are written only by administrators, so every write needs the app.
do $$
declare t text;
begin
  foreach t in array array[
    'verification_policy', 'academic_institutions', 'institution_verification_methods', 'academic_programs',
    'program_categories', 'verification_provider_configs', 'institution_sso_connections'
  ] loop
    execute format(
      'create policy "reviewer app: update" on public.%I as restrictive for update to authenticated using ((select private.reviewer_mfa_ok()))', t);
    execute format(
      'create policy "reviewer app: insert" on public.%I as restrictive for insert to authenticated with check ((select private.reviewer_mfa_ok()))', t);
  end loop;
end;
$$;
