-- The switch added in 20261114000002 updated its one row without a WHERE clause. Hosted Supabase
-- refuses that on API requests, so turning the requirement on failed from the app. Same function,
-- with the row named.
create or replace function public.set_reviewer_mfa_required(p_required boolean)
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
    set mfa_required = coalesce(p_required, false), changed_at = now(), changed_by = (select auth.uid())
    where id;
  perform private.vaudit('verification.reviewer_mfa', 'policy', null, jsonb_build_object('required', coalesce(p_required, false)));
end;
$$;
