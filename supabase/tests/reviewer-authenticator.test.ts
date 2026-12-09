// @vitest-environment node
//
// The database's own check that a verification decision comes from an administrator who passed
// their authenticator app, run against the real migrations in PGlite. Every person is fictional.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice, bob, admin } = ids;
const BUCKET = "student-verification-evidence";
const CONSENT = "student-verification-2026-11-draft";
const NEEDS_APP = /authenticator app/;
// The app's server records that a session passed the second step, with a server-only key.
const SESSION = "session-admin-0001";
const WRITER_KEY = "test-writer-key-0123456789-0123456789";

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.exec("delete from storage.objects; update private.reviewer_security set mfa_required = false where id");
  await h.db.query(
    "insert into public.verification_writer_keys (key_hash, label) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'test') on conflict do nothing",
    [WRITER_KEY],
  );
});
afterAll(async () => {
  await h.db.close();
});

/** A submitted request with one stored file, claimed by the administrator while that is still allowed. */
async function claimed() {
  await h.asOwner();
  const inst = (await h.rows<{ id: string }>("select id from public.academic_institutions where slug = 'udem'"))[0].id;
  await h.asUser(alice);
  const id = (await h.rows<{ id: string }>("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'OFFICIAL_ATTESTATION_REVIEW') as id", [inst]))[0].id;
  await h.db.query("select public.skip_email_step($1)", [id]);
  const path = `${alice}/${id}/file.pdf`;
  await h.db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path]);
  await h.db.query("select public.add_verification_evidence($1, 'official_attestation', $2, 'application/pdf', 1000, 'abc', null)", [id, path]);
  await h.db.query("select public.submit_student_verification($1, $2)", [id, CONSENT]);
  await h.asUser(admin);
  await h.db.query("select public.claim_student_verification($1)", [id]);
  const evidence = (await h.rows<{ id: string }>("select id from public.student_verification_evidence where request_id = $1", [id]))[0].id;
  return { id, evidence };
}

const grantStepUp = async (session = SESSION, user: string = admin, key = WRITER_KEY) => {
  await h.asUser(null);
  return (await h.rows<{ ok: boolean }>("select public.record_reviewer_stepup($1, $2, $3) as ok", [key, user, session]))[0].ok;
};
const require = async (value: boolean) => {
  await grantStepUp();
  await h.asUser(admin, "aal2", SESSION);
  await h.db.query("select public.set_reviewer_mfa_required($1)", [value]);
};
const status = async () => (await h.rows<{ required: boolean; confirmed: boolean }>("select * from public.reviewer_security_status()"))[0];
const count = async (sql: string) => (await h.rows(sql)).length;

describe("turning the requirement on and off", () => {
  it("is off until an administrator who passed the app turns it on", async () => {
    await h.asUser(admin);
    expect(await status()).toEqual({ required: false, confirmed: false });
    // A password alone can never switch it, so it cannot be switched on before the app works.
    expect(await h.failure("select public.set_reviewer_mfa_required(true)")).toMatch(NEEDS_APP);
    await require(true);
    expect(await status()).toEqual({ required: true, confirmed: true });
    await h.asUser(admin);
    expect(await h.failure("select public.set_reviewer_mfa_required(false)")).toMatch(NEEDS_APP);
    await require(false);
    expect((await status()).required).toBe(false);
  });

  it("is closed to members and signed-out visitors, and the switch itself cannot be written", async () => {
    await h.asUser(bob, "aal2");
    expect(await h.failure("select public.set_reviewer_mfa_required(false)")).toMatch(/Not allowed/);
    expect(await h.failure("select * from public.reviewer_security_status()")).toMatch(/Not allowed/);
    await h.asUser(admin, "aal2", SESSION);
    expect(await h.failure("update private.reviewer_security set mfa_required = false")).toMatch(/permission denied/i);
    await h.asUser(null);
    expect(await h.failure("select public.set_reviewer_mfa_required(true)")).toMatch(/permission denied/i);
  });

  it("records who changed it", async () => {
    await require(true);
    expect(await count("select 1 from public.verification_audit_log where action = 'verification.reviewer_mfa'")).toBeGreaterThan(0);
  });
});

describe("while it is required, a password alone is not enough", () => {
  it("refuses every reviewer function", async () => {
    const { id, evidence } = await claimed();
    await require(true);
    await h.asUser(admin);
    for (const sql of [
      `select public.claim_student_verification('${id}')`,
      `select public.set_evidence_scan('${evidence}', 'static_ok')`,
      `select public.review_evidence('${evidence}', 'validated')`,
      `select public.set_evidence_authenticity('${evidence}', 'ISSUER_VALIDATED')`,
      `select public.approve_verification('${id}', 'CURRENT_STUDENT', null)`,
      `select public.reject_verification('${id}', 'other')`,
      `select public.request_more_information('${id}', 'hello')`,
      `select public.revoke_student_credential(gen_random_uuid(), 'other')`,
      `select public.set_credential_expiry(gen_random_uuid(), now() + interval '1 day')`,
      `select public.expire_student_credentials()`,
      `select * from public.verification_notice_recipient('${id}')`,
      `select * from public.due_evidence_deletions()`,
      `select public.record_provider_result(gen_random_uuid(), 'x', 'verified', 'requires_review', 'weak', false, null, null, null)`,
    ]) {
      expect(await h.failure(sql), sql).toMatch(NEEDS_APP);
    }
  });

  it("hides the file, the item's details and the checklist", async () => {
    const { id } = await claimed();
    await h.asUser(admin);
    await h.db.query("select public.record_verification_checks($1, false, null, 'unchecked', false, false, null, null, 'not_requested', null, 'n')", [id]);
    await h.asOwner();
    await h.db.query("insert into public.document_program_analysis (request_id, evidence_id, document_type, model_version) select request_id, id, 'unknown', 'test' from public.student_verification_evidence");
    await require(true);
    const analysis = "select 1 from public.document_program_analysis";
    await h.asUser(admin);
    expect(await count(analysis)).toBe(0);
    await h.asUser(admin, "aal2", SESSION);
    expect(await count(analysis)).toBe(1);
    const files = "select 1 from storage.objects";
    const items = "select 1 from public.student_verification_evidence";
    const notes = "select 1 from public.verification_review_details";
    await h.asUser(admin);
    expect([await count(files), await count(items), await count(notes)]).toEqual([0, 0, 0]);
    await h.asUser(admin, "aal2", SESSION);
    expect([await count(files), await count(items), await count(notes)]).toEqual([1, 1, 1]);
    await h.asUser(alice); // the member still sees their own, with no app
    expect([await count(files), await count(items)]).toEqual([1, 1]);
  });

  it("refuses changes to the verification settings", async () => {
    await require(true);
    await h.asUser(admin);
    expect(await count("update public.verification_policy set max_lifespan_days = 700 returning 1")).toBe(0);
    expect(await count("update public.academic_institutions set name = name returning 1")).toBe(0);
    expect(await count("update public.verification_provider_configs set note = note returning 1")).toBe(0);
    await h.asUser(admin, "aal2", SESSION);
    expect(await count("update public.verification_policy set max_lifespan_days = max_lifespan_days returning 1")).toBe(1);
    expect(await count("update public.academic_institutions set name = name returning 1")).toBeGreaterThan(0);
  });

  it("lets the confirmed administrator work as before", async () => {
    const { evidence } = await claimed();
    await require(true);
    await h.asUser(admin, "aal2", SESSION);
    expect(await h.failure("select public.set_evidence_scan($1, 'static_ok')", [evidence])).toBeNull();
    expect(await h.failure("select public.review_evidence($1, 'validated')", [evidence])).toBeNull();
  });
});

describe("the second step the app verified is what the database checks", () => {
  it("does not count a session that has aal2 but no recorded second step (an app enrolled by a password holder)", async () => {
    const { id } = await claimed();
    await require(true);
    // Same administrator, a different session: aal2, but the app never vouched for it.
    await h.asUser(admin, "aal2", "session-someone-else-1");
    expect(await h.failure(`select public.claim_student_verification('${id}')`)).toMatch(NEEDS_APP);
    expect(await h.failure(`select public.approve_verification('${id}', 'CURRENT_STUDENT', null)`)).toMatch(NEEDS_APP);
    expect(await h.failure("select public.set_reviewer_mfa_required(false)")).toMatch(NEEDS_APP);
  });

  it("does not count a recorded second step without the authenticator app (aal1)", async () => {
    const { evidence } = await claimed();
    await require(true);
    await h.asUser(admin, "aal1", SESSION);
    expect(await h.failure("select public.set_evidence_scan($1, 'static_ok')", [evidence])).toMatch(NEEDS_APP);
  });

  it("cannot be switched on by a session the server did not vouch for", async () => {
    await h.asUser(admin, "aal2", SESSION);
    expect(await h.failure("select public.set_reviewer_mfa_required(true)")).toMatch(NEEDS_APP);
    expect((await status()).confirmed).toBe(false);
  });

  it("stops counting after 12 hours", async () => {
    await require(true);
    await h.asOwner();
    await h.db.query("update private.reviewer_stepups set granted_at = now() - interval '13 hours' where session_id = $1", [SESSION]);
    await h.asUser(admin, "aal2", SESSION);
    expect((await status()).confirmed).toBe(false);
    expect(await h.failure("select public.expire_student_credentials()")).toMatch(NEEDS_APP);
  });

  it("is recorded only with the server's key, and only for administrators", async () => {
    await h.asUser(null);
    expect(await h.failure("select public.record_reviewer_stepup($1, $2, $3)", ["x".repeat(40), admin, SESSION])).toMatch(/Not allowed/);
    expect(await grantStepUp("session-member-0001", bob)).toBe(false);
    expect(await grantStepUp("short", admin)).toBe(false);
    await h.asOwner();
    expect(await count("select 1 from private.reviewer_stepups")).toBe(0);
    expect(await grantStepUp()).toBe(true);
    // A signed-in member cannot read or write the records directly.
    await h.asUser(admin, "aal2", SESSION);
    expect(await h.failure("select * from private.reviewer_stepups")).toMatch(/permission denied/i);
    expect(await h.failure("insert into private.reviewer_stepups (session_id, user_id) values ('session-forged-1', gen_random_uuid())")).toMatch(/permission denied/i);
  });

  it("does not let another account take over a recorded session", async () => {
    await grantStepUp();
    await h.asOwner();
    await h.db.query("insert into public.staff_roles (user_id, role) values ($1, 'admin')", [bob]);
    expect(await grantStepUp(SESSION, bob)).toBe(true); // the call succeeds, but the record is not rewritten
    await h.asOwner();
    expect((await h.rows<{ user_id: string }>("select user_id from private.reviewer_stepups where session_id = $1", [SESSION]))[0].user_id).toBe(admin);
  });

  it("changes nothing while the requirement is off", async () => {
    const { id } = await claimed();
    await h.asUser(admin);
    expect(await h.failure(`select public.claim_student_verification('${id}')`)).not.toMatch(NEEDS_APP);
  });
});
