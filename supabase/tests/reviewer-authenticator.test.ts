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

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.exec("delete from storage.objects; update private.reviewer_security set mfa_required = false where id");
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

const require = async (value: boolean) => {
  await h.asUser(admin, "aal2");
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
    await h.asUser(admin, "aal2");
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
    await h.asUser(admin, "aal2");
    expect(await count(analysis)).toBe(1);
    const files = "select 1 from storage.objects";
    const items = "select 1 from public.student_verification_evidence";
    const notes = "select 1 from public.verification_review_details";
    await h.asUser(admin);
    expect([await count(files), await count(items), await count(notes)]).toEqual([0, 0, 0]);
    await h.asUser(admin, "aal2");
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
    await h.asUser(admin, "aal2");
    expect(await count("update public.verification_policy set max_lifespan_days = max_lifespan_days returning 1")).toBe(1);
    expect(await count("update public.academic_institutions set name = name returning 1")).toBeGreaterThan(0);
  });

  it("lets the confirmed administrator work as before", async () => {
    const { evidence } = await claimed();
    await require(true);
    await h.asUser(admin, "aal2");
    expect(await h.failure("select public.set_evidence_scan($1, 'static_ok')", [evidence])).toBeNull();
    expect(await h.failure("select public.review_evidence($1, 'validated')", [evidence])).toBeNull();
  });
});
