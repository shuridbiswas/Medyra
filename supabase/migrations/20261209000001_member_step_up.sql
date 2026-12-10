-- The second sign-in step reached only the Next.js layer.
--
-- A member proves themself with an emailed code (or their authenticator app), and the proof was kept
-- entirely in signed HttpOnly cookies that `requireUser()` checks. The database never heard about it:
-- "aal2" appears nowhere in src/lib/auth/, and no policy could tell a session that passed the step from
-- one that only ever had a password. That was invisible while the browser was the only client, because
-- the cookies and the pages travelled together. It stops being invisible the moment anything signs in to
-- Supabase directly -- a native app, a script, anything holding the publishable key -- because such a
-- session is fully authorised by PostgREST and every policy, having passed no second step at all.
--
-- So the proof now also lands in the database, the same way the reviewer step-up already does
-- (20261116000001): the app, holding the server-only writer key, records "this session passed the second
-- step", and `private.is_member()` -- the one function ~88 policies already route through for onboarding
-- and suspension -- can require it.
--
-- The switch stays OFF here. Turning it on is a person's decision at /admin/security, and it can only be
-- turned on from a session that already holds a record, so nobody can switch on a requirement the server
-- is not managing to record. If the row is missing the requirement reads as off, matching the app's own
-- rule in src/lib/auth/mfa.ts: when the step is not configured, members are not challenged and are never
-- locked out of their own account.
--
-- Recovery, run as the project owner if members are ever locked out:
--   update private.member_security set mfa_required = false where id;

-- ---------------------------------------------------------------------------
-- 1. Session-bound second-step record
-- ---------------------------------------------------------------------------
create table private.member_stepups (
  session_id text primary key,
  user_id uuid not null,
  granted_at timestamptz not null default now(),
  constraint member_stepups_session_shape check (char_length(session_id) between 8 and 64)
);
revoke all on private.member_stepups from public, anon, authenticated;

-- The switch. One row, like private.reviewer_security.
create table private.member_security (
  id boolean primary key default true,
  mfa_required boolean not null default false,
  constraint member_security_single_row check (id)
);
insert into private.member_security (id, mfa_required) values (true, false);
revoke all on private.member_security from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Recording it
-- ---------------------------------------------------------------------------
-- Called by the app's server once it has checked the code (or the trusted-device proof). The writer key
-- is the credential and never reaches a browser or a mobile bundle; the user and session ids are what it
-- vouches for. The session id comes from the server's own read of the session, so a client cannot name
-- someone else's session: it would have to hold the key as well.
create function public.record_member_stepup(p_secret text, p_user uuid, p_session text)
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
  insert into private.member_stepups (session_id, user_id, granted_at)
    values (p_session, p_user, now())
    on conflict (session_id) do update set granted_at = now()
      where private.member_stepups.user_id = excluded.user_id;
  -- Housekeeping: a record is useless once it is older than any confirmation could be.
  delete from private.member_stepups where granted_at < now() - interval '8 days';
  return true;
end;
$$;
revoke all on function public.record_member_stepup(text, uuid, text) from public;
grant execute on function public.record_member_stepup(text, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Reading it
-- ---------------------------------------------------------------------------
-- Seven days matches VERIFIED_DAYS in src/lib/auth/mfa.ts, and the record is keyed by session id, so it
-- also ends whenever the sign-in session does.
create function private.member_session_confirmed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.member_stepups g
    where g.session_id = (select auth.jwt()) ->> 'session_id'
      and g.user_id = (select auth.uid())
      and g.granted_at > now() - interval '7 days'
  )
$$;
revoke execute on function private.member_session_confirmed() from public, anon, authenticated;

create function private.member_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.mfa_required from private.member_security s), false)
      or private.member_session_confirmed()
$$;
revoke execute on function private.member_mfa_ok() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Enforcing it
-- ---------------------------------------------------------------------------
-- One edit covers every policy that already routes through is_member(), exactly as suspension did in
-- 20261102000001. Nothing is granted to authenticated here: is_member() is security definer, so it can
-- call the two helpers above while they stay closed to clients.
create or replace function private.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles me
    where me.id = (select auth.uid()) and me.onboarding_completed
  ) and not exists (
    select 1 from public.member_status s
    where s.user_id = (select auth.uid()) and s.status = 'suspended'
  ) and private.member_mfa_ok()
$$;

-- The three feed read policies spell the onboarding check out instead of calling is_member(), so the
-- edit above does not reach them and a session that had skipped the second step could still read the
-- feed. They are re-created here with the step-up check added and nothing else changed: in particular
-- they still do not exclude suspended members, which is deliberate elsewhere in the schema and is not
-- this migration's decision to make.
drop policy "posts: members can read" on public.posts;
create policy "posts: members can read"
  on public.posts for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.onboarding_completed
    )
    and (select private.member_mfa_ok())
    and (community_id is null or (select private.can_read_community(community_id)))
  );

drop policy "post_comments: members can read" on public.post_comments;
create policy "post_comments: members can read"
  on public.post_comments for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.onboarding_completed
    )
    and (select private.member_mfa_ok())
    and (select private.post_visible(post_id))
  );

drop policy "post_likes: members can read" on public.post_likes;
create policy "post_likes: members can read"
  on public.post_likes for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.onboarding_completed
    )
    and (select private.member_mfa_ok())
    and (select private.post_visible(post_id))
  );

-- ---------------------------------------------------------------------------
-- 5. The switch
-- ---------------------------------------------------------------------------
create function public.member_security_status()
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
  return query select s.mfa_required, private.member_session_confirmed() from private.member_security s;
end;
$$;
revoke all on function public.member_security_status() from public;
grant execute on function public.member_security_status() to authenticated;

-- Turning it ON needs a confirmed session, so it cannot be switched on while the server is failing to
-- record the step -- which would lock every member out at once. Turning it OFF needs only an
-- administrator, so the switch is always reversible from inside the app.
create function public.set_member_mfa_required(p_required boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_required and not private.member_session_confirmed() then
    raise exception 'Confirm this sign-in with a code first (sign out and in again if you just did).' using errcode = 'insufficient_privilege';
  end if;
  update private.member_security set mfa_required = coalesce(p_required, false) where id;
end;
$$;
revoke all on function public.set_member_mfa_required(boolean) from public;
grant execute on function public.set_member_mfa_required(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Keep the private schema closed, then re-grant only the policy helpers
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

grant execute on function private.can_list_as_mentor() to authenticated;
grant execute on function private.can_post_in_community(uuid) to authenticated;
grant execute on function private.can_read_community(uuid) to authenticated;
grant execute on function private.can_read_conversation(uuid) to authenticated;
grant execute on function private.can_see_profile_details(uuid) to authenticated;
grant execute on function private.can_send_in_conversation(uuid) to authenticated;
grant execute on function private.community_role(uuid) to authenticated;
grant execute on function private.content_author_blocked(text, uuid) to authenticated;
grant execute on function private.conv_status(uuid) to authenticated;
grant execute on function private.evidence_path_locked(text) to authenticated;
grant execute on function private.forum_content_visible(text, uuid) to authenticated;
grant execute on function private.has_block_between(uuid, uuid) to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_banned_from_community(uuid) to authenticated;
grant execute on function private.is_community_staff(uuid) to authenticated;
grant execute on function private.is_content_author(text, uuid) to authenticated;
grant execute on function private.is_member() to authenticated;
grant execute on function private.is_mentorship_party(uuid) to authenticated;
grant execute on function private.post_visible(uuid) to authenticated;
grant execute on function private.reviewer_mfa_ok() to authenticated;
-- Called straight from the three feed read policies above, so it needs the grant that the
-- helpers used only inside is_member() do not.
grant execute on function private.member_mfa_ok() to authenticated;
