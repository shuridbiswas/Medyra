-- Letting a client that is not the website pass the second sign-in step.
--
-- 20261209000001 made the step real for every client: the database can now require that a session
-- was recorded as having passed it. That left the iOS app able to sign in and then do nothing,
-- because the only way to pass the step was the website's own cookie flow.
--
-- The website keeps its challenge in a signed HttpOnly cookie that holds a keyed digest of the
-- emailed code. That cannot be reused here. Handing the same digest to a native client would be
-- strictly worse than the cookie: a six-digit code behind a digest the attacker holds is an
-- offline guess, and there are only a million of them. So a challenge for a non-browser client is
-- kept here instead, as a keyed digest the client never sees, the way work_email_start already
-- does it. The code itself is never stored, never returned and never logged.
--
-- The limits are the same ones the website applies (src/lib/auth/mfa.ts), and they are enforced
-- here rather than in the app, so the native path cannot end up looser than the web path. They
-- count the same `two_factor_events` rows, so the two paths share one budget per member.

create table private.member_step_up_challenges (
  -- One live challenge per sign-in session: asking for a new code replaces the old one.
  session_id text primary key,
  user_id uuid not null,
  code_hash text not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint msuc_hash_hex check (code_hash ~ '^[0-9a-f]{64}$'),
  constraint msuc_session_shape check (char_length(session_id) between 8 and 64),
  constraint msuc_window check (expires_at > created_at)
);
revoke all on private.member_step_up_challenges from public, anon, authenticated;

-- Stores the challenge after the server has emailed the code. Returns what the member should be
-- told: 'ok', 'cooldown' (one code a minute) or 'too_many' (five an hour).
create function public.member_step_up_start(
  p_secret text, p_user uuid, p_session text, p_code_hash text, p_minutes integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent integer;
begin
  if not private.writer_key_ok(p_secret) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_user is null or p_session is null or char_length(p_session) not between 8 and 64
     or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$'
     or p_minutes is null or p_minutes < 1 or p_minutes > 60 then
    raise exception 'step_up:invalid' using errcode = 'check_violation';
  end if;

  select count(*) into sent from public.two_factor_events e
    where e.user_id = p_user and e.kind = 'send' and e.at > now() - interval '1 minute';
  if sent > 0 then
    return 'cooldown';
  end if;
  select count(*) into sent from public.two_factor_events e
    where e.user_id = p_user and e.kind = 'send' and e.at > now() - interval '1 hour';
  if sent >= 5 then
    return 'too_many';
  end if;

  insert into private.member_step_up_challenges (session_id, user_id, code_hash, expires_at)
    values (p_session, p_user, p_code_hash, now() + make_interval(mins => p_minutes))
    on conflict (session_id) do update
      set user_id = excluded.user_id,
          code_hash = excluded.code_hash,
          attempts = 0,
          created_at = now(),
          expires_at = excluded.expires_at;
  insert into public.two_factor_events (user_id, kind) values (p_user, 'send');
  delete from private.member_step_up_challenges where expires_at < now() - interval '1 day';
  return 'ok';
end;
$$;
revoke all on function public.member_step_up_start(text, uuid, text, text, integer) from public;
grant execute on function public.member_step_up_start(text, uuid, text, text, integer) to anon, authenticated;

-- Checks the digest and, when it matches, records the step for this session -- the same record
-- `record_member_stepup` writes, so the two paths are indistinguishable afterwards. Returns 'ok',
-- 'wrong', 'expired' or 'too_many'. A wrong guess is counted in the database, not in the app,
-- because the app is acting for the member and must not be able to reset the count.
create function public.member_step_up_confirm(p_secret text, p_user uuid, p_session text, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  wrong integer;
  row private.member_step_up_challenges;
begin
  if not private.writer_key_ok(p_secret) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_user is null or p_session is null or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'step_up:invalid' using errcode = 'check_violation';
  end if;

  select count(*) into wrong from public.two_factor_events e
    where e.user_id = p_user and e.kind = 'failure' and e.at > now() - interval '15 minutes';
  if wrong >= 5 then
    return 'too_many';
  end if;

  select * into row from private.member_step_up_challenges c
    where c.session_id = p_session and c.user_id = p_user;
  if row is null or row.expires_at <= now() then
    return 'expired';
  end if;

  if row.code_hash <> p_code_hash then
    update private.member_step_up_challenges set attempts = attempts + 1 where session_id = p_session;
    insert into public.two_factor_events (user_id, kind) values (p_user, 'failure');
    return 'wrong';
  end if;

  delete from private.member_step_up_challenges where session_id = p_session;
  insert into private.member_stepups (session_id, user_id, granted_at)
    values (p_session, p_user, now())
    on conflict (session_id) do update set granted_at = now()
      where private.member_stepups.user_id = excluded.user_id;
  return 'ok';
end;
$$;
revoke all on function public.member_step_up_confirm(text, uuid, text, text) from public;
grant execute on function public.member_step_up_confirm(text, uuid, text, text) to anon, authenticated;

-- Lets a signed-in client ask whether this session still has to pass the step, without being told
-- anything about anyone else's. Readable by the session it is about and nobody else.
create function public.member_step_up_needed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and coalesce((select s.mfa_required from private.member_security s), false)
     and not private.member_session_confirmed()
$$;
revoke all on function public.member_step_up_needed() from public;
grant execute on function public.member_step_up_needed() to authenticated;
