-- "My organization is not listed" (specification workflow U).
--
-- A member whose school, employer or professional authority is not in the registry can suggest it: a name,
-- a kind and, optionally, a public website. Nothing else is collected (no documents, no address, no free
-- text), so the form cannot be used to hand Medyra personal details.
--
-- The suggestion is a separate record from the registry. It issues no claim, authorizes no domain and
-- changes no entry. A reviewer resolves it in one of three ways:
--   created  the organization is added to the registry as UNCONFIRMED (it is not offered to members until
--            a person confirms it against an official source);
--   merged   the suggestion is the same organization as an existing entry;
--   declined with a reason from a fixed list.
-- The member sees the status and, when declined, the reason. They never see who resolved it.
--
-- Members cannot write this table. The two member functions and the reviewer function are security
-- definer; the reviewer one calls private.require_reviewer() and writes the audit log.

create table public.organization_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  name_key text not null,
  kind text not null,
  -- Untrusted. A reviewer reads it; nothing in the system follows it, fetches it or turns it into a domain.
  website text,
  status text not null default 'submitted',
  decline_reason text,
  resolved_organization_id uuid references public.verification_organizations (id) on delete set null,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint orq_name_plain check (
    char_length(name) between 3 and 200 and name !~ '[@<>]' and name !~* 'https?://' and name !~ '[[:cntrl:]]'
  ),
  constraint orq_kind_valid check (kind in (
    'university', 'cegep', 'college', 'vocational_centre', 'healthcare_network', 'healthcare_establishment',
    'clinic_or_pharmacy', 'research_organization', 'community_organization', 'staffing_agency', 'employer',
    'professional_authority'
  )),
  constraint orq_website_public check (
    website is null or (
      website like 'https://_%' and char_length(website) <= 300 and website !~ '[[:space:][:cntrl:]#]'
      and website !~ '^https://[^/]*@' and website !~* '(token|secret|signature|password|passwd|apikey|api_key|access_key|sig)='
    )
  ),
  constraint orq_status_valid check (status in ('submitted', 'created', 'merged', 'declined', 'withdrawn')),
  constraint orq_decline_reason_valid check (
    (status = 'declined') = (decline_reason is not null)
    and (decline_reason is null or decline_reason in (
      'cannot_identify', 'out_of_scope', 'duplicate_request', 'unsuitable_content', 'other'
    ))
  ),
  constraint orq_resolved_has_time check ((status in ('created', 'merged', 'declined')) = (resolved_at is not null))
);
create index orq_requester_idx on public.organization_requests (requester_id, created_at desc);
create index orq_queue_idx on public.organization_requests (status, created_at) where status = 'submitted';
create index orq_key_idx on public.organization_requests (name_key, kind) where status = 'submitted';
-- The same member suggesting the same thing twice while the first is still open.
create unique index orq_one_open on public.organization_requests (requester_id, name_key, kind) where status = 'submitted';

alter table public.organization_requests enable row level security;
revoke all on public.organization_requests from anon, authenticated;
-- A member sees their own requests, and only these columns (not the reviewer, the resolution or the key).
grant select (id, requester_id, name, kind, website, status, decline_reason, created_at, resolved_at)
  on public.organization_requests to authenticated;
create policy "organization requests: owner reads" on public.organization_requests
  for select to authenticated
  using (requester_id = (select auth.uid()) and (select private.is_member()));

-- ---------------------------------------------------------------------------
-- Member: suggest and withdraw
-- ---------------------------------------------------------------------------
-- Limits (spam guards, not moderation): 3 suggestions per member per rolling day, 5 open at once, and the
-- whole queue refuses new suggestions at 500 open so it cannot be flooded.
create function public.submit_organization_request(p_name text, p_kind text, p_website text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  nm text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  site text := nullif(btrim(coalesce(p_website, '')), '');
  new_id uuid;
begin
  if me is null or not private.is_member() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from public.organization_requests r where r.status = 'submitted') >= 500 then
    raise exception 'We cannot take new suggestions right now. Please try again later.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.organization_requests r where r.requester_id = me and r.created_at > now() - interval '24 hours') >= 3 then
    raise exception 'You have sent several suggestions today. Please try again tomorrow.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.organization_requests r where r.requester_id = me and r.status = 'submitted') >= 5 then
    raise exception 'You already have several suggestions waiting. Please wait for those to be reviewed.' using errcode = 'check_violation';
  end if;
  begin
    insert into public.organization_requests (requester_id, name, name_key, kind, website)
      values (me, nm, private.name_key(nm), p_kind, site)
      returning id into new_id;
  exception
    when unique_violation then
      raise exception 'You already suggested this organization. It is waiting for review.' using errcode = 'check_violation';
    when check_violation or not_null_violation then
      raise exception 'Check the form: a name of 3 to 200 characters without addresses or links, a kind from the list, and a public https website (optional).' using errcode = 'check_violation';
  end;
  insert into public.verification_audit_log (actor_id, action, target_type, target_id, metadata)
    values (me, 'registry.request_submitted', 'organization_request', new_id, jsonb_build_object('kind', p_kind));
  return new_id;
end;
$$;

create function public.withdraw_organization_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not private.is_member() then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.organization_requests set status = 'withdrawn'
    where id = p_request and requester_id = me and status = 'submitted';
  if not found then
    raise exception 'That suggestion cannot be withdrawn.' using errcode = 'no_data_found';
  end if;
  insert into public.verification_audit_log (actor_id, action, target_type, target_id, metadata)
    values (me, 'registry.request_withdrawn', 'organization_request', p_request, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviewer: queue and resolution
-- ---------------------------------------------------------------------------
-- same_name_open counts open suggestions with the same name and kind from anyone: a spike is a sign of
-- spam or of a real gap, and either way one decision (p_apply_to_same_name) can settle them together.
create function public.registry_admin_requests(p_status text default 'submitted', p_limit integer default 100)
returns table (
  id uuid, requester_id uuid, name text, kind text, website text, status text, decline_reason text,
  resolved_organization_id uuid, created_at timestamptz, resolved_at timestamptz, same_name_open integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  return query
    select r.id, r.requester_id, r.name, r.kind, r.website, r.status, r.decline_reason, r.resolved_organization_id,
           r.created_at, r.resolved_at,
           (select count(*)::integer from public.organization_requests x
              where x.status = 'submitted' and x.name_key = r.name_key and x.kind = r.kind)
    from public.organization_requests r
    where r.status = coalesce(p_status, 'submitted')
    order by r.created_at
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

create function public.resolve_organization_request(
  p_request uuid, p_action text, p_organization uuid default null, p_reason text default null,
  p_apply_to_same_name boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_reviewer();
  r public.organization_requests;
  target uuid;
  final_status text;
begin
  if p_action not in ('create', 'merge', 'decline') then
    raise exception 'Choose create, merge or decline.' using errcode = 'check_violation';
  end if;
  select * into r from public.organization_requests where id = p_request for update;
  if not found or r.status <> 'submitted' then
    raise exception 'That suggestion is not waiting for review.' using errcode = 'no_data_found';
  end if;
  if r.requester_id = me then
    raise exception 'You cannot resolve your own suggestion.' using errcode = 'insufficient_privilege';
  end if;

  if p_action = 'decline' then
    if p_reason is null or p_reason not in ('cannot_identify', 'out_of_scope', 'duplicate_request', 'unsuitable_content', 'other') then
      raise exception 'Choose a reason from the list.' using errcode = 'check_violation';
    end if;
    final_status := 'declined';
  elsif p_action = 'merge' then
    if not exists (select 1 from public.verification_organizations o where o.id = p_organization and o.status <> 'inactive') then
      raise exception 'Choose an existing entry that is still listed.' using errcode = 'check_violation';
    end if;
    target := p_organization;
    final_status := 'merged';
  else
    begin
      insert into public.verification_organizations (slug, kind, name, suggested_url, steward_note)
        values (private.org_slug(r.name), r.kind, r.name, r.website,
                'Created from a member suggestion. Unconfirmed: find the official source before confirming. The suggested website is untrusted.')
        returning id into target;
    exception when unique_violation then
      raise exception 'An entry with that name already exists. Merge with it instead.' using errcode = 'check_violation';
    end;
    final_status := 'created';
  end if;

  update public.organization_requests
    set status = final_status,
        decline_reason = case when p_action = 'decline' then p_reason end,
        resolved_organization_id = target, resolved_by = me, resolved_at = now()
    where status = 'submitted'
      and (id = p_request or (coalesce(p_apply_to_same_name, false) and name_key = r.name_key and kind = r.kind and requester_id <> me));
  perform private.vaudit('registry.request_' || final_status, 'organization_request', p_request,
    jsonb_build_object('organization', target, 'reason', p_reason, 'same_name', coalesce(p_apply_to_same_name, false)));
  return target;
end;
$$;

revoke execute on function
  public.submit_organization_request(text, text, text), public.withdraw_organization_request(uuid),
  public.registry_admin_requests(text, integer),
  public.resolve_organization_request(uuid, text, uuid, text, boolean)
  from public, anon;
grant execute on function
  public.submit_organization_request(text, text, text), public.withdraw_organization_request(uuid),
  public.registry_admin_requests(text, integer),
  public.resolve_organization_request(uuid, text, uuid, text, boolean)
  to authenticated;
