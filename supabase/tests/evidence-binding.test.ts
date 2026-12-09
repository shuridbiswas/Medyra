// @vitest-environment node
//
// A reviewed file cannot be swapped for different bytes, and approval trusts only the object that was
// inspected. Run against the real migrations in PGlite; every person is fictional.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice, admin } = ids;
const BUCKET = "student-verification-evidence";
const CONSENT = "student-verification-2026-11-draft";
const NO_EVIDENCE = /Validate at least one piece/;

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.exec("delete from storage.objects");
});
afterAll(async () => {
  await h.db.close();
});

const putObject = async (name: string) => {
  await h.asOwner();
  await h.db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, name]);
};
const objectId = async (name: string) => {
  await h.asOwner();
  return (await h.rows<{ id: string }>("select id from storage.objects where name = $1", [name]))[0].id;
};
/** The Storage API deleting as the member: RLS decides and a refusal is silent. */
const removeAs = async (user: string, name: string) => {
  await h.asUser(user);
  return (await h.rows("delete from storage.objects where name = $1 returning name", [name])).length;
};

/** Submitted, claimed, inspected, validated and checklisted: ready to approve. */
async function ready() {
  await h.asOwner();
  const inst = (await h.rows<{ id: string }>("select id from public.academic_institutions where slug = 'udem'"))[0].id;
  await h.asUser(alice);
  const id = (await h.rows<{ id: string }>("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'OFFICIAL_ATTESTATION_REVIEW') as id", [inst]))[0].id;
  await h.db.query("select public.skip_email_step($1)", [id]);
  const path = `${alice}/${id}/file.pdf`;
  await putObject(path);
  await h.asUser(alice);
  await h.db.query("select public.add_verification_evidence($1, 'official_attestation', $2, 'application/pdf', 1000, 'abc', null)", [id, path]);
  await h.db.query("select public.submit_student_verification($1, $2)", [id, CONSENT]);
  await h.asUser(admin);
  await h.db.query("select public.claim_student_verification($1)", [id]);
  await h.asOwner();
  const e = (await h.rows<{ id: string }>("select id from public.student_verification_evidence where request_id = $1", [id]))[0].id;
  await h.asUser(admin);
  await h.db.query("select public.set_evidence_scan($1, 'static_ok')", [e]);
  await h.db.query("select public.review_evidence($1, 'validated')", [e]);
  await h.db.query(
    "select public.record_verification_checks($1, true, 'Fictional Registrar', 'matched', true, false, current_date - 60, current_date + 120, 'not_requested', 'binding-hash-0123456789', 'test')",
    [id],
  );
  return { id, evidence: e, path };
}
const approve = (id: string) => h.db.query("select public.approve_verification($1, 'CURRENT_STUDENT', null)", [id]);

describe("approval is tied to the object that was inspected", () => {
  it("approves the file that was inspected", async () => {
    const { id, evidence, path } = await ready();
    await h.asOwner();
    expect((await h.rows<{ same: boolean }>("select inspected_object_id = $2::uuid as same from public.student_verification_evidence where id = $1", [evidence, await objectId(path)]))[0].same).toBe(true);
    await h.asUser(admin);
    await approve(id);
  });

  it("refuses when the stored object was replaced after the inspection", async () => {
    const { id, path } = await ready();
    await h.asOwner();
    await h.db.query("delete from storage.objects where name = $1", [path]);
    await putObject(path); // same path, different object
    await h.asUser(admin);
    expect(await h.failure("select public.approve_verification($1, 'CURRENT_STUDENT', null)", [id])).toMatch(NO_EVIDENCE);
  });

  it("refuses when the object is gone", async () => {
    const { id, path } = await ready();
    await h.asOwner();
    await h.db.query("delete from storage.objects where name = $1", [path]);
    await h.asUser(admin);
    expect(await h.failure("select public.approve_verification($1, 'CURRENT_STUDENT', null)", [id])).toMatch(NO_EVIDENCE);
  });

  it("refuses an item inspected before objects were tracked until it is inspected again", async () => {
    const { id, evidence } = await ready();
    await h.asOwner();
    await h.db.query("update public.student_verification_evidence set inspected_object_id = null where id = $1", [evidence]);
    await h.asUser(admin);
    expect(await h.failure("select public.approve_verification($1, 'CURRENT_STUDENT', null)", [id])).toMatch(NO_EVIDENCE);
    await h.db.query("select public.set_evidence_scan($1, 'static_ok')", [evidence]);
    await h.db.query("select public.review_evidence($1, 'validated')", [evidence]);
    await approve(id);
  });

  it("cannot record a clean inspection for a file that is not in storage", async () => {
    const { evidence, path } = await ready();
    await h.asOwner();
    await h.db.query("delete from storage.objects where name = $1", [path]);
    await h.asUser(admin);
    expect(await h.failure("select public.set_evidence_scan($1, 'static_ok')", [evidence])).toMatch(/no longer in storage/);
  });
});

describe("the member cannot swap a reviewed file", () => {
  async function askForMore() {
    const r = await ready();
    await h.asUser(admin);
    await h.db.query("select public.request_more_information($1, 'Please add a clearer copy.')", [r.id]);
    return r;
  }

  it("cannot delete a reviewed file while more information is requested", async () => {
    const { path } = await askForMore();
    expect(await removeAs(alice, path)).toBe(0);
    await h.asOwner();
    expect((await h.rows("select 1 from storage.objects where name = $1", [path])).length).toBe(1);
  });

  it("cannot upload over the path of a reviewed file, even if the object were gone", async () => {
    const { path } = await askForMore();
    await h.asOwner();
    await h.db.query("delete from storage.objects where name = $1", [path]);
    await h.asUser(alice);
    expect(await h.failure("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path])).toMatch(/row-level security/i);
  });

  it("can still add a new file and remove one nobody has reviewed", async () => {
    const { id } = await askForMore();
    const extra = `${alice}/${id}/extra.pdf`;
    await h.asUser(alice);
    await h.db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, extra]);
    await h.db.query("select public.add_verification_evidence($1, 'supporting_document', $2, 'application/pdf', 900, 'def', null)", [id, extra]);
    expect(await removeAs(alice, extra)).toBe(1);
  });

  it("can clear every file after withdrawing", async () => {
    const { id, path } = await askForMore();
    await h.asUser(alice);
    await h.db.query("select public.withdraw_student_verification($1)", [id]);
    expect(await removeAs(alice, path)).toBe(1);
  });
});
