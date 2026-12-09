// @vitest-environment node
//
// Adversarial tests for the verification registry and the missing-organization route (task W1-REGISTRY),
// written by the tester, not the author. They run the real migrations in PGlite and try to get past the
// rules the author's own tests do not exercise: every function called directly by the wrong person,
// replays, two reviewers on one suggestion, limit boundaries, hostile text, host spelling, the exact
// review-date instant, audit immutability and the privileges each function really ends up with.
//
// Every organization, host and person is fictional (.example is a reserved name).
//
// The last describe block ("defects") holds tests that FAIL today because the code is wrong. They are
// left failing on purpose (this project does not use it.fails); each names the defect it proves.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { createHarness, ids, supabaseStubs, type Harness } from "./helpers";
import { emailHost, normalizeHostname } from "../../src/features/registry/hostname";

let h: Harness;
let baseline: string;
const { alice, bob, carol, dave, admin } = ids;
const admin2 = "00000000-0000-0000-0000-0000000000ae";
const DENIED = /permission denied|row-level security/i;
const NOT_ALLOWED = /Not allowed/;
const migrationsDir = path.resolve(import.meta.dirname, "../migrations");

beforeAll(async () => {
  h = await createHarness();
  baseline = (await h.rows<{ t: string }>("select clock_timestamp()::text as t"))[0].t;
  await h.asOwner();
  await h.db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'admin2@example.com', '{}')", [admin2]);
  await h.db.query(
    `update public.profiles set username = 'admin_two', member_type = 'educator', fields = array['nursing'],
       career_stage = 'mid_career', country = 'CA', onboarding_completed = true where id = $1`,
    [admin2],
  );
  await h.db.query("insert into public.staff_roles (user_id, role) values ($1, 'admin')", [admin2]);
}, 120_000);

beforeEach(async () => {
  // A test that failed inside an explicit transaction must not leave the connection aborted.
  await h.db.exec("rollback");
  await h.reset();
  await h.asOwner();
  await h.db.exec(`
    select set_config('registry.linking', 'on', false);
    update public.institution_verification_methods set source_id = null where source_id is not null;
    select set_config('registry.linking', 'off', false);
    update private.reviewer_security set mfa_required = false where id;
    delete from public.organization_requests;
    delete from public.organization_domains where created_at > '${baseline}';
    delete from public.organization_sites where created_at > '${baseline}';
    delete from public.verification_organizations where created_at > '${baseline}';
    delete from public.academic_institutions where created_at > '${baseline}';
    delete from public.registry_sources where created_at > '${baseline}';
  `);
});
afterAll(async () => {
  await h.db.close();
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await h.rows<T>(sql, params))[0];
const asAdmin = () => h.asUser(admin);
const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).n;

async function source(opts: { confirm?: boolean; days?: number; url?: string } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>("select public.registry_add_source($1, $2, $3, 'DISCOVERED', null) as id", [
    "Fictional registrar",
    opts.url ?? `https://registry.example/${Math.random().toString(36).slice(2)}`,
    "Lists the fictional school's mail host.",
  ]);
  if (opts.confirm !== false) await h.db.query("select public.registry_review('source', $1, 'confirm', null, $2)", [id, opts.days ?? 180]);
  return id;
}

async function org(name = "Keystone School of Nursing", opts: { kind?: string; confirm?: boolean; municipality?: string | null } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>(
    "select public.registry_add_organization($1, $2, $3, $4, '{}', null, $5) as id",
    [opts.kind ?? "college", name, `${name} (EN)`, `${name} (FR)`, opts.municipality ?? null],
  );
  if (opts.confirm !== false) {
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

async function domain(orgId: string, host = "keystone.example", opts: { populations?: string[]; confirm?: boolean; purpose?: string } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>("select public.registry_add_domain($1, $2, $3, $4::text[], null) as id", [
    orgId, host, opts.purpose ?? "school_email", opts.populations ?? ["student"],
  ]);
  if (opts.confirm !== false) {
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

const allows = async (host: string, orgId: string, population: string | null = null, purpose = "school_email", as = alice) => {
  await h.asUser(as);
  return (await one<{ ok: boolean }>("select public.registry_domain_allows($1, $2, $3, $4) as ok", [host, purpose, orgId, population])).ok;
};
const addressAllows = async (address: string, orgId: string) => {
  await h.asUser(alice);
  return (await one<{ ok: boolean }>("select public.registry_address_allows($1, 'school_email', $2, null) as ok", [address, orgId])).ok;
};

const submit = async (who: string, name: string, kind = "employer", website: string | null = null) => {
  await h.asUser(who);
  return one<{ id: string }>("select public.submit_organization_request($1, $2, $3) as id", [name, kind, website]);
};
const submitFails = async (who: string, name: string, kind = "employer", website: string | null = null) => {
  await h.asUser(who);
  return h.failure("select public.submit_organization_request($1, $2, $3)", [name, kind, website]);
};
const resolveAs = async (who: string, id: string, action: string, orgId: string | null = null, reason: string | null = null, sweep = false) => {
  await h.asUser(who);
  return h.failure("select public.resolve_organization_request($1, $2, $3, $4, $5)", [id, action, orgId, reason, sweep]);
};

const auditCount = async () => {
  await h.asOwner();
  return (await one<{ n: number }>("select count(*)::int as n from public.verification_audit_log where action like 'registry.%'")).n;
};

// ---------------------------------------------------------------------------
describe("every function, called directly by the wrong person", () => {
  type Fn = { name: string; args: string[] };
  const MEMBER_CALLABLE = new Set([
    "registry_domain_allows", "registry_address_allows", "registry_domain_lookup",
    "submit_organization_request", "withdraw_organization_request",
  ]);
  let fns: Fn[] = [];
  beforeAll(async () => {
    await h.asOwner();
    fns = await h.rows<Fn>(`
      select p.proname as name,
        coalesce((select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes::oid[]) with ordinality as u(t, o)), '{}') as args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and (p.proname like 'registry\\_%' or p.proname in ('submit_organization_request', 'withdraw_organization_request', 'resolve_organization_request'))
      order by 1`);
  });
  const call = (f: Fn) => `select * from public.${f.name}(${f.args.map((a) => `null::${a}`).join(", ")})`;

  it("finds all 20 functions the two migrations add (so none can be added without being tested)", () => {
    expect(fns.length).toBe(20);
  });

  it("refuses a signed-in member who is not an administrator, for every reviewer function", async () => {
    for (const who of [alice, bob, dave]) {
      await h.asUser(who);
      for (const f of fns.filter((f) => !MEMBER_CALLABLE.has(f.name))) {
        expect(await h.failure(call(f)), `${f.name} as ${who}`).toMatch(NOT_ALLOWED);
      }
    }
  });

  it("gives a visitor who is not signed in no execute right on any of them", async () => {
    await h.asUser(null);
    for (const f of fns) expect(await h.failure(call(f)), f.name).toMatch(DENIED);
  });

  it("leaves the member-facing matching functions answering false or empty to someone who has not finished joining", async () => {
    const id = await org();
    await domain(id);
    await h.asUser(dave);
    expect((await one<{ ok: boolean }>("select public.registry_domain_allows('keystone.example', 'school_email', $1, null) as ok", [id])).ok).toBe(false);
    expect(await count("select * from public.registry_domain_lookup('keystone.example', 'school_email')")).toBe(0);
    await h.failure("select public.submit_organization_request('Fictional Clinic', 'employer', null)");
    expect(await h.failure("select public.submit_organization_request('Fictional Clinic', 'employer', null)")).toMatch(NOT_ALLOWED);
    expect(await h.failure("select public.withdraw_organization_request($1)", [id])).toMatch(NOT_ALLOWED);
  });

  it("does not let a call with null or unknown ids change anything (every update names its row)", async () => {
    const id = await org();
    const d = await domain(id);
    await h.asOwner();
    const before = await one<{ o: number; dm: number; s: number; r: number }>(
      `select (select count(*) from public.verification_organizations where status = 'confirmed')::int as o,
              (select count(*) from public.organization_domains where status = 'confirmed')::int as dm,
              (select count(*) from public.registry_sources where status = 'confirmed')::int as s,
              (select count(*) from public.organization_requests where status = 'submitted')::int as r`,
    );
    const unknown = "00000000-0000-0000-0000-0000000000ee";
    await asAdmin();
    for (const target of [null, unknown]) {
      for (const entity of ["source", "organization", "site", "domain"]) {
        for (const outcome of ["confirm", "renew", "deactivate"]) {
          const failure = await h.failure("select public.registry_review($1, $2, $3, $4, 180)", [entity, target, outcome, null]);
          expect(failure, `${entity} ${outcome} ${target}`).not.toBeNull();
        }
      }
      expect(await h.failure("select public.registry_set_domain_shared($1, true)", [target])).toMatch(/not open for editing/);
      expect(await h.failure("select public.registry_edit_organization($1, 'x y', null, null, '{}', null, null, null, null)", [target])).toMatch(/not open for editing/);
      expect(await h.failure("select public.resolve_organization_request($1, 'decline', null, 'other')", [target])).toMatch(/not waiting for review/);
    }
    await h.asUser(alice);
    expect(await h.failure("select public.withdraw_organization_request(null)")).toMatch(/cannot be withdrawn/);
    await h.asOwner();
    const after = await one<{ o: number; dm: number; s: number; r: number }>(
      `select (select count(*) from public.verification_organizations where status = 'confirmed')::int as o,
              (select count(*) from public.organization_domains where status = 'confirmed')::int as dm,
              (select count(*) from public.registry_sources where status = 'confirmed')::int as s,
              (select count(*) from public.organization_requests where status = 'submitted')::int as r`,
    );
    expect(after).toEqual(before);
    expect((await one<{ status: string }>("select status from public.organization_domains where id = $1", [d])).status).toBe("confirmed");
  });

  it("leaves no audit row behind for a call that failed", async () => {
    const id = await org();
    const before = await auditCount();
    await asAdmin();
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', null, 180)", [id])).not.toBeNull();
    expect(await h.failure("select public.registry_add_domain($1, 'Not A Host', 'school_email', '{student}')", [id])).not.toBeNull();
    expect(await h.failure("select public.resolve_organization_request('00000000-0000-0000-0000-0000000000ee', 'create')")).not.toBeNull();
    expect(await auditCount()).toBe(before);
  });
});

// ---------------------------------------------------------------------------
describe("an administrator whose account is suspended", () => {
  it("is still an administrator to the database (inherited from private.is_admin; the app turns them away first)", async () => {
    // Recorded as an observation, not an endorsement: the reviewer functions inherit `private.is_admin()`,
    // which does not look at member_status. Suspension is applied by the application (requireMember sends
    // them to /suspended) and by private.is_member(), so a suspended administrator who called the database
    // directly with a valid session could still change the registry. The same is true of every earlier
    // reviewer function. If that is ever tightened, change the expectation here.
    await h.asOwner();
    await h.db.query("insert into public.member_status (user_id, status, reason, updated_at) values ($1, 'suspended', 'test', now())", [admin]);
    await asAdmin();
    const refused = await h.failure("select public.registry_add_source('Publisher', 'https://a.example/x', 'A fact worth stating.')");
    expect(refused === null || /Not allowed/.test(refused)).toBe(true);
    // Whatever the answer, a suspended person never counts as a member for matching.
    const id = await org();
    await domain(id);
    await h.asOwner();
    await h.db.query("insert into public.member_status (user_id, status, reason, updated_at) values ($1, 'suspended', 'test', now())", [alice]);
    expect(await allows("keystone.example", id)).toBe(false);
    await h.asUser(alice);
    expect(await h.failure("select public.submit_organization_request('Fictional Clinic', 'employer', null)")).toMatch(NOT_ALLOWED);
  });
});

// ---------------------------------------------------------------------------
describe("replays and two reviewers on the same suggestion", () => {
  it("settles a suggestion once: a second create, merge or decline, by anyone, is refused", async () => {
    const existing = await org("Existing Employer", { kind: "employer" });
    for (const [action, orgId, reason] of [["create", null, null], ["decline", null, "other"], ["merge", existing, null]] as const) {
      const { id } = await submit(alice, `Replayed ${action} Clinic`, "employer");
      expect(await resolveAs(admin, id, action, orgId, reason)).toBeNull();
      for (const again of ["create", "decline", "merge"]) {
        expect(await resolveAs(admin, id, again, existing, "other"), `${action} then ${again}`).toMatch(/not waiting for review/);
      }
      expect(await resolveAs(admin2, id, "decline", null, "other"), `${action} second reviewer`).toMatch(/not waiting for review/);
      await h.asUser(alice);
      await h.failure("select 1");
      expect(await h.failure("select public.withdraw_organization_request($1)", [id])).toMatch(/cannot be withdrawn/);
    }
  });

  it("lets only the first of two reviewers win, and records only the winner", async () => {
    const { id } = await submit(alice, "Raced Clinic", "employer");
    expect(await resolveAs(admin, id, "create")).toBeNull();
    expect(await resolveAs(admin2, id, "decline", null, "out_of_scope")).toMatch(/not waiting for review/);
    await h.asOwner();
    const row = await one<{ status: string; resolved_by: string; decline_reason: string | null }>(
      "select status, resolved_by, decline_reason from public.organization_requests where id = $1", [id],
    );
    expect(row).toEqual({ status: "created", resolved_by: admin, decline_reason: null });
    expect(await count("select 1 from public.verification_audit_log where target_id = $1 and action like 'registry.request_%'", [id])).toBe(2); // submitted + created
  });

  it("does not let a sweep settle a suggestion that was already settled, or create two entries for it", async () => {
    const first = await submit(alice, "Swept Clinic", "employer");
    const second = await submit(bob, "SWEPT CLINIC", "employer");
    expect(await resolveAs(admin, second.id, "decline", null, "other")).toBeNull();
    expect(await resolveAs(admin2, first.id, "create", null, null, true)).toBeNull();
    await h.asOwner();
    const rows = await h.rows<{ id: string; status: string; decline_reason: string | null }>("select id, status, decline_reason from public.organization_requests");
    expect(rows.find((r) => r.id === second.id)).toMatchObject({ status: "declined", decline_reason: "other" });
    expect(await count("select 1 from public.verification_organizations where name = 'Swept Clinic'")).toBe(1);
  });

  it("cannot merge into an entry that was retired, and cannot create a name another reviewer just created", async () => {
    const gone = await org("Retired Employer", { kind: "employer" });
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'deactivate')", [gone]);
    const { id } = await submit(alice, "Retired Employer Group", "employer");
    expect(await resolveAs(admin, id, "merge", gone)).toMatch(/still listed/);
    // A name freed by retiring can be listed again.
    const again = await submit(bob, "Retired Employer", "employer");
    expect(await resolveAs(admin, again.id, "create")).toBeNull();
    const dup = await submit(carol, "retired   employer", "employer");
    expect(await resolveAs(admin2, dup.id, "create")).toMatch(/already exists/);
  });

  it("replays of review steps change nothing the second time", async () => {
    const id = await org();
    const d = await domain(id);
    await h.asOwner();
    const src = (await one<{ source_id: string }>("select source_id from public.verification_organizations where id = $1", [id])).source_id;
    await asAdmin();
    expect(await h.failure("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d, src])).toMatch(/Nothing to do/);
    expect(await h.failure("select public.registry_review('source', $1, 'confirm', null, 180)", [src])).toMatch(/Nothing to do/);
    await h.db.query("select public.registry_review('domain', $1, 'deactivate')", [d]);
    expect(await h.failure("select public.registry_review('domain', $1, 'deactivate')", [d])).toMatch(/Nothing to do/);
    expect(await h.failure("select public.registry_review('domain', $1, 'renew', $2, 180)", [d, src])).toMatch(/Nothing to do/);
    expect(await h.failure("select public.registry_set_domain_shared($1, true)", [d])).toMatch(/not open for editing/);
    // A retired entry cannot be edited back to life either.
    await h.db.query("select public.registry_review('organization', $1, 'deactivate')", [id]);
    expect(await h.failure("select public.registry_edit_organization($1, 'Back Again', null, null, '{}', null, null, null, null)", [id])).toMatch(/not open for editing/);
    expect(await h.failure("select public.registry_add_domain($1, 'late.example', 'school_email', '{student}')", [id])).toMatch(/still listed/);
    expect(await h.failure("select public.registry_add_site($1, 'campus', 'Late campus')", [id])).toMatch(/still listed/);
  });
});

// ---------------------------------------------------------------------------
describe("limits: boundaries and the day rolling over", () => {
  const seedRequests = async (who: string, n: number, ageSql: string, status = "submitted") => {
    await h.asOwner();
    await h.db.exec(`insert into public.organization_requests (requester_id, name, name_key, kind, status, created_at, resolved_at, decline_reason)
      select '${who}', 'Aged suggestion ' || g || ' of ${who.slice(-2)}', 'aged suggestion ' || g || ' ${who.slice(-2)}', 'employer', '${status}',
             now() - interval '${ageSql}',
             case when '${status}' in ('created','merged','declined') then now() else null end,
             case when '${status}' = 'declined' then 'other' end
      from generate_series(1, ${n}) g`);
  };

  it("counts a suggestion for 24 hours and not a minute longer", async () => {
    await seedRequests(alice, 3, "23 hours 59 minutes", "declined");
    expect(await submitFails(alice, "Inside the window")).toMatch(/several suggestions today/);
    await h.asOwner();
    await h.db.exec("delete from public.organization_requests");
    await seedRequests(alice, 3, "24 hours 1 minute", "declined");
    expect(await submitFails(alice, "Just outside the window")).toBeNull();
  });

  it("counts withdrawn and settled suggestions toward the daily limit, so withdrawing is no way round it", async () => {
    const a = await submit(alice, "First Withdrawn Clinic");
    await h.asUser(alice);
    await h.db.query("select public.withdraw_organization_request($1)", [a.id]);
    const b = await submit(alice, "Second Declined Clinic");
    expect(await resolveAs(admin, b.id, "decline", null, "other")).toBeNull();
    const c = await submit(alice, "Third Created Clinic");
    expect(await resolveAs(admin, c.id, "create")).toBeNull();
    expect(await submitFails(alice, "Fourth Clinic")).toMatch(/several suggestions today/);
    expect(await submitFails(bob, "Fourth Clinic")).toBeNull();
  });

  it("allows a fourth and fifth only across days, and refuses a sixth while five wait (five open is the hard stop)", async () => {
    await seedRequests(alice, 4, "3 days");
    expect(await submitFails(alice, "Fifth open Clinic")).toBeNull();
    expect(await submitFails(alice, "Sixth open Clinic")).toMatch(/several suggestions waiting/);
  });

  it("holds the queue at 500 open: 499 still takes one, 500 does not, and settling one reopens it", async () => {
    await h.asOwner();
    await h.db.exec(`insert into public.organization_requests (requester_id, name, name_key, kind, created_at)
      select (array['${alice}','${carol}','${admin}','${admin2}']::uuid[])[(g % 4) + 1], 'Queue ' || g, 'queue ' || g, 'employer', now() - interval '3 days'
      from generate_series(1, 499) g`);
    const last = await submit(bob, "The five hundredth");
    expect(await submitFails(bob, "The five hundred and first")).toMatch(/cannot take new suggestions/);
    expect(await resolveAs(admin, last.id, "decline", null, "other")).toBeNull();
    expect(await submitFails(bob, "The five hundred and first")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("hostile text in a suggestion and in registry fields", () => {
  const OK_SITE = "https://clinic.example/about";
  it("accepts a 200-character name and refuses 201, 2 and an empty or blank one", async () => {
    expect(await submitFails(alice, "N".repeat(200))).toBeNull();
    for (const name of ["N".repeat(201), "ab", "", "   ", "\t\n"]) {
      expect(await submitFails(bob, name), JSON.stringify(name).slice(0, 30)).toMatch(/Check the form/);
    }
  });

  it("refuses control characters and markup in a name", async () => {
    for (const name of ["Clinic\u0007bell", "Clinic\u007fdel", "Clinic\u001bescape", "Clinic <b>bold</b>", "Clinic > Hospital", "Mail me@clinic.example", "Go to HTTP://evil.example now", "Clinic \u0001 one"]) {
      expect(await submitFails(alice, name), JSON.stringify(name)).toMatch(/Check the form/);
    }
  });

  it("turns tabs, newlines and runs of spaces inside a name into single spaces before storing it", async () => {
    const { id } = await submit(alice, "  Clinique\t\nde   l'Étoile  ", "clinic_or_pharmacy");
    expect((await one<{ name: string }>("select name from public.organization_requests where id = $1", [id])).name).toBe("Clinique de l'Étoile");
  });

  it("refuses every website that is not a plain public https address", async () => {
    const bad = [
      "javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "file:///etc/passwd",
      "//evil.example", "HTTPS://clinic.example", "http://clinic.example", "ftp://clinic.example", "https:clinic.example",
      "https://user@clinic.example", "https://user:pw@clinic.example", "https://clinic.example@evil.example",
      "https://clinic.example/#frag", "https://clinic.example/a b", "https://clinic.example/\tx", "https://clinic.example/\nx",
      "https://clinic.example/?access_token=abc", "https://clinic.example/?Signature=abc", "https://clinic.example/?password=abc",
      `https://clinic.example/${"a".repeat(300)}`,
    ];
    for (const site of bad) expect(await submitFails(alice, "Fictional Clinic", "employer", site), JSON.stringify(site).slice(0, 60)).toMatch(/Check the form/);
    expect(await submitFails(alice, "Fictional Clinic", "employer", OK_SITE)).toBeNull();
    expect(await submitFails(bob, "Fictional Clinic Two", "employer", `https://clinic.example/${"a".repeat(270)}`)).toBeNull(); // exactly under 300
  });

  it("stores a website only as text for staff: the created entry has no official address and no host", async () => {
    const { id } = await submit(alice, "Hostile Site Clinic", "employer", "https://evil.example/login");
    expect(await resolveAs(admin, id, "create")).toBeNull();
    await h.asOwner();
    const created = await one<{ official_url: string | null; suggested_url: string }>(
      "select official_url, suggested_url from public.verification_organizations where name = 'Hostile Site Clinic'",
    );
    expect(created.official_url).toBeNull();
    expect(created.suggested_url).toBe("https://evil.example/login");
    expect(await count("select 1 from public.organization_domains where hostname = 'evil.example'")).toBe(0);
    // And the member functions that exist for matching still say no for the suggested host.
    expect(await count("select * from public.registry_domain_lookup('evil.example', 'school_email')")).toBe(0);
  });

  it("applies the same address rules to a source and to an official website a steward types", async () => {
    await asAdmin();
    for (const url of ["javascript:alert(1)", "data:text/plain,x", "http://a.example/x", "https://u:p@a.example/x", "https://a.example/#x", "https://a.example/?token=1", "https://a.example/ x", `https://a.example/${"a".repeat(500)}`]) {
      expect(await h.failure("select public.registry_add_source('Publisher', $1, 'A fact worth stating.')", [url]), url.slice(0, 40)).toMatch(/Check the source/);
    }
    // The scheme and length rules hold for an official website too (the stricter credential, fragment and
    // token rules do not: see DEFECT-8).
    for (const url of ["javascript:alert(1)", "data:text/plain,x", "http://a.example/x", "https://a.example/ x", `https://a.example/${"a".repeat(500)}`]) {
      expect(await h.failure("select public.registry_add_organization('employer', 'Official Url Org', null, null, '{}', null, null, $1)", [url]), url.slice(0, 40)).toMatch(/Check the organization/);
    }
    expect(await h.failure("select public.registry_add_source('P', 'https://a.example/x', 'A fact worth stating.')")).toMatch(/Check the source/);
    expect(await h.failure("select public.registry_add_source('Publisher', 'https://a.example/x', 'tiny')")).toMatch(/Check the source/);
    expect(await h.failure("select public.registry_add_source('Publisher', 'https://a.example/x', 'A fact worth stating.', 'LIVE')")).toMatch(/Check the source/);
  });

  it("keeps aliases and notes inside their bounds", async () => {
    await asAdmin();
    const many = Array.from({ length: 21 }, (_, i) => `Alias ${i}`);
    expect(await h.failure("select public.registry_add_organization('employer', 'Many Alias Org', null, null, $1::text[])", [many])).toMatch(/Check the organization/);
    expect(await h.failure("select public.registry_add_organization('employer', 'Long Note Org', null, null, '{}', null, null, null, $1)", ["n".repeat(1001)])).toMatch(/Check the organization/);
    expect(await h.failure("select public.registry_add_organization('employer', 'Long Alias Org', null, null, $1::text[])", [[`${"a".repeat(2001)}`]])).toMatch(/Check the organization/);
  });
});

// ---------------------------------------------------------------------------
describe("host spelling", () => {
  const host = async (input: string | null) => (await one<{ h: string | null }>("select private.normalize_hostname($1) as h", [input])).h;
  const mail = async (input: string | null) => (await one<{ h: string | null }>("select private.email_host($1) as h", [input])).h;

  it("accepts only the one stored spelling and refuses the rest", async () => {
    await h.asOwner();
    const good: Record<string, string> = {
      "School.Example": "school.example", "a.bc": "a.bc", "xn--bcher-kva.example": "xn--bcher-kva.example", "a.xn--p1ai": "a.xn--p1ai",
      [`${"a".repeat(63)}.example`]: `${"a".repeat(63)}.example`, "1-2.example": "1-2.example", "a--b.example": "a--b.example",
    };
    for (const [input, expected] of Object.entries(good)) expect(await host(input), input).toBe(expected);
    const bad = [
      null, "", "school", "school.", ".school.example", "school.example.", "school..example", "-school.example", "school-.example", "sch_ool.example",
      "school.example:8080", "school.example/", "user@school.example", "user:pw@school.example", "school.123", "1.2.3.4", "[::1]", "::1",
      "school .example", "school.example\n", "\tschool.example", `${"a".repeat(64)}.example`, `${"a.".repeat(130)}example`,
      "school.exa mple", "school.e", "school.xn--", "*.school.example", "bücher.example", "школа.example", "school.example ", "school.example​",
    ];
    for (const input of bad) expect(await host(input), JSON.stringify(input)).toBeNull();
  });

  it("never lets a display name, angle brackets, a comma, a quoted part or a second @ yield a host", async () => {
    await h.asOwner();
    for (const input of [
      "Jane <jane@keystone.example>", "<jane@keystone.example>", "jane@keystone.example,jane@evil.example", "jane@keystone.example;jane@evil.example",
      "\"jane@evil.example\"@keystone.example", "jane@@keystone.example", "jane@keystone.example@", "jane@keystone.example ", " jane@keystone.example",
      "jane@keystone.example\r\n", "jane@[192.0.2.1]", "jane@keystone.example.", "jane@KEYSTONE.EXAMPLE:25",
    ]) expect(await mail(input), JSON.stringify(input)).toBeNull();
    expect(await mail("Jane.Doe+tag@KEYSTONE.example")).toBe("keystone.example");
    expect(await mail(`${"a".repeat(64)}@keystone.example`)).toBe("keystone.example");
    expect(await mail(`${"a".repeat(65)}@keystone.example`)).toBeNull();
  });

  it("agrees with the TypeScript twin on 3000 generated hostile hosts and addresses", async () => {
    // A seeded generator, so a failure can be replayed. Tokens mix real-looking labels with every trick the
    // specification names: dots, ports, @, brackets, punycode, case folding traps, zero-width and look-alike
    // characters, whitespace and control characters (not NUL: PostgreSQL text cannot hold one).
    let seed = 20261209;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const tokens = [
      "keystone", "example", "school", "mail", "KEYSTONE", "Example", "a", "b", "x1", "9", "-", "--", "_", ".", ".", ".", "..", "@", "@", ":", ":443",
      "/", "?", "#", " ", "\t", "\n", "\r", "\u0001", "\u007f", " ", " ", "​", "﻿", "\u0085", "K", "е", "о", "é",
      "ö", "．", "。", "ａ", "ſ", "xn--", "xn--bcher-kva", "com", "ca", "*", "[", "]", "<", ">", "\"", ",", ";", "%", "+", "=", "!",
      "a".repeat(63), "b".repeat(64), "٠", "ı", "İ", "i̇",
    ];
    const cases: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const n = 1 + Math.floor(rand() * 7);
      let s = "";
      for (let j = 0; j < n; j++) s += tokens[Math.floor(rand() * tokens.length)];
      cases.push(s);
    }
    await h.asOwner();
    const mismatches: string[] = [];
    for (const s of cases) {
      const host = (await one<{ h: string | null }>("select private.normalize_hostname($1) as h", [s])).h;
      const address = (await one<{ h: string | null }>("select private.email_host($1) as h", [s])).h;
      if (host !== normalizeHostname(s)) mismatches.push(`host ${JSON.stringify(s)} sql=${host} ts=${normalizeHostname(s)}`);
      if (address !== emailHost(s)) mismatches.push(`address ${JSON.stringify(s)} sql=${address} ts=${emailHost(s)}`);
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
  });

  it("never lets either side return the registered host for anything but that host or an address at it", async () => {
    await h.asOwner();
    for (const s of ["keystone.example ", "keystone.example ", "​keystone.example", "keystone.example﻿", "keystone.exam­ple", "keystone.example\u0085"]) {
      expect((await one<{ h: string | null }>("select private.normalize_hostname($1) as h", [s])).h, JSON.stringify(s)).toBeNull();
      expect((await one<{ h: string | null }>("select private.email_host($1) as h", ["a@" + s])).h, JSON.stringify(s)).toBeNull();
    }
  });

  it("stores punycode as its own host, which never matches the host it imitates", async () => {
    const id = await org();
    await domain(id, "keystone.example");
    await domain(id, "xn--keystne-rua.example", { populations: ["student"] }); // "keystöne" in punycode
    expect(await allows("keystone.example", id)).toBe(true);
    expect(await allows("xn--keystne-rua.example", id)).toBe(true);
    expect(await allows("keystöne.example", id)).toBe(false);
    expect(await addressAllows("a@keystöne.example", id)).toBe(false);
    expect(await addressAllows("a@XN--KEYSTNE-RUA.EXAMPLE", id)).toBe(true);
  });

  it("does not let a subdomain of a confirmed host inherit it, or a host be confirmed for the wrong organization or purpose", async () => {
    const a = await org("School A");
    const b = await org("School B");
    await domain(a, "a-school.example");
    expect(await allows("sub.a-school.example", a)).toBe(false);
    expect(await allows("a-school.example", b)).toBe(false);
    expect(await allows("a-school.example", a, null, "work_email")).toBe(false);
    expect(await addressAllows("x@sub.a-school.example", a)).toBe(false);
    expect(await addressAllows("x@a-school.example", b)).toBe(false);
    // The lookup names the one owner and nothing else.
    await h.asUser(alice);
    const lookup = await h.rows<{ organization_id: string }>("select organization_id from public.registry_domain_lookup('A-School.Example', 'school_email')");
    expect(lookup.map((r) => r.organization_id)).toEqual([a]);
  });

  it("stores each of a repeated or odd populations list once and refuses unknown ones", async () => {
    const id = await org();
    await asAdmin();
    expect(await h.failure("select public.registry_add_domain($1, 'p.example', 'school_email', '{student,wizard}')", [id])).toMatch(/Check the domain/);
    expect(await h.failure("select public.registry_add_domain($1, 'p.example', 'bank_email', '{student}')", [id])).toMatch(/Check the domain/);
    expect(await h.failure("select public.registry_add_domain($1, 'p.example', 'school_email', '{student,NULL}')", [id])).toMatch(/Check the domain/);
  });

  it("documents that a shared host answers true for each organization that shares it (callers must use the lookup to see sharing)", async () => {
    const network = await org("Fictional Network", { kind: "healthcare_network" });
    const hospital = await org("Fictional Hospital", { kind: "healthcare_establishment" });
    const d1 = await domain(network, "shared.example", { purpose: "work_email", populations: ["employee"] });
    const d2 = await domain(hospital, "shared.example", { purpose: "work_email", populations: ["employee"], confirm: false });
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_set_domain_shared($1, true)", [d1]);
    await h.db.query("select public.registry_set_domain_shared($1, true)", [d2]);
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d2, src]);
    // Observation: both answer true, so a caller that asks only registry_domain_allows(host, ..., hospital)
    // would treat a network-wide host as proof of one hospital. Spec 3.3 forbids that inference. The lookup
    // carries is_shared; the boolean helper does not.
    expect(await allows("shared.example", network, "employee", "work_email")).toBe(true);
    expect(await allows("shared.example", hospital, "employee", "work_email")).toBe(true);
    await h.asUser(alice);
    expect((await h.rows<{ is_shared: boolean }>("select is_shared from public.registry_domain_lookup('shared.example', 'work_email')")).every((r) => r.is_shared)).toBe(true);
  });

  it("lets any member probe which hosts are confirmed (documented: the lookup is an oracle for the host list)", async () => {
    const id = await org();
    await domain(id, "probe.example", { populations: ["student", "staff"] });
    await h.asUser(bob);
    const hit = await one<{ populations: string[] }>("select populations from public.registry_domain_lookup('probe.example', 'school_email')");
    expect(hit.populations.sort()).toEqual(["staff", "student"]);
    expect(await count("select * from public.registry_domain_lookup('nothing.example', 'school_email')")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("the exact review instant", () => {
  const inTransaction = async (body: () => Promise<void>) => {
    await h.asOwner();
    await h.db.exec("begin");
    try {
      await body();
    } finally {
      // Roll back first: after an error the transaction is aborted and nothing else would run.
      await h.db.exec("rollback");
      await h.asOwner();
    }
  };

  it("treats a date equal to now as overdue for a host, an organization and a source, and a microsecond later as current", async () => {
    const id = await org();
    const d = await domain(id);
    await h.asOwner();
    const src = (await one<{ source_id: string }>("select source_id from public.organization_domains where id = $1", [d])).source_id;
    for (const [table, key] of [["organization_domains", d], ["verification_organizations", id], ["registry_sources", src]] as const) {
      await inTransaction(async () => {
        await h.db.query(`update public.${table} set review_due_at = now() where id = $1`, [key]);
        expect(await allows("keystone.example", id), `${table} due now`).toBe(false);
        await asAdmin();
        expect(await count("select * from public.registry_stewardship_due() where reason = 'overdue'"), `${table} listed`).toBeGreaterThan(0);
      });
      await inTransaction(async () => {
        await h.db.query(`update public.${table} set review_due_at = now() + interval '1 microsecond' where id = $1`, [key]);
        expect(await allows("keystone.example", id), `${table} due in a microsecond`).toBe(true);
        await asAdmin();
        expect(await count("select * from public.registry_stewardship_due() where reason = 'overdue' and entity <> 'method'"), `${table} not listed`).toBe(0);
      });
    }
    expect(await allows("keystone.example", id)).toBe(true);
  });

  it("closes a linked method at exactly the due instant and opens it a microsecond before", async () => {
    await h.asOwner();
    const laval = (await one<{ id: string }>("select id from public.academic_institutions where slug = 'laval'")).id;
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);
    const start = async (due: string) => {
      let failure: string | null = null;
      await inTransaction(async () => {
        await h.db.query(`update public.registry_sources set review_due_at = ${due} where id = $1`, [src]);
        await h.asUser(alice);
        failure = await h.failure("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'REGISTRAR_CONFIRMATION')", [laval]);
      });
      return failure;
    };
    expect(await start("now()")).toMatch(/not available for this institution right now/);
    expect(await start("now() + interval '1 microsecond'")).toBeNull();
  });

  it("counts a null review date on a linked source as closed, never as open", async () => {
    await h.asOwner();
    const laval = (await one<{ id: string }>("select id from public.academic_institutions where slug = 'laval'")).id;
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);
    await h.asOwner();
    // The table forbids a confirmed source without a date, so go through "unconfirmed", the other closed state.
    await h.db.query("update public.registry_sources set status = 'unconfirmed', review_due_at = null where id = $1", [src]);
    await h.asUser(alice);
    expect(await h.failure("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'REGISTRAR_CONFIRMATION')", [laval])).toMatch(/right now/);
  });

  it("does not close a request that is already open, even one that is submitted, when its source goes stale", async () => {
    await h.asOwner();
    const laval = (await one<{ id: string }>("select id from public.academic_institutions where slug = 'laval'")).id;
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);
    await h.asUser(alice);
    const req = (await one<{ id: string }>("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'REGISTRAR_CONFIRMATION') as id", [laval])).id;
    await h.asOwner();
    await h.db.query("update public.registry_sources set review_due_at = now() - interval '1 day' where id = $1", [src]);
    await h.asUser(alice);
    await h.db.query("select public.skip_email_step($1)", [req]);
    await h.db.query("select public.submit_student_verification($1, 'student-verification-2026-11-draft')", [req]);
    expect((await one<{ status: string }>("select status from public.student_verification_requests where id = $1", [req])).status).not.toBe("DRAFT");
    // The same member cannot open a second one by the stale method.
    expect(await h.failure("select public.start_student_verification($1, null, 'CURRENT_STUDENT', 'REGISTRAR_CONFIRMATION')", [laval])).toMatch(/right now/);
  });
});

// ---------------------------------------------------------------------------
describe("the audit trail", () => {
  it("writes exactly one row per successful reviewer function, to the actor, with ids and decisions only", async () => {
    const before = await auditCount();
    const src = await source(); // add + confirm = 2
    const id = await org("Audit Org"); // add + (source add + confirm) + confirm
    await asAdmin();
    await h.db.query("select public.registry_edit_organization($1, 'Audit Org Two', null, null, '{}', null, null, null, null)", [id]);
    const site = (await one<{ id: string }>("select public.registry_add_site($1, 'campus', 'Audit campus') as id", [id])).id;
    const d = (await one<{ id: string }>("select public.registry_add_domain($1, 'audit.example', 'school_email', '{student}') as id", [id])).id;
    await h.db.query("select public.registry_set_domain_shared($1, true)", [d]);
    await h.db.query("select public.registry_review('site', $1, 'deactivate')", [site]);
    const inst = (await one<{ id: string }>("select id from public.academic_institutions where slug = 'laval'")).id;
    await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [inst, src]);
    await h.asOwner();
    const rows = await h.rows<{ action: string; actor_id: string; metadata: unknown }>(
      "select action, actor_id, metadata from public.verification_audit_log where action like 'registry.%' order by created_at, id",
    );
    // source: add + confirm (2); org: add + its own source (2) + confirm (4 in all); then edit, add site,
    // add domain, share, retire site, link method (6).
    expect(rows.length - before).toBe(2 + 4 + 6);
    expect(rows.every((r) => r.actor_id === admin)).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/Audit Org|audit\.example|Audit campus|registry\.example/);
  });

  it("cannot be changed or removed by anyone: not by a member, an administrator, or the table owner", async () => {
    const id = await org("Audit Immutable Org");
    await h.asOwner();
    const row = await one<{ id: string }>("select id from public.verification_audit_log where target_id = $1 limit 1", [id]);
    for (const who of [alice, admin]) {
      await h.asUser(who);
      expect(await h.failure("update public.verification_audit_log set actor_id = null where id = $1", [row.id]), `${who} update`).toMatch(DENIED);
      expect(await h.failure("delete from public.verification_audit_log where id = $1", [row.id]), `${who} delete`).toMatch(DENIED);
      expect(await h.failure("insert into public.verification_audit_log (actor_id, action, target_type) values ($1, 'registry.add', 'organization')", [who])).toMatch(DENIED);
    }
    await h.asOwner();
    expect(await h.failure("update public.verification_audit_log set action = 'registry.forged' where id = $1", [row.id])).toMatch(/append|immutable|cannot/i);
    expect(await h.failure("delete from public.verification_audit_log where id = $1", [row.id])).toMatch(/append|immutable|cannot/i);
  });

  it("records a refused self-resolution as nothing, and a suggestion as the requester, with no name or website in either", async () => {
    const mine = await submit(admin, "Admin Own Clinic", "employer", "https://own.example");
    expect(await resolveAs(admin, mine.id, "create")).toMatch(/your own suggestion/);
    await h.asOwner();
    const rows = await h.rows<{ action: string; actor_id: string; metadata: unknown }>("select action, actor_id, metadata from public.verification_audit_log where target_id = $1", [mine.id]);
    expect(rows.map((r) => r.action)).toEqual(["registry.request_submitted"]);
    expect(JSON.stringify(rows)).not.toMatch(/Admin Own|own\.example/);
  });
});

// ---------------------------------------------------------------------------
describe("privileges as the migrations really leave them", () => {
  const priv = `
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig, n.nspname as schema,
      has_function_privilege('anon', p.oid, 'execute') as anon,
      has_function_privilege('authenticated', p.oid, 'execute') as auth,
      exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') order by 1`;
  type Row = { sig: string; schema: string; anon: boolean; auth: boolean; pub: boolean };
  let before: Row[];
  let after: Row[];

  // Both databases start with hosted Supabase's habit of granting execute on every new public function
  // to anon and authenticated, so a function the migration forgot to revoke would show up here.
  const build = async (skip: (file: string) => boolean) => {
    const db = new PGlite();
    await db.exec(supabaseStubs);
    await db.exec("alter default privileges in schema public grant execute on functions to anon, authenticated;");
    for (const file of readdirSync(migrationsDir).sort()) if (!skip(file)) await db.exec(readFileSync(path.join(migrationsDir, file), "utf8"));
    const rows = (await db.query<Row>(priv)).rows;
    await db.close();
    return rows;
  };

  beforeAll(async () => {
    // Later migrations (work email) build on the registry, so they are left out of both databases: this
    // block is about what the registry migrations alone change.
    const later = (f: string) => f >= "20261130";
    before = await build((f) => f.startsWith("20261120000001") || f.startsWith("20261120000002") || later(f));
    after = await build(later);
  }, 240_000);

  it("changes no existing function's privileges (the per-function revoke touched nothing else)", () => {
    const old = new Map(before.map((r) => [r.sig, r]));
    const changed = after.filter((r) => old.has(r.sig) && JSON.stringify(old.get(r.sig)) !== JSON.stringify(r)).map((r) => r.sig);
    expect(changed).toEqual([]);
    expect(after.filter((r) => old.has(r.sig)).length).toBe(before.length);
  });

  it("gives the nine private helpers to no client role and no PUBLIC", () => {
    const fresh = new Set(before.map((r) => r.sig));
    const added = after.filter((r) => !fresh.has(r.sig));
    const priv = added.filter((r) => r.schema === "private");
    expect(priv.map((r) => r.sig.split("(")[0]).sort()).toEqual([
      "private.email_host", "private.guard_domain_ownership", "private.guard_method_source", "private.guard_organization",
      "private.mirror_institution", "private.name_key", "private.normalize_hostname", "private.org_slug", "private.require_fresh_method_source",
    ]);
    for (const r of priv) expect(r, r.sig).toMatchObject({ anon: false, auth: false, pub: false });
  });

  it("gives the 20 public functions to signed-in members only, never to anon or PUBLIC", () => {
    const fresh = new Set(before.map((r) => r.sig));
    const added = after.filter((r) => !fresh.has(r.sig) && r.schema === "public");
    expect(added.length).toBe(20);
    for (const r of added) expect(r, r.sig).toMatchObject({ anon: false, auth: true, pub: false });
  });

  it("grants no table right to anon on the new tables and no write right to anyone", async () => {
    await h.asOwner();
    for (const table of ["registry_sources", "verification_organizations", "organization_sites", "organization_domains", "organization_requests"]) {
      for (const priv of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
        const { ok } = await one<{ ok: boolean }>("select has_table_privilege('anon', $1, $2) as ok", [`public.${table}`, priv]);
        expect(ok, `anon ${priv} ${table}`).toBe(false);
      }
      for (const priv of ["insert", "update", "delete", "truncate"]) {
        const { ok } = await one<{ ok: boolean }>("select has_table_privilege('authenticated', $1, $2) as ok", [`public.${table}`, priv]);
        expect(ok, `authenticated ${priv} ${table}`).toBe(false);
      }
    }
    // Column grants: members read only the public columns of organizations, and nothing of sources or hosts.
    for (const [table, column] of [["registry_sources", "url"], ["organization_domains", "hostname"], ["verification_organizations", "review_due_at"], ["verification_organizations", "suggested_url"], ["organization_requests", "resolved_by"], ["organization_requests", "name_key"]] as const) {
      const { ok } = await one<{ ok: boolean }>("select has_column_privilege('authenticated', $1, $2, 'select') as ok", [`public.${table}`, column]);
      expect(ok, `${table}.${column}`).toBe(false);
    }
  });

  it("has row level security switched on for every new table", async () => {
    await h.asOwner();
    const rows = await h.rows<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relname in ('registry_sources', 'verification_organizations', 'organization_sites', 'organization_domains', 'organization_requests') and relkind = 'r'",
    );
    expect(rows.length).toBe(5);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("the seeded data against the sources the specification gives", () => {
  it("cites only addresses that appear in the specification or the repository, and invents no domain or website", async () => {
    await h.asOwner();
    const urls = (await h.rows<{ url: string }>("select url from public.registry_sources where created_at <= $1 order by url", [baseline])).map((r) => r.url);
    expect(urls.sort()).toEqual([
      "https://mcgill.service-now.com/itportal?id=kb_article_view&sysparm_article=KB0010628",
      "https://odnq.org/",
      "https://wiki.umontreal.ca/spaces/SIE/pages/127177883/FAQ%2BCourriel%2Binfonuagique",
      "https://www.cmq.org/fr/bottin",
      "https://www.inforoutefpt.org/orgSec.aspx?region=6&type=2",
      "https://www.oiiq.org/verifier-le-droit-d-exercice",
      "https://www.quebec.ca/education/cegeps-colleges-prives/etudier/liste-colleges",
      "https://www.quebec.ca/education/universite/etudier/liste-universites",
      "https://www.quebec.ca/emploi/informer-metier-profession/ordres-professionnels/liste-repertoire-membres",
      "https://www.quebec.ca/gouvernement/travailler-gouvernement/sante-services-sociaux/professionnels-diplomes-hors-canada/connaissance-quebec/etablissements",
    ].sort());
    // Nothing seeded is anything but unconfirmed or carries a population or an official address of its own.
    expect(await count("select 1 from public.registry_sources where status <> 'unconfirmed'")).toBe(0);
    expect(await count("select 1 from public.organization_domains where populations <> '{}' or source_id is not null")).toBe(0);
    expect(await count("select 1 from public.verification_organizations where created_at <= $1 and academic_institution_id is null and official_url is not null", [baseline])).toBe(0);
  });

  it("mirrors every institution kind the student flow allows into a kind the registry accepts", async () => {
    await h.asOwner();
    const kinds = (await h.rows<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'institutions_kind_valid'"))[0].def;
    const registryKinds = (await h.rows<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'vo_kind_valid'"))[0].def;
    for (const k of kinds.match(/'([a-z_]+)'/g) ?? []) expect(registryKinds, k).toContain(k);
  });

  it("states the seed counts the documentation gives", async () => {
    await h.asOwner();
    expect(await count("select 1 from public.verification_organizations where created_at <= $1 and academic_institution_id is not null", [baseline])).toBe(
      await count("select 1 from public.academic_institutions where created_at <= $1", [baseline]),
    );
  });
});

// ---------------------------------------------------------------------------
// Defects. These FAIL today. Each one is a real gap in the author's code, not a mistake in the test.
// ---------------------------------------------------------------------------
describe("defects (expected to fail until fixed)", () => {
  it("DEFECT-1: a reviewer's own suggestion must not be settled by a sweep they start on someone else's (resolve_organization_request, 'apply to same name')", async () => {
    const mine = await submit(admin, "Sweep Own Clinic", "employer");
    const theirs = await submit(alice, "SWEEP OWN CLINIC", "employer");
    expect(await resolveAs(admin, mine.id, "decline", null, "other")).toMatch(/your own suggestion/);
    expect(await resolveAs(admin, theirs.id, "create", null, null, true)).toBeNull();
    await h.asOwner();
    const own = await one<{ status: string; resolved_by: string | null }>("select status, resolved_by from public.organization_requests where id = $1", [mine.id]);
    expect(own.status, "the reviewer's own suggestion was resolved by the reviewer").toBe("submitted");
  });

  it("DEFECT-2: two different non-Latin names must not be treated as the same suggestion (private.name_key strips every non-a-z0-9 character)", async () => {
    expect(await submitFails(alice, "北京大学医院", "employer")).toBeNull();
    expect(await submitFails(alice, "上海交通大学", "employer")).toBeNull();
    await h.asOwner();
    expect(await one<{ k: string }>("select private.name_key('北京大学医院') as k")).not.toEqual({ k: "" });
  });

  it("DEFECT-3: a null kind must produce the form sentence, not a raw column error (submit_organization_request does not catch not_null_violation)", async () => {
    await h.asUser(alice);
    expect(await h.failure("select public.submit_organization_request('Fictional Clinic', null, null)")).toMatch(/Check the form/);
  });

  it("DEFECT-4: creating an entry from a suggestion must not duplicate an existing entry that has a municipality (vo_same_name_unique includes municipality, a created entry has none)", async () => {
    await org("Duplicate Test Hospital", { kind: "healthcare_establishment", municipality: "Montréal" });
    const { id } = await submit(alice, "Duplicate Test Hospital", "healthcare_establishment");
    expect(await resolveAs(admin, id, "create")).toMatch(/already exists/);
  });

  it("DEFECT-5: a bidirectional override or a zero-width character must not be accepted in a name a reviewer will read", async () => {
    for (const name of ["Clinic ‮evil‬", "Cli​nic Name"]) {
      expect(await submitFails(alice, name), JSON.stringify(name)).toMatch(/Check the form/);
    }
  });

  it("DEFECT-6: a website with an ASCII control character other than whitespace must be refused (orq_website_public only excludes whitespace and #)", async () => {
    expect(await submitFails(alice, "Fictional Clinic", "employer", "https://clinic.example/\u0001x")).toMatch(/Check the form/);
    expect(await submitFails(bob, "Fictional Clinic Two", "employer", "https://clinic.example/\u007fx")).toMatch(/Check the form/);
  });

  it("DEFECT-7: 'https://' with no host must be refused", async () => {
    expect(await submitFails(alice, "Fictional Clinic", "employer", "https://")).toMatch(/Check the form/);
  });

  it("DEFECT-8: an official website a steward types must obey the same credential, fragment and token rules as a source (vo_urls_https checks only scheme, length and whitespace; the zod schema comment says the database repeats every rule)", async () => {
    await asAdmin();
    for (const url of ["https://u:p@a.example/x", "https://a.example/#x", "https://a.example/?token=1"]) {
      expect(await h.failure("select public.registry_add_organization('employer', 'Official Url Org', null, null, '{}', null, null, $1)", [url]), url).toMatch(/Check the organization/);
    }
  });
});
