// @vitest-environment node
//
// The verification registry's honesty rules, run against the real migrations in PGlite.
// A method presented to members as "documented" must cite the institution page that documents it,
// and nothing may describe a diploma-confirmation service as a way to prove current enrolment.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice } = ids;

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
});
afterAll(async () => {
  await h.db.close();
});

describe("a documented method must cite its source", () => {
  it("holds for every row the migrations seed", async () => {
    await h.asUser(alice);
    const bare = await h.rows<{ method: string; slug: string }>(
      `select m.method, i.slug
         from public.institution_verification_methods m
         join public.academic_institutions i on i.id = m.institution_id
        where m.status = 'documented' and m.source_url is null`,
    );
    expect(bare).toEqual([]);
  });

  it("is refused by the database, not merely by convention", async () => {
    await h.asOwner();
    const [{ id }] = await h.rows<{ id: string }>(
      "select id from public.academic_institutions where slug = 'concordia'",
    );
    await expect(
      h.db.exec(
        `insert into public.institution_verification_methods (institution_id, method, status, source_url)
         values ('${id}', 'REGISTRAR_CONFIRMATION', 'documented', null)`,
      ),
    ).rejects.toThrow(/ivm_documented_needs_source/);
  });

  it("still allows an unresearched or permission-gated method to have no URL", async () => {
    await h.asOwner();
    const unverified = await h.rows(
      "select 1 from public.institution_verification_methods where status = 'unverified' and source_url is null",
    );
    expect(unverified.length).toBeGreaterThan(0);
  });
});

describe("Universite de Montreal's third-party service", () => {
  it("is not offered as a documented way to prove current enrolment", async () => {
    await h.asUser(alice);
    const [row] = await h.rows<{ status: string; source_url: string | null; note: string | null }>(
      `select m.status, m.source_url, m.note
         from public.institution_verification_methods m
         join public.academic_institutions i on i.id = m.institution_id
        where i.slug = 'udem' and m.method = 'REGISTRAR_CONFIRMATION'`,
    );
    expect(row.status).toBe("unverified");
    expect(row.source_url).toBeNull();
    expect(row.note).toMatch(/diplomas already awarded, not current enrolment/);
  });

  it("keeps its real issuer-backed route untouched", async () => {
    await h.asUser(alice);
    const [share] = await h.rows<{ status: string; source_url: string | null }>(
      `select m.status, m.source_url
         from public.institution_verification_methods m
         join public.academic_institutions i on i.id = m.institution_id
        where i.slug = 'udem' and m.method = 'ISSUER_BACKED_DOCUMENT_SHARE'`,
    );
    expect(share.status).toBe("requires_permission");
    expect(share.source_url).toContain("mescertif");
  });

  it("no longer tells members that service confirms enrolment", async () => {
    await h.asUser(alice);
    const [inst] = await h.rows<{ instructions_en: string; instructions_fr: string }>(
      "select instructions_en, instructions_fr from public.academic_institutions where slug = 'udem'",
    );
    expect(inst.instructions_en).toMatch(/does not confirm current enrolment/);
    expect(inst.instructions_fr).toMatch(/ne confirme pas l'inscription en cours/);
  });
});
