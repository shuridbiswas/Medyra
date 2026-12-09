-- Work email: a member shows they can read mail at an address that belongs to an organization the registry
-- has confirmed, using a one-time code.
--
-- What this proves, and what it does not.
--
--   * It proves one thing: the member could read mail sent to that address a moment ago. It does NOT prove
--     employment, a job, a title, a facility or a licence. A contractor, a former employee or a person
--     with a forwarded mailbox can still read it. Nothing here creates a badge; the result is private to the
--     member and shown only to them.
--   * Only a host the registry has confirmed for this purpose ("work_email"), for this exact organization,
--     inside its review date, counts. Nothing is inferred from a company name or a domain suffix. A host
--     that is shared by several organizations (a network) confirms at network scope only.
--   * Personal mail providers, role mailboxes (hr@, info@, ...) and plus-addresses are refused: one mailbox
--     must be one person, and one address can confirm only one account.
--
-- Writes happen only through the functions below. The two that create and consume a code are open to the
-- trusted server only, through the same keyed writer as the provider results (private.writer_key_ok): the
-- code hash is made on the server, so a member calling the database directly cannot pick a code they know.
-- The address and the code are never stored; only keyed digests and the domain are.

-- ---------------------------------------------------------------------------
-- Pure helpers
-- ---------------------------------------------------------------------------

-- Hosts that are personal or consumer mail. A work address is never one of these. This is a courtesy for a
-- clear message; the registry's confirmed-host rule is what actually decides.
create function private.consumer_mail_host(p_host text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_host is not null and p_host = any (array[
    'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.ca', 'yahoo.fr', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com',
    'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.ca', 'hotmail.fr', 'live.com', 'live.ca', 'live.fr', 'msn.com',
    'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net',
    'zoho.com', 'mail.com', 'yandex.com', 'qq.com', '163.com', '126.com', 'fastmail.com', 'tutanota.com', 'tuta.com',
    'hushmail.com', 'sympatico.ca', 'videotron.ca', 'bell.net', 'rogers.com', 'telus.net', 'cogeco.ca', 'shaw.ca'
  ]::text[])
$$;

-- Mailboxes that belong to a function, not a person: they cannot show that one person controls an address.
create function private.role_mailbox(p_local text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_local is not null and (
    lower(p_local) = any (array[
      'hr', 'rh', 'info', 'admin', 'administrator', 'support', 'help', 'contact', 'careers', 'career', 'jobs', 'recruiting',
      'recruitment', 'recrutement', 'payroll', 'paie', 'sales', 'office', 'reception', 'accounts', 'accounting', 'billing',
      'team', 'hello', 'bonjour', 'webmaster', 'postmaster', 'abuse', 'security', 'mail', 'mailer-daemon', 'press',
      'media', 'legal', 'privacy', 'compliance', 'staff', 'employees', 'all', 'everyone', 'general', 'service', 'services'
    ]::text[])
    or lower(p_local) ~ '^(no-?reply|do-?not-?reply|donotreply)'
  )
$$;

-- Why an address cannot be a work address, or null if it can. Tokens, not sentences: the app words them.
create function private.work_email_problem(p_address text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  host text := private.email_host(p_address);
  local_part text;
begin
  if host is null then return 'malformed'; end if;
  local_part := split_part(p_address, '@', 1);
  if private.consumer_mail_host(host) then return 'consumer'; end if;
  if local_part like '%+%' then return 'plus'; end if;
  if private.role_mailbox(local_part) then return 'role'; end if;
  return null;
end;
$$;

-- A host counts for an organization only when the registry has confirmed it for work email, for that exact
-- organization, speaking for people who work there (not only students or alumni), and the host, the
-- organization and the source behind them are each confirmed and inside their review date.
create function private.work_domain_match(p_host text, p_org uuid)
returns table (is_shared boolean, populations text[])
language sql
stable
security definer
set search_path = ''
as $$
  select d.is_shared, d.populations
  from public.organization_domains d
  join public.verification_organizations o on o.id = d.organization_id
  join public.registry_sources s on s.id = d.source_id
  where d.hostname = private.normalize_hostname(p_host)
    and d.purpose = 'work_email'
    and d.organization_id = p_org
    and d.status = 'confirmed' and d.review_due_at > now()
    and o.status = 'confirmed' and o.review_due_at > now()
    and s.status = 'confirmed' and s.review_due_at > now()
    and d.populations && array['employee', 'staff', 'faculty', 'researcher', 'trainee', 'contractor', 'volunteer', 'affiliate']::text[]
$$;

-- A signed-in member: finished onboarding and not suspended (the same test private.is_member applies to the
-- caller, here for a user the server names).
create function private.member_ok(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null
    and exists (select 1 from public.profiles p where p.id = p_user and p.onboarding_completed)
    and not exists (select 1 from public.member_status s where s.user_id = p_user and s.status = 'suspended')
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.work_email_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.verification_organizations (id) on delete cascade,
  email_domain text not null,
  -- Keyed digests only: the address and the code are never stored.
  email_hash text not null,
  code_hash text not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  invalidated_at timestamptz,
  constraint wec_hashes_hex check (email_hash ~ '^[0-9a-f]{64}$' and code_hash ~ '^[0-9a-f]{64}$')
);
create index wech_user_idx on public.work_email_challenges (user_id, created_at desc);
create index wech_address_idx on public.work_email_challenges (email_hash, created_at desc);

create table public.work_email_confirmations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.verification_organizations (id) on delete restrict,
  email_domain text not null,
  email_hash text not null,
  -- 'network' when the host is shared by several organizations: it can name the network, never a facility.
  scope text not null default 'organization',
  confirmed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text,
  constraint wecf_hash_hex check (email_hash ~ '^[0-9a-f]{64}$'),
  constraint wecf_scope_valid check (scope in ('organization', 'network')),
  constraint wecf_reason_valid check (revoked_reason is null or revoked_reason in ('renewed', 'expired', 'member_removed')),
  constraint wecf_revoked_pair check ((revoked_at is null) = (revoked_reason is null)),
  constraint wecf_window check (expires_at > confirmed_at)
);
-- One address confirms one account, and a member has one live confirmation per organization.
create unique index wecf_address_once on public.work_email_confirmations (email_hash) where revoked_at is null;
create unique index wecf_user_org_once on public.work_email_confirmations (user_id, organization_id) where revoked_at is null;
create index wecf_user_idx on public.work_email_confirmations (user_id, confirmed_at desc);

alter table public.work_email_challenges enable row level security;
alter table public.work_email_confirmations enable row level security;
-- No policy and no grant on either table: only the security definer functions below read or write them.
revoke all on public.work_email_challenges, public.work_email_confirmations from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Member reads
-- ---------------------------------------------------------------------------

-- The organizations a member can pick: confirmed, and with at least one confirmed work-email host. A list of
-- names the registry already treats as public; no host, population or source is returned.
create function public.work_email_organizations()
returns table (id uuid, name text, name_en text, name_fr text, kind text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.name_en, o.name_fr, o.kind
  from public.verification_organizations o
  where private.is_member()
    and o.status = 'confirmed' and o.review_due_at > now()
    and exists (
      select 1 from public.organization_domains d
      join public.registry_sources s on s.id = d.source_id
      where d.organization_id = o.id and d.purpose = 'work_email'
        and d.status = 'confirmed' and d.review_due_at > now()
        and s.status = 'confirmed' and s.review_due_at > now()
        and d.populations && array['employee', 'staff', 'faculty', 'researcher', 'trainee', 'contractor', 'volunteer', 'affiliate']::text[]
    )
  order by o.name
$$;

-- The caller's own confirmations. "Current" means confirmed, not removed, not expired and the registry still
-- stands behind the organization's host. The address itself is not stored, so it is not returned.
create function public.my_work_emails()
returns table (
  id uuid, organization_id uuid, organization_name text, organization_name_en text, organization_name_fr text,
  email_domain text, scope text, confirmed_at timestamptz, expires_at timestamptz, revoked_at timestamptz, is_current boolean,
  is_expired boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.organization_id, o.name, o.name_en, o.name_fr, c.email_domain, c.scope, c.confirmed_at, c.expires_at,
    c.revoked_at,
    (c.revoked_at is null and c.expires_at > now()
      and exists (select 1 from private.work_domain_match(c.email_domain, c.organization_id))) as is_current,
    (c.revoked_at is null and c.expires_at <= now()) as is_expired
  from public.work_email_confirmations c
  join public.verification_organizations o on o.id = c.organization_id
  where (select auth.uid()) is not null and c.user_id = (select auth.uid())
  order by c.confirmed_at desc
$$;

-- The member removes their own confirmation. Nothing else about the account changes.
create function public.work_email_remove(p_confirmation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.work_email_confirmations
    set revoked_at = now(), revoked_reason = 'member_removed'
    where id = p_confirmation and user_id = me and revoked_at is null;
  if not found then
    raise exception 'That work email is not on your account.' using errcode = 'no_data_found';
  end if;
  insert into public.verification_audit_log (actor_id, action, target_type, target_id, metadata)
    values (me, 'work_email.removed', 'work_email', p_confirmation, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Trusted server: create and consume a code
-- ---------------------------------------------------------------------------

-- Starts a challenge. Refusals raise check_violation with a "work_email:<token>" message so the app can word
-- them in the member's language. The address is read here only to be checked; it is never stored.
create function public.work_email_start(
  p_secret text, p_user uuid, p_organization uuid, p_address text, p_address_hash text, p_code_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  host text;
  problem text;
  cid uuid;
  cur public.work_email_confirmations;
begin
  if not private.writer_key_ok(p_secret) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not private.member_ok(p_user) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_address_hash is null or p_address_hash !~ '^[0-9a-f]{64}$' or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'work_email:invalid' using errcode = 'check_violation';
  end if;
  problem := private.work_email_problem(p_address);
  if problem is not null then
    raise exception 'work_email:%', problem using errcode = 'check_violation';
  end if;
  host := private.email_host(p_address);
  if not exists (select 1 from private.work_domain_match(host, p_organization)) then
    raise exception 'work_email:no_domain' using errcode = 'check_violation';
  end if;

  -- Serialize one member's requests so the limits below cannot be passed by two at once.
  perform pg_advisory_xact_lock(hashtextextended('work_email:' || p_user::text, 0));
  if exists (select 1 from public.work_email_challenges where user_id = p_user and created_at > now() - interval '60 seconds') then
    raise exception 'work_email:cooldown' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.work_email_challenges where user_id = p_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'work_email:too_many' using errcode = 'check_violation';
  end if;
  -- A third party's mailbox must not be flooded by many accounts naming it.
  if (select count(*) from public.work_email_challenges where email_hash = p_address_hash and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'work_email:too_many' using errcode = 'check_violation';
  end if;

  -- Someone else's live confirmation of this address, or this member's own for the organization that is not
  -- yet close to ending, stops here. The wording is the same either way.
  if exists (
    select 1 from public.work_email_confirmations c
    where c.email_hash = p_address_hash and c.revoked_at is null and c.expires_at > now() and c.user_id <> p_user
  ) then
    raise exception 'work_email:unavailable' using errcode = 'check_violation';
  end if;
  select * into cur from public.work_email_confirmations c
    where c.user_id = p_user and c.organization_id = p_organization and c.revoked_at is null and c.expires_at > now();
  if found and cur.expires_at > now() + interval '30 days' then
    raise exception 'work_email:already' using errcode = 'check_violation';
  end if;

  update public.work_email_challenges set invalidated_at = now()
    where user_id = p_user and organization_id = p_organization and consumed_at is null and invalidated_at is null;
  insert into public.work_email_challenges (user_id, organization_id, email_domain, email_hash, code_hash, expires_at)
    values (p_user, p_organization, host, p_address_hash, p_code_hash, now() + interval '15 minutes')
    returning id into cid;
  insert into public.verification_audit_log (actor_id, action, target_type, target_id, metadata)
    values (p_user, 'work_email.code_sent', 'work_email_challenge', cid, jsonb_build_object('organization_id', p_organization));
  return cid;
end;
$$;

-- Checks a code. A wrong guess is counted even though the answer is "no", so this returns a word rather than
-- raising (a raised error would roll the attempt count back). 'ok' is returned only after the confirmation row
-- is written in the same transaction as the consume.
create function public.work_email_confirm(p_secret text, p_user uuid, p_organization uuid, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.work_email_challenges;
  m record;
  new_id uuid;
begin
  if not private.writer_key_ok(p_secret) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not private.member_ok(p_user) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;

  select * into c from public.work_email_challenges
    where user_id = p_user and organization_id = p_organization and consumed_at is null and invalidated_at is null
    order by created_at desc limit 1
    for update;
  if not found then return 'invalid'; end if;
  if c.expires_at <= now() then return 'expired'; end if;
  if c.attempts >= 5 then return 'locked'; end if;
  update public.work_email_challenges set attempts = attempts + 1 where id = c.id;
  if c.code_hash <> p_code_hash then return 'wrong'; end if;

  -- The registry must still stand behind this host at the moment of confirming.
  select * into m from private.work_domain_match(c.email_domain, c.organization_id);
  if not found then return 'domain_changed'; end if;

  begin
    -- Close what this replaces: this member's earlier confirmation for the organization (a renewal), and any
    -- lapsed confirmation of the same address, so the one-address rule applies only to live ones.
    update public.work_email_confirmations set revoked_at = now(), revoked_reason = 'renewed'
      where user_id = p_user and organization_id = c.organization_id and revoked_at is null;
    update public.work_email_confirmations set revoked_at = now(), revoked_reason = 'expired'
      where email_hash = c.email_hash and revoked_at is null and expires_at <= now();
    insert into public.work_email_confirmations (user_id, organization_id, email_domain, email_hash, scope, expires_at)
      values (p_user, c.organization_id, c.email_domain, c.email_hash,
        case when m.is_shared then 'network' else 'organization' end, now() + interval '365 days')
      returning id into new_id;
  exception when unique_violation then
    return 'in_use';
  end;
  update public.work_email_challenges set consumed_at = now() where id = c.id;
  insert into public.verification_audit_log (actor_id, action, target_type, target_id, metadata)
    values (p_user, 'work_email.confirmed', 'work_email', new_id,
      jsonb_build_object('organization_id', c.organization_id, 'scope', case when m.is_shared then 'network' else 'organization' end));
  return 'ok';
end;
$$;

-- Removes challenges that can no longer be used, so no digest outlives its purpose. Not scheduled here:
-- the jobs work runs it hourly.
create function private.purge_work_email_challenges()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.work_email_challenges
    where expires_at < now() - interval '1 day'
       or (consumed_at is not null and consumed_at < now() - interval '1 day')
       or (invalidated_at is not null and invalidated_at < now() - interval '1 day');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: nothing is open that is not named here
-- ---------------------------------------------------------------------------
revoke all on function
  private.consumer_mail_host(text), private.role_mailbox(text), private.work_email_problem(text),
  private.work_domain_match(text, uuid), private.member_ok(uuid), private.purge_work_email_challenges()
  from public, anon, authenticated;

revoke all on function
  public.work_email_organizations(), public.my_work_emails(), public.work_email_remove(uuid),
  public.work_email_start(text, uuid, uuid, text, text, text), public.work_email_confirm(text, uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.work_email_organizations(), public.my_work_emails(), public.work_email_remove(uuid)
  to authenticated;
-- The two keyed functions are callable without a session: the server holds the key, not the member.
grant execute on function
  public.work_email_start(text, uuid, uuid, text, text, text), public.work_email_confirm(text, uuid, uuid, text)
  to anon, authenticated;
