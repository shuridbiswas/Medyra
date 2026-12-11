-- Website audit F-02 (docs/audit/FINDINGS.md): thirteen member, reviewer and administrator
-- functions were callable by the `anon` role.
--
-- Earlier migrations closed most public functions to `anon`, but these were created later without
-- a revoke from `anon`: ten have no revoke at all (PostgreSQL's default EXECUTE for PUBLIC) and the
-- three from 20261209000001/2 revoke only from PUBLIC, which on hosted Supabase leaves the direct
-- `anon` grant that the project's default privileges add to every new public function. Each one
-- already refuses or ignores a caller without a session (auth.uid() is null, private.is_member(),
-- private.require_reviewer(), private.is_admin()), so no write was reachable. One answer was:
-- member_security_status() told an anonymous caller whether the platform-wide member step-up switch
-- is on. This removes the reliance on the function bodies alone.
--
-- Nothing here changes what a signed-in member or reviewer can do: `authenticated` keeps EXECUTE.
-- The functions that take the server's writer key (provider_attempt_context, ingest_provider_result,
-- sso_attempt_context, complete_sso_attempt, record_document_analysis, record_reviewer_stepup,
-- record_member_stepup, member_step_up_start, member_step_up_confirm, work_email_start,
-- work_email_confirm) stay open to `anon` on purpose: the server calls them without a member
-- session and the key is checked inside. supabase/tests/function-grants.test.ts pins that list.

revoke all on function
  public.start_provider_request(uuid),
  public.start_provider_attempt(uuid, text, text),
  public.set_attempt_progress(uuid, text),
  public.record_provider_result(uuid, text, text, text, text, boolean, timestamptz, text, text),
  public.apply_provider_result_to_review(uuid),
  public.start_sso_attempt(uuid, text),
  public.cancel_sso_attempt(uuid),
  public.my_provisional_affiliations(),
  public.set_document_authenticity(uuid, text),
  public.apply_document_analysis_to_review(uuid),
  public.member_security_status(),
  public.set_member_mfa_required(boolean),
  public.member_step_up_needed()
  from public, anon;

grant execute on function
  public.start_provider_request(uuid),
  public.start_provider_attempt(uuid, text, text),
  public.set_attempt_progress(uuid, text),
  public.record_provider_result(uuid, text, text, text, text, boolean, timestamptz, text, text),
  public.apply_provider_result_to_review(uuid),
  public.start_sso_attempt(uuid, text),
  public.cancel_sso_attempt(uuid),
  public.my_provisional_affiliations(),
  public.set_document_authenticity(uuid, text),
  public.apply_document_analysis_to_review(uuid),
  public.member_security_status(),
  public.set_member_mfa_required(boolean),
  public.member_step_up_needed()
  to authenticated;
