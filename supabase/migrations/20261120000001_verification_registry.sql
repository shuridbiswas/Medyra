-- Verification registry: organizations of every kind (schools, employers, healthcare organizations,
-- professional authorities), their sites and email domains, and the sources that back each fact.
--
-- What this adds, and what it deliberately does not.
--
--   * registry_sources          Where a fact came from: publisher, URL, the narrow fact it supports, when it
--                               was retrieved, who checked it and when the next check is due.
--   * verification_organizations Every organization the verification feature may name. academic_institutions
--                               stays the table the student flow reads; each of its rows is mirrored here
--                               (academic_institution_id) so there is one list to steward, not two.
--   * organization_sites        Campuses and facilities. A site never identifies an employer by itself.
--   * organization_domains      Hostnames with a purpose and the populations the host may speak for. A host is
--                               matched exactly: no subdomains, no wildcards, nothing inferred from a name.
--
-- Status of every entry: unconfirmed (listed, usable for nothing) -> confirmed (a person checked an official
-- source; usable until its review date) or inactive (retired, final). A confirmed entry whose review date has
-- passed is treated as unconfirmed everywhere it is used ("fail closed"); nothing flips its status in the
-- background, so the stewardship list shows it as overdue instead of it quietly disappearing.
--
-- Nobody but a reviewer writes to any of this. There is no client write grant: every change is a security
-- definer function that calls private.require_reviewer() (administrator, plus the authenticator-app rule when
-- it is switched on) and writes the append-only audit log in the same transaction.
--
-- Nothing in this file confirms anything. The rows it seeds are unconfirmed, carry no confirmed domain and
-- make no claim that an institution integration exists.

-- ---------------------------------------------------------------------------
-- Small pure helpers
-- ---------------------------------------------------------------------------

-- The only host spelling the registry stores or matches: lower-case ASCII (punycode for international
-- names), dot-separated labels, a letters-only final label. Anything else returns null, which never matches.
-- A trailing dot, a port, a wildcard, an IP address, whitespace and non-ASCII characters are all refused.
create function private.normalize_hostname(p_host text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_host is null or length(p_host) > 253 then null
    -- Printable ASCII only, checked before lower-casing: some non-ASCII letters (the Kelvin sign) lower-case
    -- to plain ASCII and would otherwise pass for the host they imitate.
    when p_host !~ '^[ -~]+$' then null
    when lower(p_host) ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$' then lower(p_host)
    else null
  end
$$;

-- The host of one plain address ("name@host"), or null. Exactly one @, no spaces or control characters.
create function private.email_host(p_address text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_address is null or length(p_address) > 254 then null
    when p_address ~ '[[:space:][:cntrl:]]' then null
    when length(p_address) - length(replace(p_address, '@', '')) <> 1 then null
    when split_part(p_address, '@', 1) = '' or length(split_part(p_address, '@', 1)) > 64 then null
    else private.normalize_hostname(split_part(p_address, '@', 2))
  end
$$;

-- A comparison key for names: case, accents, spacing and common punctuation are ignored.
create function private.name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_name, '')),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ’''-',
      'aaaaaaceeeeiiiinooooouuuuyyoa   '),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create function private.org_slug(p_name text)
returns text
language sql
volatile
set search_path = ''
as $$
  select coalesce(nullif(left(btrim(regexp_replace(private.name_key(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 40), ''), 'org')
         || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
$$;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------
create table public.registry_sources (
  id uuid primary key default gen_random_uuid(),
  publisher text not null,
  url text not null,
  -- The one fact this page supports, in a sentence. Not a summary of the page.
  supported_fact text not null,
  -- How far Medyra has taken this source (specification 3.1). DISCOVERED means someone listed it.
  readiness text not null default 'DISCOVERED',
  retrieved_on date,
  status text not null default 'unconfirmed',
  checked_by uuid references public.profiles (id) on delete set null,
  checked_at timestamptz,
  review_due_at timestamptz,
  created_at timestamptz not null default now(),
  constraint rs_publisher_length check (char_length(publisher) between 2 and 200),
  constraint rs_fact_length check (char_length(supported_fact) between 5 and 300),
  -- A public page only: no whitespace, no fragment, no credentials in the address, no token-looking query.
  constraint rs_url_public check (
    url like 'https://%' and char_length(url) <= 500
    and url !~ '[[:space:]#]' and url !~ '^https://[^/]*@'
    and url !~* '(token|secret|signature|password|passwd|apikey|api_key|access_key|sig)='
  ),
  constraint rs_readiness_valid check (readiness in (
    'DISCOVERED', 'SOURCE_REVIEWED', 'CONFIGURED', 'CONTRACT_TESTED', 'LIVE_VALIDATED',
    'MANUAL_ONLY', 'PERMISSION_REQUIRED', 'UNAVAILABLE', 'RETIRED'
  )),
  constraint rs_status_valid check (status in ('unconfirmed', 'confirmed', 'inactive')),
  constraint rs_confirmed_has_review check (status <> 'confirmed' or (checked_at is not null and review_due_at is not null))
);
create index rs_due_idx on public.registry_sources (review_due_at) where status = 'confirmed';

-- ---------------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------------
create table public.verification_organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  kind text not null,
  -- The name staff recognise. name_en / name_fr are the official names; both are needed to confirm.
  name text not null,
  name_en text,
  name_fr text,
  -- Legacy and contemporary names. A merger never deletes the old name.
  aliases text[] not null default '{}',
  parent_id uuid references public.verification_organizations (id) on delete restrict,
  jurisdiction text not null default 'QC',
  municipality text,
  official_url text,
  -- A member's suggestion. Untrusted: never used for a domain, a claim or a link.
  suggested_url text,
  external_id_scheme text,
  external_id text,
  academic_institution_id uuid unique references public.academic_institutions (id) on delete set null,
  status text not null default 'unconfirmed',
  source_id uuid references public.registry_sources (id) on delete restrict,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_due_at timestamptz,
  steward_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vo_slug_valid check (slug ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$' and char_length(slug) <= 80),
  constraint vo_kind_valid check (kind in (
    'university', 'cegep', 'college', 'vocational_centre', 'healthcare_network', 'healthcare_establishment',
    'clinic_or_pharmacy', 'research_organization', 'community_organization', 'staffing_agency', 'employer',
    'professional_authority'
  )),
  constraint vo_name_length check (char_length(name) between 2 and 200),
  constraint vo_names_length check (
    (name_en is null or char_length(name_en) between 2 and 200) and (name_fr is null or char_length(name_fr) between 2 and 200)
  ),
  constraint vo_aliases_bounded check (cardinality(aliases) <= 20 and octet_length(array_to_string(aliases, ' ')) <= 2000),
  constraint vo_not_own_parent check (parent_id is null or parent_id <> id),
  constraint vo_urls_https check (
    (official_url is null or (official_url like 'https://%' and char_length(official_url) <= 300 and official_url !~ '[[:space:]]'))
    and (suggested_url is null or (suggested_url like 'https://%' and char_length(suggested_url) <= 300 and suggested_url !~ '[[:space:]]'))
  ),
  constraint vo_external_pair check ((external_id is null) = (external_id_scheme is null)),
  constraint vo_note_length check (steward_note is null or char_length(steward_note) <= 1000),
  constraint vo_status_valid check (status in ('unconfirmed', 'confirmed', 'inactive')),
  -- A confirmed entry has both official names, a confirmed-by-a-person source and a next review date.
  constraint vo_confirmed_complete check (
    status <> 'confirmed'
    or (name_en is not null and name_fr is not null and source_id is not null
        and reviewed_at is not null and review_due_at is not null)
  )
);
create unique index vo_external_unique on public.verification_organizations (external_id_scheme, external_id)
  where external_id is not null;
create unique index vo_same_name_unique on public.verification_organizations
  (kind, private.name_key(name), coalesce(municipality, ''))
  where status <> 'inactive';
create index vo_parent_idx on public.verification_organizations (parent_id);
create index vo_due_idx on public.verification_organizations (review_due_at) where status = 'confirmed';

-- A parent chain must not loop.
create function private.guard_organization()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  hop uuid := new.parent_id;
  depth integer := 0;
begin
  while hop is not null loop
    depth := depth + 1;
    if hop = new.id or depth > 10 then
      raise exception 'An organization cannot be its own ancestor.' using errcode = 'check_violation';
    end if;
    select o.parent_id into hop from public.verification_organizations o where o.id = hop;
  end loop;
  new.updated_at := now();
  return new;
end;
$$;
create trigger vo_guard before insert or update on public.verification_organizations
  for each row execute function private.guard_organization();

-- ---------------------------------------------------------------------------
-- Sites (campuses, facilities)
-- ---------------------------------------------------------------------------
create table public.organization_sites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.verification_organizations (id) on delete cascade,
  kind text not null default 'facility',
  name text not null,
  municipality text,
  region text,
  status text not null default 'unconfirmed',
  source_id uuid references public.registry_sources (id) on delete restrict,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_due_at timestamptz,
  created_at timestamptz not null default now(),
  constraint os_kind_valid check (kind in ('campus', 'facility', 'clinic', 'office')),
  constraint os_name_length check (char_length(name) between 2 and 200),
  constraint os_status_valid check (status in ('unconfirmed', 'confirmed', 'inactive')),
  constraint os_confirmed_complete check (
    status <> 'confirmed' or (source_id is not null and reviewed_at is not null and review_due_at is not null)
  )
);
create index os_org_idx on public.organization_sites (organization_id);

-- ---------------------------------------------------------------------------
-- Domains
-- ---------------------------------------------------------------------------
create table public.organization_domains (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.verification_organizations (id) on delete cascade,
  hostname text not null,
  purpose text not null,
  -- Who this host may speak for. Empty means nobody, which a confirmed row may not be.
  populations text[] not null default '{}',
  -- True only when the same host is deliberately confirmed for more than one organization (a network
  -- domain). Such a host can never say which facility or employer a person belongs to.
  is_shared boolean not null default false,
  population_note text,
  status text not null default 'unconfirmed',
  source_id uuid references public.registry_sources (id) on delete restrict,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_due_at timestamptz,
  created_at timestamptz not null default now(),
  constraint od_hostname_canonical check (hostname = private.normalize_hostname(hostname)),
  constraint od_purpose_valid check (purpose in ('school_email', 'work_email')),
  constraint od_populations_valid check (populations <@ array[
    'student', 'faculty', 'staff', 'employee', 'trainee', 'researcher', 'alumni', 'affiliate', 'contractor', 'volunteer'
  ]::text[]),
  constraint od_note_length check (population_note is null or char_length(population_note) <= 500),
  constraint od_status_valid check (status in ('unconfirmed', 'confirmed', 'inactive')),
  constraint od_confirmed_complete check (
    status <> 'confirmed'
    or (source_id is not null and reviewed_at is not null and review_due_at is not null and cardinality(populations) > 0)
  ),
  constraint od_unique_row unique (organization_id, hostname, purpose)
);
-- One confirmed owner per host and purpose, unless the host is explicitly shared.
create unique index od_one_confirmed_owner on public.organization_domains (hostname, purpose)
  where status = 'confirmed' and not is_shared;
create index od_host_idx on public.organization_domains (hostname);
create index od_due_idx on public.organization_domains (review_due_at) where status = 'confirmed';

-- Two organizations can hold the same confirmed host only when both are marked shared. The unique index
-- above covers the plain case; this covers a shared row set back to unshared, whoever writes it.
create function private.guard_domain_ownership()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'confirmed' and exists (
    select 1 from public.organization_domains x
    where x.hostname = new.hostname and x.purpose = new.purpose and x.id <> new.id
      and x.status = 'confirmed' and x.organization_id <> new.organization_id
      and not (x.is_shared and new.is_shared)
  ) then
    raise exception 'That host is already confirmed for another organization. Mark both as shared first, or retire one.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger od_guard_ownership before insert or update on public.organization_domains
  for each row execute function private.guard_domain_ownership();

-- ---------------------------------------------------------------------------
-- Link from a verification method to the source that documents it
-- ---------------------------------------------------------------------------
-- A method with a linked source is available only while that source is confirmed and within its review
-- date. Methods with no link keep behaving as before (the stewardship list names them).
alter table public.institution_verification_methods
  add column source_id uuid references public.registry_sources (id) on delete restrict;

-- Once linked, the link moves only through registry_link_method_source(), so it cannot be dropped to
-- escape the review date.
create function private.guard_method_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.source_id is not null and new.source_id is distinct from old.source_id
     and coalesce(current_setting('registry.linking', true), '') <> 'on' then
    raise exception 'Use the registry to change which source documents a method.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger ivm_guard_source before update on public.institution_verification_methods
  for each row execute function private.guard_method_source();

-- New requests only: a method whose linked source is not confirmed and current cannot be started. An
-- attestation reviewed by a person (OFFICIAL_ATTESTATION_REVIEW) names no institutional procedure and
-- stays open, so every member keeps a route. Requests already open are untouched. This is a trigger, not a
-- change to start_student_verification, so it holds for every way a request can be created.
create function private.require_fresh_method_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.method <> 'OFFICIAL_ATTESTATION_REVIEW' and exists (
    select 1
    from public.institution_verification_methods m
    join public.registry_sources s on s.id = m.source_id
    where m.institution_id = new.institution_id
      and m.method = new.method
      and (s.status <> 'confirmed' or s.review_due_at is null or s.review_due_at <= now())
  ) then
    raise exception 'That verification method is not available for this institution right now. Its source is waiting for a review.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger svr_method_source_fresh before insert on public.student_verification_requests
  for each row execute function private.require_fresh_method_source();

-- Every school the student flow lists is an organization in the registry too. Reviewers add schools to
-- academic_institutions in SQL; this keeps the registry from drifting. The mirror is unconfirmed.
create function private.mirror_institution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.verification_organizations
    (slug, kind, name, name_en, name_fr, municipality, official_url, academic_institution_id)
  values (new.slug, new.kind, new.name, new.name_en, new.name_fr, new.city, new.website, new.id)
  on conflict do nothing;
  return new;
end;
$$;
create trigger academic_institutions_mirror after insert on public.academic_institutions
  for each row execute function private.mirror_institution();

-- Existing schools. Unconfirmed: the registry has not yet checked who they are.
insert into public.verification_organizations
  (slug, kind, name, name_en, name_fr, municipality, official_url, academic_institution_id)
select i.slug, i.kind, i.name, i.name_en, i.name_fr, i.city, i.website, i.id
from public.academic_institutions i
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Read access and grants. Reviewers work through the functions below.
-- ---------------------------------------------------------------------------
alter table public.registry_sources enable row level security;
alter table public.verification_organizations enable row level security;
alter table public.organization_sites enable row level security;
alter table public.organization_domains enable row level security;

revoke all on public.registry_sources, public.verification_organizations, public.organization_sites,
  public.organization_domains from anon, authenticated;

-- Members see only confirmed organizations and sites, and only the public columns. Sources, domains,
-- review dates, reviewer ids, notes and suggestions are staff-only (read through the functions).
grant select (id, slug, kind, name, name_en, name_fr, aliases, parent_id, jurisdiction, municipality, official_url, status)
  on public.verification_organizations to authenticated;
grant select (id, organization_id, kind, name, municipality, region, status)
  on public.organization_sites to authenticated;

create policy "organizations: members read confirmed" on public.verification_organizations
  for select to authenticated
  using ((select private.is_member()) and status = 'confirmed');

create policy "sites: members read confirmed" on public.organization_sites
  for select to authenticated
  using (
    (select private.is_member()) and status = 'confirmed'
    and exists (select 1 from public.verification_organizations o where o.id = organization_id and o.status = 'confirmed')
  );

-- ---------------------------------------------------------------------------
-- Matching (what later claims may rely on)
-- ---------------------------------------------------------------------------
-- True only if this exact host is confirmed for this organization and purpose (and, when asked, population),
-- and the host, the organization and the source are each confirmed and inside their review date. A
-- non-member, a stale entry, a different organization, a look-alike host: false.
create function public.registry_domain_allows(
  p_hostname text, p_purpose text, p_organization uuid, p_population text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_member() and exists (
    select 1
    from public.organization_domains d
    join public.verification_organizations o on o.id = d.organization_id
    join public.registry_sources s on s.id = d.source_id
    where d.hostname = private.normalize_hostname(p_hostname)
      and d.purpose = p_purpose
      and d.organization_id = p_organization
      and d.status = 'confirmed' and d.review_due_at > now()
      and o.status = 'confirmed' and o.review_due_at > now()
      and s.status = 'confirmed' and s.review_due_at > now()
      and (p_population is null or p_population = any (d.populations))
  )
$$;

-- The same for one address ("name@host"). An address that is not a single plain address never matches.
create function public.registry_address_allows(
  p_address text, p_purpose text, p_organization uuid, p_population text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.registry_domain_allows(private.email_host(p_address), p_purpose, p_organization, p_population), false)
$$;

-- Which organizations a host is confirmed for. More than one row means a shared host, which can name a
-- network but never a facility or an employer on its own.
create function public.registry_domain_lookup(p_hostname text, p_purpose text)
returns table (organization_id uuid, is_shared boolean, populations text[])
language sql
stable
security definer
set search_path = ''
as $$
  select d.organization_id, d.is_shared, d.populations
  from public.organization_domains d
  join public.verification_organizations o on o.id = d.organization_id
  join public.registry_sources s on s.id = d.source_id
  where private.is_member()
    and d.hostname = private.normalize_hostname(p_hostname)
    and d.purpose = p_purpose
    and d.status = 'confirmed' and d.review_due_at > now()
    and o.status = 'confirmed' and o.review_due_at > now()
    and s.status = 'confirmed' and s.review_due_at > now()
$$;

-- ---------------------------------------------------------------------------
-- Reviewer functions: add
-- ---------------------------------------------------------------------------
create function public.registry_add_source(
  p_publisher text, p_url text, p_fact text, p_readiness text default 'DISCOVERED', p_retrieved_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  perform private.require_reviewer();
  insert into public.registry_sources (publisher, url, supported_fact, readiness, retrieved_on)
    values (btrim(p_publisher), btrim(p_url), btrim(p_fact), coalesce(p_readiness, 'DISCOVERED'), p_retrieved_on)
    returning id into sid;
  perform private.vaudit('registry.add', 'source', sid, '{}');
  return sid;
exception when check_violation then
  raise exception 'Check the source: a public https address, a short fact, and a known readiness value.' using errcode = 'check_violation';
end;
$$;

create function public.registry_add_organization(
  p_kind text, p_name text, p_name_en text default null, p_name_fr text default null,
  p_aliases text[] default '{}', p_parent uuid default null, p_municipality text default null,
  p_official_url text default null, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform private.require_reviewer();
  insert into public.verification_organizations
    (slug, kind, name, name_en, name_fr, aliases, parent_id, municipality, official_url, steward_note)
    values (private.org_slug(p_name), p_kind, btrim(p_name), nullif(btrim(p_name_en), ''), nullif(btrim(p_name_fr), ''),
            coalesce(p_aliases, '{}'), p_parent, nullif(btrim(p_municipality), ''), nullif(btrim(p_official_url), ''),
            nullif(btrim(p_note), ''))
    returning id into new_id;
  perform private.vaudit('registry.add', 'organization', new_id, jsonb_build_object('kind', p_kind));
  return new_id;
exception
  when unique_violation then
    raise exception 'An entry with that name already exists.' using errcode = 'check_violation';
  when check_violation then
    raise exception 'Check the organization: a known kind, a name of 2 to 200 characters and a public https address.' using errcode = 'check_violation';
end;
$$;

-- Editing a confirmed entry sends it back to unconfirmed: the facts changed, so a person checks again.
create function public.registry_edit_organization(
  p_id uuid, p_name text, p_name_en text, p_name_fr text, p_aliases text[], p_parent uuid,
  p_municipality text, p_official_url text, p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  update public.verification_organizations
    set name = btrim(p_name), name_en = nullif(btrim(p_name_en), ''), name_fr = nullif(btrim(p_name_fr), ''),
        aliases = coalesce(p_aliases, '{}'), parent_id = p_parent, municipality = nullif(btrim(p_municipality), ''),
        official_url = nullif(btrim(p_official_url), ''), steward_note = nullif(btrim(p_note), ''),
        status = case when status = 'confirmed' then 'unconfirmed' else status end
    where id = p_id and status <> 'inactive';
  if not found then
    raise exception 'That organization is not open for editing.' using errcode = 'no_data_found';
  end if;
  perform private.vaudit('registry.edit', 'organization', p_id, '{}');
exception
  when unique_violation then
    raise exception 'An entry with that name already exists.' using errcode = 'check_violation';
  when check_violation then
    raise exception 'Check the organization: a name of 2 to 200 characters, a public https address, no loops in the parent chain.' using errcode = 'check_violation';
end;
$$;

create function public.registry_add_site(
  p_organization uuid, p_kind text, p_name text, p_municipality text default null, p_region text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
begin
  perform private.require_reviewer();
  if not exists (select 1 from public.verification_organizations o where o.id = p_organization and o.status <> 'inactive') then
    raise exception 'Choose an organization that is still listed.' using errcode = 'no_data_found';
  end if;
  insert into public.organization_sites (organization_id, kind, name, municipality, region)
    values (p_organization, coalesce(p_kind, 'facility'), btrim(p_name), nullif(btrim(p_municipality), ''), nullif(btrim(p_region), ''))
    returning id into sid;
  perform private.vaudit('registry.add', 'site', sid, '{}');
  return sid;
exception when check_violation then
  raise exception 'Check the site: a known kind and a name of 2 to 200 characters.' using errcode = 'check_violation';
end;
$$;

-- A host is stored exactly as the registry matches it. Look-alikes, subdomains of a listed host, trailing
-- dots, wildcards, ports and non-ASCII names cannot be added, so they cannot be confirmed by accident.
create function public.registry_add_domain(
  p_organization uuid, p_hostname text, p_purpose text, p_populations text[] default '{}', p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  did uuid;
  host text := private.normalize_hostname(btrim(p_hostname));
begin
  perform private.require_reviewer();
  if host is null then
    raise exception 'Enter the host in plain lower-case form, such as school.example. International names go in as xn-- (punycode).'
      using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.verification_organizations o where o.id = p_organization and o.status <> 'inactive') then
    raise exception 'Choose an organization that is still listed.' using errcode = 'no_data_found';
  end if;
  begin
    insert into public.organization_domains (organization_id, hostname, purpose, populations, population_note)
      values (p_organization, host, p_purpose, coalesce(p_populations, '{}'), nullif(btrim(p_note), ''))
      returning id into did;
  exception
    when unique_violation then
      raise exception 'That host is already listed for this organization and purpose.' using errcode = 'check_violation';
    when check_violation then
      raise exception 'Check the domain: a known purpose, known populations and a short note.' using errcode = 'check_violation';
  end;
  perform private.vaudit('registry.add', 'domain', did, jsonb_build_object('purpose', p_purpose));
  return did;
end;
$$;

-- Two organizations may confirm one host only when both are marked shared on purpose.
create function public.registry_set_domain_shared(p_domain uuid, p_shared boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  update public.organization_domains set is_shared = coalesce(p_shared, false)
    where id = p_domain and status <> 'inactive';
  if not found then
    raise exception 'That domain is not open for editing.' using errcode = 'no_data_found';
  end if;
  perform private.vaudit('registry.shared', 'domain', p_domain, jsonb_build_object('shared', coalesce(p_shared, false)));
exception when unique_violation then
  raise exception 'That host is confirmed for another organization as its own. Retire or share that one first.' using errcode = 'check_violation';
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviewer function: confirm, renew or retire one entry
-- ---------------------------------------------------------------------------
-- confirm: unconfirmed -> confirmed. renew: a confirmed entry (current or overdue) is checked again.
-- deactivate: unconfirmed or confirmed -> inactive, effective at once (misuse, a change, a mistake).
-- Everything except a source needs a confirmed source that is itself inside its review date: a fact is only
-- as current as the page behind it.
create function public.registry_review(
  p_entity text, p_id uuid, p_outcome text, p_source uuid default null, p_days integer default 180
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.require_reviewer();
  due timestamptz;
  org public.verification_organizations;
  dom public.organization_domains;
  n integer;
begin
  if p_entity not in ('source', 'organization', 'site', 'domain') or p_outcome not in ('confirm', 'renew', 'deactivate') then
    raise exception 'Choose what to review and what to do.' using errcode = 'check_violation';
  end if;
  if p_days is null or p_days not between 30 and 365 then
    raise exception 'The next review must be between 30 and 365 days away.' using errcode = 'check_violation';
  end if;
  due := now() + make_interval(days => p_days);

  if p_entity <> 'source' and p_outcome in ('confirm', 'renew') then
    if not exists (
      select 1 from public.registry_sources s
      where s.id = p_source and s.status = 'confirmed' and s.review_due_at > now()
    ) then
      raise exception 'Choose a confirmed source that is not overdue for review.' using errcode = 'check_violation';
    end if;
  end if;

  if p_entity = 'source' then
    if p_outcome = 'deactivate' then
      update public.registry_sources set status = 'inactive' where id = p_id and status <> 'inactive';
    elsif p_outcome = 'confirm' then
      update public.registry_sources set status = 'confirmed', checked_by = me, checked_at = now(), review_due_at = due
        where id = p_id and status = 'unconfirmed';
    else
      update public.registry_sources set checked_by = me, checked_at = now(), review_due_at = due
        where id = p_id and status = 'confirmed';
    end if;
    get diagnostics n = row_count;

  elsif p_entity = 'organization' then
    if p_outcome = 'deactivate' then
      update public.verification_organizations set status = 'inactive', reviewed_by = me, reviewed_at = now()
        where id = p_id and status <> 'inactive';
    else
      select * into org from public.verification_organizations where id = p_id for update;
      if found and p_outcome = 'confirm' and (org.name_en is null or org.name_fr is null) then
        raise exception 'Both the English and the French official name are needed before confirming.' using errcode = 'check_violation';
      end if;
      update public.verification_organizations
        set status = 'confirmed', source_id = p_source, reviewed_by = me, reviewed_at = now(), review_due_at = due
        where id = p_id and status = case when p_outcome = 'confirm' then 'unconfirmed' else 'confirmed' end;
    end if;
    get diagnostics n = row_count;

  elsif p_entity = 'site' then
    if p_outcome = 'deactivate' then
      update public.organization_sites set status = 'inactive', reviewed_by = me, reviewed_at = now()
        where id = p_id and status <> 'inactive';
    else
      if not exists (
        select 1 from public.organization_sites x join public.verification_organizations o on o.id = x.organization_id
        where x.id = p_id and o.status = 'confirmed' and o.review_due_at > now()
      ) then
        raise exception 'Confirm the organization first (it must be confirmed and not overdue).' using errcode = 'check_violation';
      end if;
      update public.organization_sites
        set status = 'confirmed', source_id = p_source, reviewed_by = me, reviewed_at = now(), review_due_at = due
        where id = p_id and status = case when p_outcome = 'confirm' then 'unconfirmed' else 'confirmed' end;
    end if;
    get diagnostics n = row_count;

  else
    if p_outcome = 'deactivate' then
      update public.organization_domains set status = 'inactive', reviewed_by = me, reviewed_at = now()
        where id = p_id and status <> 'inactive';
    else
      select * into dom from public.organization_domains where id = p_id for update;
      if found then
        if not exists (
          select 1 from public.verification_organizations o
          where o.id = dom.organization_id and o.status = 'confirmed' and o.review_due_at > now()
        ) then
          raise exception 'Confirm the organization first (it must be confirmed and not overdue).' using errcode = 'check_violation';
        end if;
        if cardinality(dom.populations) = 0 then
          raise exception 'Say which populations this host may speak for before confirming it.' using errcode = 'check_violation';
        end if;
        if exists (
          select 1 from public.organization_domains x
          where x.hostname = dom.hostname and x.purpose = dom.purpose and x.id <> dom.id
            and x.status = 'confirmed' and x.organization_id <> dom.organization_id
            and not (x.is_shared and dom.is_shared)
        ) then
          raise exception 'That host is already confirmed for another organization. Mark both as shared first, or retire one.' using errcode = 'check_violation';
        end if;
      end if;
      update public.organization_domains
        set status = 'confirmed', source_id = p_source, reviewed_by = me, reviewed_at = now(), review_due_at = due
        where id = p_id and status = case when p_outcome = 'confirm' then 'unconfirmed' else 'confirmed' end;
    end if;
    get diagnostics n = row_count;
  end if;

  if n = 0 then
    raise exception 'Nothing to do: that entry is not in the right state for this step.' using errcode = 'no_data_found';
  end if;
  perform private.vaudit('registry.' || p_outcome, p_entity, p_id, jsonb_build_object('days', p_days, 'source', p_source));
end;
$$;

-- Ties a method to the confirmed source that documents it. Once linked, a stale source closes the method
-- for new requests.
create function public.registry_link_method_source(p_institution uuid, p_method text, p_source uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  if not exists (
    select 1 from public.registry_sources s where s.id = p_source and s.status = 'confirmed' and s.review_due_at > now()
  ) then
    raise exception 'Choose a confirmed source that is not overdue for review.' using errcode = 'check_violation';
  end if;
  perform set_config('registry.linking', 'on', true);
  update public.institution_verification_methods set source_id = p_source
    where institution_id = p_institution and method = p_method;
  if not found then
    raise exception 'That institution has no such method in the registry.' using errcode = 'no_data_found';
  end if;
  perform private.vaudit('registry.link_method', 'institution', p_institution, jsonb_build_object('method', p_method, 'source', p_source));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviewer functions: lists
-- ---------------------------------------------------------------------------
create function public.registry_admin_sources(p_limit integer default 200)
returns table (
  id uuid, publisher text, url text, supported_fact text, readiness text, retrieved_on date, status text,
  checked_by uuid, checked_at timestamptz, review_due_at timestamptz, overdue boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  return query
    select s.id, s.publisher, s.url, s.supported_fact, s.readiness, s.retrieved_on, s.status,
           s.checked_by, s.checked_at, s.review_due_at, (s.status = 'confirmed' and s.review_due_at <= now())
    from public.registry_sources s
    order by s.status, s.publisher, s.created_at
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

create function public.registry_admin_organizations(
  p_status text default null, p_search text default null, p_limit integer default 200
)
returns table (
  id uuid, slug text, kind text, name text, name_en text, name_fr text, aliases text[], parent_id uuid,
  municipality text, official_url text, suggested_url text, status text, source_id uuid, source_url text,
  reviewed_at timestamptz, review_due_at timestamptz, overdue boolean, steward_note text,
  academic_institution_id uuid, domain_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  key text := nullif(private.name_key(p_search), '');
begin
  perform private.require_reviewer();
  return query
    select o.id, o.slug, o.kind, o.name, o.name_en, o.name_fr, o.aliases, o.parent_id, o.municipality,
           o.official_url, o.suggested_url, o.status, o.source_id, s.url, o.reviewed_at, o.review_due_at,
           (o.status = 'confirmed' and o.review_due_at <= now()), o.steward_note, o.academic_institution_id,
           (select count(*)::integer from public.organization_domains d where d.organization_id = o.id and d.status <> 'inactive')
    from public.verification_organizations o
    left join public.registry_sources s on s.id = o.source_id
    where (p_status is null or o.status = p_status)
      and (key is null or private.name_key(o.name) like '%' || key || '%'
           or exists (select 1 from unnest(o.aliases) a where private.name_key(a) like '%' || key || '%'))
    order by o.status, o.kind, o.name
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

create function public.registry_admin_domains(p_organization uuid)
returns table (
  id uuid, hostname text, purpose text, populations text[], is_shared boolean, population_note text, status text,
  source_id uuid, reviewed_at timestamptz, review_due_at timestamptz, overdue boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  return query
    select d.id, d.hostname, d.purpose, d.populations, d.is_shared, d.population_note, d.status, d.source_id,
           d.reviewed_at, d.review_due_at, (d.status = 'confirmed' and d.review_due_at <= now())
    from public.organization_domains d
    where d.organization_id = p_organization
    order by d.status, d.hostname;
end;
$$;

create function public.registry_admin_sites(p_organization uuid)
returns table (
  id uuid, kind text, name text, municipality text, region text, status text, source_id uuid,
  reviewed_at timestamptz, review_due_at timestamptz, overdue boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  return query
    select x.id, x.kind, x.name, x.municipality, x.region, x.status, x.source_id, x.reviewed_at, x.review_due_at,
           (x.status = 'confirmed' and x.review_due_at <= now())
    from public.organization_sites x
    where x.organization_id = p_organization
    order by x.status, x.name;
end;
$$;

-- The stewardship list: confirmed entries whose review date has passed (they no longer count for anything),
-- methods held shut by an overdue source, and methods that cite a source page but have no registry link.
-- With p_include_unreviewed, entries nobody has confirmed yet are listed too.
create function public.registry_stewardship_due(p_include_unreviewed boolean default false)
returns table (entity text, id uuid, label text, status text, due_at timestamptz, reason text, blocks_use boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_reviewer();
  return query
    select 'source'::text, s.id, s.publisher || ': ' || s.supported_fact, s.status, s.review_due_at, 'overdue'::text, true
      from public.registry_sources s where s.status = 'confirmed' and s.review_due_at <= now()
    union all
    select 'organization', o.id, o.name, o.status, o.review_due_at, 'overdue', true
      from public.verification_organizations o where o.status = 'confirmed' and o.review_due_at <= now()
    union all
    select 'site', x.id, x.name, x.status, x.review_due_at, 'overdue', true
      from public.organization_sites x where x.status = 'confirmed' and x.review_due_at <= now()
    union all
    select 'domain', d.id, d.hostname, d.status, d.review_due_at, 'overdue', true
      from public.organization_domains d where d.status = 'confirmed' and d.review_due_at <= now()
    union all
    select 'method', m.institution_id, i.name || ': ' || m.method, m.status, s.review_due_at, 'source_overdue',
           m.method <> 'OFFICIAL_ATTESTATION_REVIEW'
      from public.institution_verification_methods m
      join public.academic_institutions i on i.id = m.institution_id
      join public.registry_sources s on s.id = m.source_id
      where s.status <> 'confirmed' or s.review_due_at is null or s.review_due_at <= now()
    union all
    select 'method', m.institution_id, i.name || ': ' || m.method, m.status, null::timestamptz, 'no_source', false
      from public.institution_verification_methods m
      join public.academic_institutions i on i.id = m.institution_id
      where m.source_id is null and m.status in ('documented', 'requires_permission')
    union all
    select 'organization', o.id, o.name, o.status, null::timestamptz, 'unreviewed', false
      from public.verification_organizations o where p_include_unreviewed and o.status = 'unconfirmed'
    union all
    select 'domain', d.id, d.hostname, d.status, null::timestamptz, 'unreviewed', false
      from public.organization_domains d where p_include_unreviewed and d.status = 'unconfirmed'
    order by 5 nulls last, 1, 3;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed: sources named in the specification (unconfirmed; nobody at Medyra has checked them yet)
-- ---------------------------------------------------------------------------
insert into public.registry_sources (publisher, url, supported_fact, readiness, retrieved_on) values
  ('Gouvernement du Québec', 'https://www.quebec.ca/education/cegeps-colleges-prives/etudier/liste-colleges',
   'Directory of Québec public CEGEPs and private colleges (discovery only; says nothing about any person).', 'DISCOVERED', date '2026-12-08'),
  ('Gouvernement du Québec', 'https://www.quebec.ca/education/universite/etudier/liste-universites',
   'Directory of Québec universities (discovery only; says nothing about any person).', 'DISCOVERED', date '2026-12-08'),
  ('Gouvernement du Québec', 'https://www.quebec.ca/gouvernement/travailler-gouvernement/sante-services-sociaux/professionnels-diplomes-hors-canada/connaissance-quebec/etablissements',
   'Directory of Québec health and social-services establishments (discovery only; says nothing about any person).', 'DISCOVERED', date '2026-12-08'),
  ('Gouvernement du Québec', 'https://www.quebec.ca/emploi/informer-metier-profession/ordres-professionnels/liste-repertoire-membres',
   'Index of Québec professional orders and their member directories (discovery only).', 'DISCOVERED', date '2026-12-08'),
  ('Inforoute FPT', 'https://www.inforoutefpt.org/orgSec.aspx?region=6&type=2',
   'Directory of vocational training centres in the Montréal region (discovery only).', 'DISCOVERED', date '2026-12-08'),
  ('Ordre des infirmières et infirmiers du Québec', 'https://www.oiiq.org/verifier-le-droit-d-exercice',
   'Public right-to-practise lookup, for manual use. Permission for an API or automated access is not established.', 'MANUAL_ONLY', date '2026-12-08'),
  ('Collège des médecins du Québec', 'https://www.cmq.org/fr/bottin',
   'Member directory (Bottin). The directory is not itself the official register (Tableau).', 'MANUAL_ONLY', date '2026-12-08'),
  ('Ordre des diététistes-nutritionnistes du Québec', 'https://odnq.org/',
   'Official member access. The exact lookup and the fields it returns are still to be tested.', 'DISCOVERED', date '2026-12-08'),
  ('Université de Montréal (IT services)', 'https://wiki.umontreal.ca/spaces/SIE/pages/127177883/FAQ%2BCourriel%2Binfonuagique',
   'Documents the umontreal.ca mailbox. Access can persist beyond current study or employment.', 'DISCOVERED', date '2026-12-08'),
  ('McGill University (IT services)', 'https://mcgill.service-now.com/itportal?id=kb_article_view&sysparm_article=KB0010628',
   'Documents which mailbox host serves which population (mail.mcgill.ca, mcgill.ca, affiliate.mcgill.ca).', 'DISCOVERED', date '2026-12-08');

-- ---------------------------------------------------------------------------
-- Seed: entries the specification names that the student registry lacks. All unconfirmed, none with a
-- domain, and every name below is either taken from the specification or from the repository's own
-- checked list (src/features/onboarding/institutions.ts). Official bilingual names are filled in by a
-- person from the linked directory before anything is confirmed.
-- ---------------------------------------------------------------------------
insert into public.verification_organizations (slug, kind, name, source_id, steward_note)
select v.slug, 'cegep', v.name,
       (select s.id from public.registry_sources s where s.url = 'https://www.quebec.ca/education/cegeps-colleges-prives/etudier/liste-colleges'),
       'Short name from the specification''s public CEGEP inventory. Read the official English and French names, the campus list and the website from the government college directory before confirming. Not offered to members as a school yet.'
from (values ('cegep-andre-laurendeau', 'André-Laurendeau'), ('cegep-gerald-godin', 'Gérald-Godin'), ('cegep-marie-victorin', 'Marie-Victorin'))
  as v (slug, name);

insert into public.verification_organizations (slug, kind, name, name_fr, aliases, source_id, steward_note)
select v.slug, 'healthcare_establishment', v.name, v.name_fr, v.aliases,
       (select s.id from public.registry_sources s where s.url like 'https://www.quebec.ca/gouvernement/travailler-gouvernement/%/etablissements'),
       'Named in the specification (3.3). Which legal employer, network and sites this entry stands for is not established: a facility, a network and a legal employer are different entities.'
from (values
  ('chum', 'Centre hospitalier de l''Université de Montréal (CHUM)', 'Centre hospitalier de l''Université de Montréal (CHUM)', array['CHUM']::text[]),
  ('chu-sainte-justine', 'CHU Sainte-Justine', 'CHU Sainte-Justine', array[]::text[]),
  ('institut-de-cardiologie-de-montreal', 'Institut de cardiologie de Montréal', 'Institut de cardiologie de Montréal', array[]::text[]),
  ('institut-philippe-pinel', 'Institut national de psychiatrie légale Philippe-Pinel', 'Institut national de psychiatrie légale Philippe-Pinel', array[]::text[]),
  ('cusm', 'CUSM', null, array['MUHC']::text[])
) as v (slug, name, name_fr, aliases);

insert into public.verification_organizations (slug, kind, name, name_fr, source_id, steward_note)
select v.slug, 'professional_authority', v.name, v.name,
       (select s.id from public.registry_sources s where s.url = v.lookup),
       'Named in the specification (3.4). The official site, the exact lookup, the registration classes it returns and whether automated access is allowed are still to be established. Not a claim that this authority supports Medyra in any way.'
from (values
  ('ordre-des-infirmieres-et-infirmiers-du-quebec', 'Ordre des infirmières et infirmiers du Québec', 'https://www.oiiq.org/verifier-le-droit-d-exercice'),
  ('college-des-medecins-du-quebec', 'Collège des médecins du Québec', 'https://www.cmq.org/fr/bottin'),
  ('ordre-des-dietetistes-nutritionnistes-du-quebec', 'Ordre des diététistes-nutritionnistes du Québec', 'https://odnq.org/')
) as v (slug, name, lookup);

-- Candidate hosts the specification documents. Unconfirmed, with no population set: a person decides both.
insert into public.organization_domains (organization_id, hostname, purpose, population_note)
select o.id, v.hostname, 'school_email',
       'Candidate from the specification (3.2). Documented for particular populations and can outlive study or employment. Nothing about enrolment or employment is inferred from an address on this host.'
from (values ('udem', 'umontreal.ca'), ('mcgill', 'mail.mcgill.ca'), ('mcgill', 'mcgill.ca'), ('mcgill', 'affiliate.mcgill.ca'))
  as v (slug, hostname)
join public.verification_organizations o on o.slug = v.slug;

-- ---------------------------------------------------------------------------
-- Function privileges. Done function by function: a blanket revoke on schema private would also strip the
-- grants that later migrations added for their own policies (reviewer_mfa_ok, evidence_path_locked).
-- ---------------------------------------------------------------------------
revoke execute on function
  private.normalize_hostname(text), private.email_host(text), private.name_key(text), private.org_slug(text),
  private.guard_organization(), private.guard_domain_ownership(), private.guard_method_source(), private.require_fresh_method_source(),
  private.mirror_institution()
  from public, anon, authenticated;

revoke execute on function
  public.registry_domain_allows(text, text, uuid, text), public.registry_address_allows(text, text, uuid, text),
  public.registry_domain_lookup(text, text), public.registry_add_source(text, text, text, text, date),
  public.registry_add_organization(text, text, text, text, text[], uuid, text, text, text),
  public.registry_edit_organization(uuid, text, text, text, text[], uuid, text, text, text),
  public.registry_add_site(uuid, text, text, text, text), public.registry_add_domain(uuid, text, text, text[], text),
  public.registry_set_domain_shared(uuid, boolean), public.registry_review(text, uuid, text, uuid, integer),
  public.registry_link_method_source(uuid, text, uuid), public.registry_admin_sources(integer),
  public.registry_admin_organizations(text, text, integer), public.registry_admin_domains(uuid),
  public.registry_admin_sites(uuid), public.registry_stewardship_due(boolean)
  from public, anon;
grant execute on function
  public.registry_domain_allows(text, text, uuid, text), public.registry_address_allows(text, text, uuid, text),
  public.registry_domain_lookup(text, text), public.registry_add_source(text, text, text, text, date),
  public.registry_add_organization(text, text, text, text, text[], uuid, text, text, text),
  public.registry_edit_organization(uuid, text, text, text, text[], uuid, text, text, text),
  public.registry_add_site(uuid, text, text, text, text), public.registry_add_domain(uuid, text, text, text[], text),
  public.registry_set_domain_shared(uuid, boolean), public.registry_review(text, uuid, text, uuid, integer),
  public.registry_link_method_source(uuid, text, uuid), public.registry_admin_sources(integer),
  public.registry_admin_organizations(text, text, integer), public.registry_admin_domains(uuid),
  public.registry_admin_sites(uuid), public.registry_stewardship_due(boolean)
  to authenticated;
