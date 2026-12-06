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

describe("a method is requestable only where the institution has a recorded procedure", () => {
  const inst = async (slug: string) =>
    (await h.rows<{ id: string }>("select id from public.academic_institutions where slug = $1", [slug]))[0].id;
  const start = (institution: string, method: string) =>
    h.failure("select public.start_student_verification($1, null, 'CURRENT_STUDENT', $2)", [institution, method]);

  it("refuses a registrar confirmation at an institution with no such row", async () => {
    // Dawson publishes a self-service proof of enrolment and no third-party procedure, so the
    // picker never offers this. Before this rule the server took it anyway from a forged form.
    await h.asUser(alice);
    expect(await start(await inst("dawson"), "REGISTRAR_CONFIRMATION")).toMatch(
      /not available for this institution/,
    );
  });

  it("refuses an issuer-backed share at an institution with no such row", async () => {
    await h.asUser(alice);
    expect(await start(await inst("concordia"), "ISSUER_BACKED_DOCUMENT_SHARE")).toMatch(
      /not available for this institution/,
    );
  });

  it("refuses the method whose claim did not survive the source reading", async () => {
    // Universite de Montreal's REGISTRAR_CONFIRMATION was downgraded to 'unverified' by
    // 20261111000001: the cited service confirms diplomas, not enrolment, and it now has no
    // source_url, so there is no procedure to follow and no page to send a member to.
    await h.asUser(alice);
    expect(await start(await inst("udem"), "REGISTRAR_CONFIRMATION")).toMatch(
      /not available for this institution/,
    );
  });

  it("allows a documented registrar confirmation", async () => {
    await h.asUser(alice);
    const id = await h.rows<{ id: string }>(
      "select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'REGISTRAR_CONFIRMATION') as id",
      [await inst("uqam")],
    );
    expect(id[0].id).toBeTruthy();
  });

  it("allows a permission-gated issuer share, because the member can still share it themself", async () => {
    await h.asUser(alice);
    const id = await h.rows<{ id: string }>(
      "select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'ISSUER_BACKED_DOCUMENT_SHARE') as id",
      [await inst("udem")],
    );
    expect(id[0].id).toBeTruthy();
  });

  it("allows attestation review even where the institution's process is unresearched", async () => {
    // This is what keeps the fifteen unresearched institutions verifiable: a reviewer reads an
    // official document, which needs nothing from the school.
    const polymtl = await inst("polymtl");
    await h.asOwner();
    const [row] = await h.rows<{ status: string }>(
      "select status from public.institution_verification_methods where institution_id = $1 and method = 'OFFICIAL_ATTESTATION_REVIEW'",
      [polymtl],
    );
    expect(row.status).toBe("unverified");
    await h.asUser(alice);
    const id = await h.rows<{ id: string }>(
      "select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'OFFICIAL_ATTESTATION_REVIEW') as id",
      [polymtl],
    );
    expect(id[0].id).toBeTruthy();
  });
});

describe("the official-page links shown to a member", () => {
  // The wizard builds these from academic_institutions.documents_url and .registrar_url, not from
  // institution_verification_methods.source_url. Clearing a method's source_url therefore does not
  // remove a link, which is how the diploma-confirmation page survived 20261111000001.
  it("no longer offers Universite de Montreal's diploma-confirmation page", async () => {
    await h.asUser(alice);
    const [udem] = await h.rows<{ documents_url: string | null; registrar_url: string | null }>(
      "select documents_url, registrar_url from public.academic_institutions where slug = 'udem'",
    );
    expect(udem.registrar_url).toBeNull();
    expect(udem.documents_url).toContain("mescertif");
  });

  it("leaves institutions whose second link is a real route alone", async () => {
    await h.asUser(alice);
    const [mcgill] = await h.rows<{ registrar_url: string | null }>(
      "select registrar_url from public.academic_institutions where slug = 'mcgill'",
    );
    expect(mcgill.registrar_url).toContain("mycreds");
  });

  it("shows no institution a link to a diploma-confirmation service", async () => {
    await h.asUser(alice);
    const bad = await h.rows<{ slug: string }>(
      `select slug from public.academic_institutions
        where documents_url like '%confirmation-de-diplomes%'
           or registrar_url like '%confirmation-de-diplomes%'`,
    );
    expect(bad).toEqual([]);
  });
});
