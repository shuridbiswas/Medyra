-- "Don't ask again on this device for 30 days".
--
-- The device keeps a cookie signed by the app server; nothing about the device is stored here. This
-- table only lets a member end that trust everywhere (password change, signing out other devices):
-- the cookie remembers the newest row id at the time it was issued, and any newer row cancels it.
-- Members can add rows for themselves and never change or delete one, so a reset cannot be undone.

create table public.trusted_device_resets (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index trusted_device_resets_user_idx on public.trusted_device_resets (user_id, id desc);

alter table public.trusted_device_resets enable row level security;
revoke all on public.trusted_device_resets from anon, authenticated;
grant select on public.trusted_device_resets to authenticated;
grant insert (user_id) on public.trusted_device_resets to authenticated;

create policy "trusted_device_resets: owner can read"
  on public.trusted_device_resets for select to authenticated
  using (user_id = (select auth.uid()));
create policy "trusted_device_resets: owner can add their own"
  on public.trusted_device_resets for insert to authenticated
  with check (user_id = (select auth.uid()));
