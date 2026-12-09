-- Uploaded files must really leave Storage. Before this migration:
--   * no policy let an administrator delete an evidence file, so the retention purge removed
--     nothing (Storage reports no error for objects RLS hides) and still recorded them as deleted;
--   * withdrawing a request kept its files until the retention date;
--   * deleting an account removed the rows but left the member's files, with no record of them.
-- SQL cannot delete the stored bytes (that needs the Storage API), so the database records what is
-- due, allows exactly those removals, and believes a file is gone only when its object is.

-- ---------------------------------------------------------------------------
-- 1. Files left behind by a deleted account
-- ---------------------------------------------------------------------------
create table public.storage_deletions (
  bucket_id text not null check (bucket_id in ('avatars', 'covers', 'student-verification-evidence')),
  name text not null,
  queued_at timestamptz not null default now(),
  primary key (bucket_id, name)
);
alter table public.storage_deletions enable row level security;
revoke all on public.storage_deletions from public, anon, authenticated;
grant select on public.storage_deletions to authenticated;
create policy "storage deletions: administrators read" on public.storage_deletions
  for select to authenticated using ((select private.is_admin()));

create function private.queue_member_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.storage_deletions (bucket_id, name)
    select o.bucket_id, o.name from storage.objects o
    where o.bucket_id in ('avatars', 'covers', 'student-verification-evidence')
      and o.name like old.id::text || '/%'
    on conflict do nothing;
  return old;
end;
$$;
revoke execute on function private.queue_member_files() from public, anon, authenticated;

create trigger profiles_queue_files before delete on public.profiles
  for each row execute function private.queue_member_files();

-- Accounts deleted before this migration: files in a member folder whose member no longer exists.
insert into public.storage_deletions (bucket_id, name)
  select o.bucket_id, o.name from storage.objects o
  where o.bucket_id in ('avatars', 'covers', 'student-verification-evidence')
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    and not exists (select 1 from public.profiles p where p.id::text = split_part(o.name, '/', 1))
  on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Withdrawing makes the evidence due at once
-- ---------------------------------------------------------------------------
create or replace function public.withdraw_student_verification(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_request(p_request);
  perform private.transition_request(p_request, 'WITHDRAWN', 'withdrawn');
  update public.student_verification_requests set decision_reason_code = 'withdrawn' where id = p_request;
  update public.student_verification_evidence set retention_delete_at = now()
    where request_id = p_request and deleted_at is null and retention_delete_at > now();
end;
$$;

update public.student_verification_evidence e set retention_delete_at = now()
  from public.student_verification_requests r
  where r.id = e.request_id and r.status = 'WITHDRAWN'
    and e.deleted_at is null and e.retention_delete_at > now();

drop policy "evidence files: owner deletes while evidence is open" on storage.objects;
create policy "evidence files: owner deletes while open or after withdrawing"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-verification-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.student_verification_requests r
      where r.id::text = (storage.foldername(name))[2] and r.user_id = (select auth.uid())
        and r.status in ('AWAITING_EVIDENCE', 'MORE_INFORMATION_REQUIRED', 'WITHDRAWN')
    )
  );

-- The member's own clean-up after withdrawing. Returns how many items are still waiting.
create function public.clear_withdrawn_evidence(p_request uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.student_verification_requests;
begin
  r := private.owned_request(p_request);
  if r.status <> 'WITHDRAWN' then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.student_verification_evidence e
    set deleted_at = now(), private_storage_path = null, source_reference = null
    where e.request_id = p_request and e.deleted_at is null
      and not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'student-verification-evidence' and o.name = e.private_storage_path
      );
  return (select count(*) from public.student_verification_evidence
          where request_id = p_request and deleted_at is null);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Administrators can remove what is due, and only what is due
-- ---------------------------------------------------------------------------
-- Storage needs SELECT as well as DELETE to remove an object.
create policy "files due for deletion: administrators see"
  on storage.objects for select to authenticated
  using (
    (select private.is_admin()) and (
      exists (select 1 from public.storage_deletions q
              where q.bucket_id = objects.bucket_id and q.name = objects.name)
      or (objects.bucket_id = 'student-verification-evidence' and exists (
        select 1 from public.student_verification_evidence e
        where e.private_storage_path = objects.name and e.deleted_at is null
          and e.retention_delete_at <= now()))
    )
  );

create policy "files due for deletion: administrators delete"
  on storage.objects for delete to authenticated
  using (
    (select private.is_admin()) and (
      exists (select 1 from public.storage_deletions q
              where q.bucket_id = objects.bucket_id and q.name = objects.name)
      or (objects.bucket_id = 'student-verification-evidence' and exists (
        select 1 from public.student_verification_evidence e
        where e.private_storage_path = objects.name and e.deleted_at is null
          and e.retention_delete_at <= now()))
    )
  );

-- An item whose object still exists is never marked deleted.
create or replace function public.mark_evidence_deleted(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  perform private.require_reviewer();
  update public.student_verification_evidence e
    set deleted_at = now(), private_storage_path = null, source_reference = null
    where e.id = any (p_ids) and e.deleted_at is null and e.retention_delete_at <= now()
      and not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'student-verification-evidence' and o.name = e.private_storage_path
      );
  get diagnostics n = row_count;
  perform private.vaudit('verification.evidence_purge', 'evidence', null, jsonb_build_object('count', n));
  return n;
end;
$$;

-- Forgets queued files that are gone. Returns how many are still stored.
create function public.clear_storage_deletions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  delete from public.storage_deletions q
    where not exists (select 1 from storage.objects o where o.bucket_id = q.bucket_id and o.name = q.name);
  return (select count(*) from public.storage_deletions);
end;
$$;

revoke execute on function public.clear_withdrawn_evidence(uuid), public.clear_storage_deletions()
  from public, anon;
grant execute on function public.clear_withdrawn_evidence(uuid), public.clear_storage_deletions()
  to authenticated;
