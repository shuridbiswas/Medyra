-- Registry fixes found by the adversarial review (W1-REGISTRY). Nothing in this file confirms anything.
--
--   1. name_key keeps letters of every script. It used to strip everything outside a-z0-9, so every name written
--      in another script had the same empty key and the "same name" sweep could settle unrelated suggestions.
--   2. "Create" refuses when a listed entry of the same kind and name already exists, whatever its municipality.
--   3. The official and suggested website of an entry follow the same rules as a source's address.
--   4. Zero-width and direction-changing characters are refused in names a reviewer reads.
--   5. The per-member and queue limits of submit_organization_request take advisory locks so two requests at the
--      same moment cannot both pass a count that only one of them should.

-- ---------------------------------------------------------------------------
-- 1. Comparison key
-- ---------------------------------------------------------------------------
-- The index uses the function, so it is dropped first and rebuilt after the function changes.
drop index public.vo_same_name_unique;

-- Case, accents, spacing and punctuation are ignored. Letters of any script are kept (Latin accents are folded
-- as before), so two different names in another script have different keys. A suggestion made only of
-- punctuation would have an empty key and is refused by orq_name_plain.
create or replace function private.name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_name, '')),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ’''-–—',
      'aaaaaaceeeeiiiinooooouuuuyyoa     '),
    '[[:space:][:punct:]]+', ' ', 'g'))
$$;

create unique index vo_same_name_unique on public.verification_organizations
  (kind, private.name_key(name), coalesce(municipality, ''))
  where status <> 'inactive';

-- Keys stored with earlier suggestions are recomputed. The new key is finer than the old one, so no two open
-- suggestions of one member can collide on the unique index.
update public.organization_requests set name_key = private.name_key(name)
  where name_key is distinct from private.name_key(name);

-- ---------------------------------------------------------------------------
-- 3. Addresses of an entry
-- ---------------------------------------------------------------------------
alter table public.verification_organizations drop constraint vo_urls_https;
alter table public.verification_organizations add constraint vo_urls_https check (
  (official_url is null or (
    official_url like 'https://_%' and char_length(official_url) <= 300
    and official_url !~ '[[:space:][:cntrl:]#]' and official_url !~ '^https://[^/]*@'
    and official_url !~* '(token|secret|signature|password|passwd|apikey|api_key|access_key|sig)='))
  and
  (suggested_url is null or (
    suggested_url like 'https://_%' and char_length(suggested_url) <= 300
    and suggested_url !~ '[[:space:][:cntrl:]#]' and suggested_url !~ '^https://[^/]*@'
    and suggested_url !~* '(token|secret|signature|password|passwd|apikey|api_key|access_key|sig)='))
);

-- ---------------------------------------------------------------------------
-- 4. Invisible characters
-- ---------------------------------------------------------------------------
-- Soft hyphen, Arabic letter mark, Mongolian vowel separator, zero-width and direction marks, line and
-- paragraph separators, direction embeddings and overrides, word joiner and invisible operators, direction
-- isolates and the byte order mark.
alter table public.organization_requests drop constraint orq_name_plain;
alter table public.organization_requests add constraint orq_name_plain check (
  char_length(name) between 3 and 200 and name !~ '[@<>]' and name !~* 'https?://' and name !~ '[[:cntrl:]]'
  and name !~ '[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
  and regexp_replace(name, '[[:space:][:punct:]]+', '', 'g') <> ''
);

alter table public.verification_organizations add constraint vo_text_visible check (
  name !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
  and (name_en is null or name_en !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]')
  and (name_fr is null or name_fr !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]')
  and array_to_string(aliases, E'\n') !~ '[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
);
alter table public.organization_sites add constraint os_text_visible check (
  name !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
);
alter table public.registry_sources add constraint rs_text_visible check (
  publisher !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
  and supported_fact !~ '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]'
);

-- ---------------------------------------------------------------------------
-- 5. Suggest: serialize the limit checks
-- ---------------------------------------------------------------------------
-- The counts are read and then a row is written. Without a lock two requests at the same moment could both see
-- "4 waiting" and both insert. One lock per member covers the member limits; one lock for the queue covers the
-- queue limit. The member lock is always taken first, so two requests cannot wait on each other. Resolving only
-- lowers the counts and needs no lock.
create or replace function public.submit_organization_request(p_name text, p_kind text, p_website text default null)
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
  perform pg_advisory_xact_lock(hashtextextended('organization_request:member:' || me::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('organization_request:queue', 0));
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

-- ---------------------------------------------------------------------------
-- 2. Resolve: create refuses a name that is already listed
-- ---------------------------------------------------------------------------
-- A suggestion carries no municipality, so it cannot say which of several same-named entries it means. When any
-- listed entry of the same kind has the same name key, the reviewer must merge (or decline). Stewards can still
-- add two same-named entries in different municipalities by hand (registry_add_organization).
create or replace function public.resolve_organization_request(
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
    if exists (
      select 1 from public.verification_organizations o
      where o.kind = r.kind and private.name_key(o.name) = r.name_key and o.status <> 'inactive'
    ) then
      raise exception 'An entry with that name already exists. Merge with it instead.' using errcode = 'check_violation';
    end if;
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
