// @vitest-environment node
//
// The verification registry and the missing-organization route, run against the real migrations in
// PGlite. Every organization, host and person below is fictional (.example is a reserved name).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";
import { emailHost, normalizeHostname } from "../../src/features/registry/hostname";
import {
  LOOK_ALIKES,
  LOOK_ALIKE_ADDRESSES,
  REGISTERED_HOST,
  SAME_HOST,
  SAME_HOST_ADDRESSES,
} from "../../src/features/registry/spoof-cases";

let h: Harness;
let baseline: string;
const { alice, bob, carol, dave, admin } = ids;
const DENIED = /permission denied|row-level security/i;
const NOT_ALLOWED = /Not allowed/;
// PostgreSQL text cannot hold a NUL byte at all, so those inputs never reach a function.
const hasNul = (s: string) => s.includes("\u0000");

beforeAll(async () => {
  h = await createHarness();
  baseline = (await h.rows<{ t: string }>("select clock_timestamp()::text as t"))[0].t;
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  // Remove what a test created; the rows the migrations seeded stay.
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
// helpers (all act as the administrator unless said otherwise)
// ---------------------------------------------------------------------------
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await h.rows<T>(sql, params))[0];
const asAdmin = () => h.asUser(admin);

async function source(opts: { confirm?: boolean; days?: number; url?: string } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>(
    "select public.registry_add_source($1, $2, $3, 'DISCOVERED', null) as id",
    ["Fictional registrar", opts.url ?? `https://registry.example/${Math.random().toString(36).slice(2)}`, "Lists the fictional school's mail host."],
  );
  if (opts.confirm !== false) await h.db.query("select public.registry_review('source', $1, 'confirm', null, $2)", [id, opts.days ?? 180]);
  return id;
}

async function org(name = "Keystone School of Nursing", opts: { kind?: string; confirm?: boolean; src?: string; both?: boolean } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>(
    "select public.registry_add_organization($1, $2, $3, $4) as id",
    [opts.kind ?? "college", name, opts.both === false ? null : `${name} (EN)`, opts.both === false ? null : `${name} (FR)`],
  );
  if (opts.confirm !== false) {
    const src = opts.src ?? (await source());
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

async function domain(orgId: string, host = REGISTERED_HOST, opts: { populations?: string[]; confirm?: boolean; purpose?: string; src?: string } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>(
    "select public.registry_add_domain($1, $2, $3, $4::text[], null) as id",
    [orgId, host, opts.purpose ?? "school_email", opts.populations ?? ["student"]],
  );
  if (opts.confirm !== false) {
    const src = opts.src ?? (await source());
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

const allows = async (host: string, orgId: string, opts: { purpose?: string; population?: string | null; as?: string } = {}) => {
  await h.asUser(opts.as ?? alice);
  return (await one<{ ok: boolean }>("select public.registry_domain_allows($1, $2, $3, $4) as ok", [
    host, opts.purpose ?? "school_email", orgId, opts.population ?? null,
  ])).ok;
};
const addressAllows = async (address: string, orgId: string, population: string | null = null) => {
  await h.asUser(alice);
  return (await one<{ ok: boolean }>("select public.registry_address_allows($1, 'school_email', $2, $3) as ok", [address, orgId, population])).ok;
};

const makeOverdue = async (table: string, id: string) => {
  await h.asOwner();
  await h.db.query(`update public.${table} set review_due_at = now() - interval '1 day' where id = $1`, [id]);
};

// ---------------------------------------------------------------------------
describe("what the migrations seed", () => {
  it("confirms nothing: no organization, host or source is confirmed", async () => {
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.verification_organizations where status = 'confirmed'")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.organization_domains where status = 'confirmed'")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.registry_sources where status = 'confirmed'")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.organization_sites")).toEqual({ n: 0 });
  });

  it("adds the three public CEGEPs the specification names, unconfirmed and not offered as schools", async () => {
    await h.asOwner();
    const rows = await h.rows<{ name: string; status: string; academic_institution_id: string | null; official_url: string | null }>(
      "select name, status, academic_institution_id, official_url from public.verification_organizations where kind = 'cegep' and academic_institution_id is null order by name",
    );
    expect(rows.map((r) => r.name)).toEqual(["André-Laurendeau", "Gérald-Godin", "Marie-Victorin"]);
    for (const r of rows) {
      expect(r.status).toBe("unconfirmed");
      expect(r.official_url).toBeNull();
    }
    expect(await h.rows("select 1 from public.academic_institutions where slug like '%laurendeau%' or slug like '%godin%' or slug like '%marie-victorin%'")).toEqual([]);
  });

  it("lists the hospitals and authorities the specification names, with no domain and no invented website", async () => {
    await h.asOwner();
    const names = (await h.rows<{ name: string }>(
      "select name from public.verification_organizations where kind in ('healthcare_establishment', 'professional_authority') order by name",
    )).map((r) => r.name);
    expect([...names].sort()).toEqual(
      [
        "CHU Sainte-Justine",
        "Centre hospitalier de l'Université de Montréal (CHUM)",
        "Collège des médecins du Québec",
        "CUSM",
        "Institut de cardiologie de Montréal",
        "Institut national de psychiatrie légale Philippe-Pinel",
        "Ordre des diététistes-nutritionnistes du Québec",
        "Ordre des infirmières et infirmiers du Québec",
      ].sort(),
    );
    const bare = await h.rows(
      `select 1 from public.verification_organizations o
        where o.kind in ('healthcare_establishment', 'professional_authority')
          and (o.official_url is not null or exists (select 1 from public.organization_domains d where d.organization_id = o.id))`,
    );
    expect(bare).toEqual([]);
    const authority = await one<{ url: string }>(
      "select s.url from public.verification_organizations o join public.registry_sources s on s.id = o.source_id where o.slug = 'ordre-des-infirmieres-et-infirmiers-du-quebec'",
    );
    expect(authority.url).toBe("https://www.oiiq.org/verifier-le-droit-d-exercice");
  });

  it("keeps the candidate hosts it records unconfirmed, with no population decided", async () => {
    await h.asOwner();
    const hosts = await h.rows<{ hostname: string; status: string; populations: string[] }>(
      "select hostname, status, populations from public.organization_domains order by hostname",
    );
    expect(hosts.map((r) => r.hostname)).toEqual(["affiliate.mcgill.ca", "mail.mcgill.ca", "mcgill.ca", "umontreal.ca"]);
    for (const r of hosts) {
      expect(r.status).toBe("unconfirmed");
      expect(r.populations).toEqual([]);
    }
  });

  it("mirrors every school the student flow already lists, and any school added later", async () => {
    await h.asOwner();
    const missing = await h.rows(
      "select 1 from public.academic_institutions i where not exists (select 1 from public.verification_organizations o where o.academic_institution_id = i.id and o.status = 'unconfirmed')",
    );
    expect(missing).toEqual([]);
    await h.db.exec(
      "insert into public.academic_institutions (slug, name, name_en, name_fr, kind) values ('fictional-college', 'Fictional College', 'Fictional College', 'Collège fictif', 'college')",
    );
    const mirrored = await one<{ status: string; kind: string }>("select status, kind from public.verification_organizations where slug = 'fictional-college'");
    expect(mirrored).toEqual({ status: "unconfirmed", kind: "college" });
  });

  it("cites only public, secret-free source addresses", async () => {
    await h.asOwner();
    const bad = await h.rows(
      "select 1 from public.registry_sources where url !~ '^https://' or url ~ '[[:space:]#]' or url ~* '(token|secret|signature|password)='",
    );
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("who can read and write the registry", () => {
  it("shows members only confirmed organizations, and only the public columns", async () => {
    const id = await org("Keystone School of Nursing", { confirm: false });
    await h.asUser(alice);
    expect(await h.rows("select id from public.verification_organizations where id = $1", [id])).toEqual([]);
    expect((await h.rows("select id from public.verification_organizations")).length).toBe(0);

    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src]);
    await h.asUser(alice);
    expect((await h.rows("select id from public.verification_organizations")).map((r) => (r as { id: string }).id)).toEqual([id]);
    expect(await h.failure("select steward_note from public.verification_organizations")).toMatch(DENIED);
    expect(await h.failure("select review_due_at from public.verification_organizations")).toMatch(DENIED);
    expect(await h.failure("select suggested_url from public.verification_organizations")).toMatch(DENIED);
    expect(await h.failure("select * from public.verification_organizations")).toMatch(DENIED);
  });

  it("hides a confirmed organization from someone who is not a member, and sources and hosts from everyone", async () => {
    const id = await org();
    await domain(id);
    await h.asUser(dave); // has not finished onboarding
    expect(await h.rows("select id from public.verification_organizations")).toEqual([]);
    await h.asUser(alice);
    expect(await h.failure("select * from public.registry_sources")).toMatch(DENIED);
    expect(await h.failure("select * from public.organization_domains")).toMatch(DENIED);
    await h.asUser(null);
    expect(await h.failure("select id from public.verification_organizations")).toMatch(DENIED);
  });

  it("gives no one a write grant on any registry table, an administrator included", async () => {
    await h.asOwner();
    for (const table of ["registry_sources", "verification_organizations", "organization_sites", "organization_domains", "organization_requests"]) {
      for (const privilege of ["insert", "update", "delete", "truncate"]) {
        for (const role of ["anon", "authenticated"]) {
          const { ok } = await one<{ ok: boolean }>("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, privilege]);
          expect(ok, `${role} ${privilege} ${table}`).toBe(false);
        }
      }
    }
    const id = await org();
    await asAdmin();
    expect(await h.failure("update public.verification_organizations set status = 'confirmed' where id = $1", [id])).toMatch(DENIED);
    expect(await h.failure("insert into public.organization_domains (organization_id, hostname, purpose) values ($1, 'x.example', 'school_email')", [id])).toMatch(DENIED);
    expect(await h.failure("delete from public.registry_sources where status = 'unconfirmed'")).toMatch(DENIED);
    await h.asUser(alice);
    expect(await h.failure("update public.verification_organizations set name = 'x' where id = $1", [id])).toMatch(DENIED);
  });

  it("refuses every reviewer function to a member, and to a visitor who is not signed in", async () => {
    const id = await org();
    await h.asUser(alice);
    const calls: [string, unknown[]][] = [
      ["select public.registry_add_source('Publisher', 'https://a.example/x', 'A fact worth stating.')", []],
      ["select public.registry_add_organization('college', 'Another School')", []],
      ["select public.registry_edit_organization($1, 'n', null, null, '{}', null, null, null, null)", [id]],
      ["select public.registry_add_site($1, 'campus', 'North campus')", [id]],
      ["select public.registry_add_domain($1, 'x.example', 'school_email', '{student}')", [id]],
      ["select public.registry_set_domain_shared($1, true)", [id]],
      ["select public.registry_review('organization', $1, 'deactivate')", [id]],
      ["select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $1)", [id]],
      ["select * from public.registry_admin_sources()", []],
      ["select * from public.registry_admin_organizations()", []],
      ["select * from public.registry_admin_domains($1)", [id]],
      ["select * from public.registry_admin_sites($1)", [id]],
      ["select * from public.registry_stewardship_due()", []],
      ["select * from public.registry_admin_requests()", []],
      ["select public.resolve_organization_request($1, 'decline', null, 'other')", [id]],
    ];
    for (const [sql, params] of calls) expect(await h.failure(sql, params), sql).toMatch(NOT_ALLOWED);
    await h.asUser(null);
    for (const [sql, params] of calls) expect(await h.failure(sql, params), sql).toMatch(DENIED);
  });

  it("asks for the authenticator app on every reviewer function once that rule is switched on", async () => {
    await h.asOwner();
    await h.db.exec("update private.reviewer_security set mfa_required = true where id");
    await asAdmin();
    expect(await h.failure("select * from public.registry_stewardship_due()")).toMatch(/authenticator app/);
    expect(await h.failure("select public.registry_add_source('Publisher', 'https://a.example/x', 'A fact worth stating.')")).toMatch(/authenticator app/);
    expect(await h.failure("select * from public.registry_admin_requests()")).toMatch(/authenticator app/);
  });

  it("keeps the audit trail: one row per reviewer change, ids and decisions only", async () => {
    const id = await org("Keystone School of Nursing");
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'deactivate')", [id]);
    await h.asOwner();
    const rows = await h.rows<{ action: string; actor_id: string; metadata: Record<string, unknown> }>(
      "select action, actor_id, metadata from public.verification_audit_log where target_id = $1 order by created_at",
      [id],
    );
    expect(rows.map((r) => r.action)).toEqual(["registry.add", "registry.confirm", "registry.deactivate"]);
    for (const r of rows) {
      expect(r.actor_id).toBe(admin);
      expect(JSON.stringify(r.metadata)).not.toMatch(/Keystone|nursing/i);
    }
  });
});

// ---------------------------------------------------------------------------
describe("confirming, renewing and retiring an entry", () => {
  it("records who checked a source and when the next check is due (180 days by default)", async () => {
    const id = await source();
    await h.asOwner();
    const s = await one<{ status: string; checked_by: string; due_days: number }>(
      "select status, checked_by, round(extract(epoch from review_due_at - now()) / 86400)::int as due_days from public.registry_sources where id = $1",
      [id],
    );
    expect(s.status).toBe("confirmed");
    expect(s.checked_by).toBe(admin);
    expect(s.due_days).toBe(180);
  });

  it("bounds the review interval", async () => {
    const id = await source({ confirm: false });
    await asAdmin();
    for (const days of [0, 29, 366, 9999]) {
      expect(await h.failure("select public.registry_review('source', $1, 'confirm', null, $2)", [id, days])).toMatch(/between 30 and 365/);
    }
    expect(await h.failure("select public.registry_review('source', $1, 'confirm', null, null)", [id])).toMatch(/between 30 and 365/);
  });

  it("will not confirm an organization without both official names, or without a confirmed, current source", async () => {
    const noFrench = await org("Single Name School", { confirm: false, both: false });
    const src = await source();
    await asAdmin();
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', $2, 180)", [noFrench, src])).toMatch(/English and the French/);

    const id = await org("Two Names School", { confirm: false });
    const unconfirmed = await source({ confirm: false });
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, unconfirmed])).toMatch(/confirmed source/);
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', null, 180)", [id])).toMatch(/confirmed source/);
    const stale = await source();
    await makeOverdue("registry_sources", stale);
    await asAdmin();
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, stale])).toMatch(/not overdue/);
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, "00000000-0000-0000-0000-0000000000ff"])).toMatch(/confirmed source/);
  });

  it("will not confirm a host without populations, for an unconfirmed organization, or twice for different organizations", async () => {
    const unconfirmedOrg = await org("Unconfirmed School", { confirm: false });
    const d1 = await domain(unconfirmedOrg, "unconfirmed.example", { confirm: false });
    const src = await source();
    await asAdmin();
    expect(await h.failure("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d1, src])).toMatch(/Confirm the organization first/);

    const a = await org("School A");
    const noPopulation = await domain(a, "nopop.example", { confirm: false, populations: [] });
    await asAdmin();
    expect(await h.failure("select public.registry_review('domain', $1, 'confirm', $2, 180)", [noPopulation, src])).toMatch(/populations/);

    await domain(a, "dup.example");
    const b = await org("School B");
    const clash = await domain(b, "dup.example", { confirm: false });
    await asAdmin();
    expect(await h.failure("select public.registry_review('domain', $1, 'confirm', $2, 180)", [clash, src])).toMatch(/already confirmed for another organization/);
  });

  it("only moves an entry along the allowed steps", async () => {
    const id = await org();
    await h.asOwner();
    const src = (await one<{ source_id: string }>("select source_id from public.verification_organizations where id = $1", [id])).source_id;
    await asAdmin();
    expect(await h.failure("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src])).toMatch(/Nothing to do/);
    await h.db.query("select public.registry_review('organization', $1, 'deactivate')", [id]);
    expect(await h.failure("select public.registry_review('organization', $1, 'renew', $2, 180)", [id, src])).toMatch(/Nothing to do/);
    expect(await h.failure("select public.registry_review('organization', $1, 'deactivate')", [id])).toMatch(/Nothing to do/);
    expect(await h.failure("select public.registry_review('planet', $1, 'confirm')", [id])).toMatch(/Choose what to review/);
    expect(await h.failure("select public.registry_review('organization', $1, 'approve')", [id])).toMatch(/Choose what to review/);
  });

  it("sends a confirmed organization back to unconfirmed when its facts are edited", async () => {
    const id = await org("Keystone School of Nursing");
    const d = await domain(id);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);
    await asAdmin();
    await h.db.query(
      "select public.registry_edit_organization($1, 'Keystone School', 'Keystone School', 'École Keystone', '{Old name}', null, null, null, null)",
      [id],
    );
    expect((await one<{ status: string }>("select status from public.registry_admin_organizations(null, 'keystone school') limit 1")).status).toBe("unconfirmed");
    expect(await allows(REGISTERED_HOST, id)).toBe(false);
    // Confirming again (with a current source) restores it.
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src]);
    await h.db.query("select public.registry_review('domain', $1, 'renew', $2, 180)", [d, src]);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);
  });

  it("refuses a parent chain that loops, an organization its own parent, and a duplicate entry", async () => {
    const a = await org("Parent Network", { kind: "healthcare_network", confirm: false });
    await asAdmin();
    const b = (await one<{ id: string }>("select public.registry_add_organization('healthcare_establishment', 'Child Hospital', null, null, '{}', $1) as id", [a])).id;
    expect(await h.failure("select public.registry_edit_organization($1, 'Parent Network', null, null, '{}', $2, null, null, null)", [a, b])).toMatch(/ancestor|Check the organization/);
    expect(await h.failure("select public.registry_edit_organization($1, 'Parent Network', null, null, '{}', $1, null, null, null)", [a])).toMatch(/ancestor|Check the organization/);
    expect(await h.failure("select public.registry_add_organization('healthcare_network', 'PARENT  network')")).toMatch(/already exists/);
    expect(await h.failure("select public.registry_add_organization('starship', 'Some Name')")).toMatch(/known kind/);
  });

  it("keeps a site from confirming without a confirmed organization and records no employer from the site alone", async () => {
    const unconfirmed = await org("Site Parent", { confirm: false });
    await asAdmin();
    const site = (await one<{ id: string }>("select public.registry_add_site($1, 'campus', 'North campus', 'Montréal', null) as id", [unconfirmed])).id;
    const src = await source();
    await asAdmin();
    expect(await h.failure("select public.registry_review('site', $1, 'confirm', $2, 180)", [site, src])).toMatch(/Confirm the organization first/);
    const parent = await org("Confirmed Site Parent");
    const s2 = (await one<{ id: string }>("select public.registry_add_site($1, 'facility', 'Main facility', 'Laval', 'Laval') as id", [parent])).id;
    await h.db.query("select public.registry_review('site', $1, 'confirm', $2, 180)", [s2, src]);
    await h.asUser(alice);
    expect((await h.rows("select name from public.organization_sites")).length).toBe(1);
    // Sites carry no host, and a host is never matched to a site.
    expect(await h.failure("select hostname from public.organization_sites")).toMatch(/column|denied/i);
  });
});

// ---------------------------------------------------------------------------
describe("domain matching and look-alike hosts", () => {
  it("matches the confirmed host exactly, in any letter case", async () => {
    const id = await org();
    await domain(id);
    for (const host of SAME_HOST) expect(await allows(host, id), host).toBe(true);
    for (const address of SAME_HOST_ADDRESSES) expect(await addressAllows(address, id), address).toBe(true);
  });

  it("never matches a look-alike host", async () => {
    const id = await org();
    await domain(id);
    for (const { input, why } of LOOK_ALIKES) {
      if (hasNul(input)) continue;
      expect(await allows(input, id), `${why}: ${JSON.stringify(input)}`).toBe(false);
    }
  });

  it("never matches a look-alike address", async () => {
    const id = await org();
    await domain(id);
    for (const { input, why } of LOOK_ALIKE_ADDRESSES) {
      if (hasNul(input)) continue;
      expect(await addressAllows(input, id), `${why}: ${JSON.stringify(input)}`).toBe(false);
    }
  });

  it("normalizes exactly as the application does, for every case in the shared table", async () => {
    await h.asOwner();
    const hosts = [...SAME_HOST, ...LOOK_ALIKES.map((c) => c.input)].filter((s) => !hasNul(s));
    for (const input of hosts) {
      const { host } = await one<{ host: string | null }>("select private.normalize_hostname($1) as host", [input]);
      expect(host, JSON.stringify(input)).toBe(normalizeHostname(input));
    }
    const addresses = [...SAME_HOST_ADDRESSES, ...LOOK_ALIKE_ADDRESSES.map((c) => c.input)].filter((s) => !hasNul(s));
    for (const input of addresses) {
      const { host } = await one<{ host: string | null }>("select private.email_host($1) as host", [input]);
      expect(host, JSON.stringify(input)).toBe(emailHost(input));
    }
  });

  it("does not let a look-alike be added as if it were the real host", async () => {
    const id = await org();
    await asAdmin();
    for (const input of ["keystone.example.", "KEYSTONE.EXAMPLE:443", "*.keystone.example", "kеystone.example", "Keystone.example", "keystone。example", "192.0.2.1", "localhost", "https://keystone.example"]) {
      expect(await h.failure("select public.registry_add_domain($1, $2, 'school_email', '{student}')", [id, input]), input).toMatch(/plain lower-case form/);
    }
    // Upper case is the same host, so it is stored once, in lower case, and a repeat is refused.
    await h.db.query("select public.registry_add_domain($1, 'KEYSTONE.EXAMPLE', 'school_email', '{student}')", [id]);
    expect((await one<{ hostname: string }>("select hostname from public.registry_admin_domains($1)", [id])).hostname).toBe(REGISTERED_HOST);
    expect(await h.failure("select public.registry_add_domain($1, 'keystone.example', 'school_email', '{student}')", [id])).toMatch(/already listed/);
  });

  it("does not take a subdomain to be its parent, or the parent to be a subdomain", async () => {
    const id = await org();
    await domain(id, "keystone.example");
    expect(await allows("mail.keystone.example", id)).toBe(false);
    await domain(id, "mail.keystone.example", { populations: ["staff"] });
    expect(await allows("mail.keystone.example", id, { population: "staff" })).toBe(true);
    expect(await allows("mail.keystone.example", id, { population: "student" })).toBe(false);
    expect(await allows("keystone.example", id, { population: "staff" })).toBe(false);
    expect(await allows("deep.mail.keystone.example", id)).toBe(false);
  });

  it("keeps populations apart, the way one university documents several mailbox hosts", async () => {
    const id = await org("Fictional University", { kind: "university" });
    await domain(id, "mail.fictional.example", { populations: ["student"] });
    await domain(id, "fictional.example", { populations: ["staff", "faculty"] });
    await domain(id, "affiliate.fictional.example", { populations: ["affiliate"] });
    expect(await allows("mail.fictional.example", id, { population: "student" })).toBe(true);
    expect(await allows("mail.fictional.example", id, { population: "staff" })).toBe(false);
    expect(await allows("fictional.example", id, { population: "student" })).toBe(false);
    expect(await allows("fictional.example", id, { population: "faculty" })).toBe(true);
    expect(await allows("affiliate.fictional.example", id, { population: "student" })).toBe(false);
    expect(await allows("affiliate.fictional.example", id, { population: "affiliate" })).toBe(true);
  });

  it("does not let a host confirmed for one organization match another", async () => {
    const a = await org("School A");
    const b = await org("School B");
    await domain(a, "a-school.example");
    expect(await allows("a-school.example", a)).toBe(true);
    expect(await allows("a-school.example", b)).toBe(false);
    expect(await allows("a-school.example", "00000000-0000-0000-0000-0000000000ff")).toBe(false);
    // B's own confirmed host does not match A either.
    await domain(b, "b-school.example");
    expect(await allows("b-school.example", a)).toBe(false);
  });

  it("does not let a school host stand in for a work host, or the reverse", async () => {
    const id = await org("Dual Purpose Org", { kind: "healthcare_establishment" });
    await domain(id, "staff.dual.example", { purpose: "work_email", populations: ["employee"] });
    expect(await allows("staff.dual.example", id, { purpose: "work_email" })).toBe(true);
    expect(await allows("staff.dual.example", id, { purpose: "school_email" })).toBe(false);
    expect(await allows("staff.dual.example", id, { purpose: "bogus" })).toBe(false);
  });

  it("answers false for a signed-in account that has not finished joining", async () => {
    const id = await org();
    await domain(id);
    expect(await allows(REGISTERED_HOST, id, { as: dave })).toBe(false);
  });

  it("never matches a host that is only unconfirmed or retired", async () => {
    const id = await org();
    const d = await domain(id, "pending.example", { confirm: false });
    expect(await allows("pending.example", id)).toBe(false);
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d, src]);
    expect(await allows("pending.example", id)).toBe(true);
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'deactivate')", [d]);
    expect(await allows("pending.example", id)).toBe(false);
    expect(await one("select count(*)::int as n from public.registry_domain_lookup('pending.example', 'school_email')")).toEqual({ n: 0 });
  });

  it("allows one confirmed owner per host unless the host is deliberately shared, and says so in a lookup", async () => {
    const network = await org("Fictional Health Network", { kind: "healthcare_network" });
    const hospital = await org("Fictional Hospital", { kind: "healthcare_establishment" });
    const d1 = await domain(network, "network.example", { purpose: "work_email", populations: ["employee"] });
    const d2 = await domain(hospital, "network.example", { purpose: "work_email", populations: ["employee"], confirm: false });
    const src = await source();
    await asAdmin();
    expect(await h.failure("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d2, src])).toMatch(/Mark both as shared/);
    expect(await one("select count(*)::int as n from public.registry_domain_lookup('network.example', 'work_email')")).toEqual({ n: 1 });

    await h.db.query("select public.registry_set_domain_shared($1, true)", [d1]);
    await h.db.query("select public.registry_set_domain_shared($1, true)", [d2]);
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [d2, src]);
    await h.asUser(alice);
    const lookup = await h.rows<{ organization_id: string; is_shared: boolean }>("select organization_id, is_shared from public.registry_domain_lookup('network.example', 'work_email')");
    expect(lookup.length).toBe(2);
    expect(lookup.every((r) => r.is_shared)).toBe(true);
    // The unique index is the last line of defence even if a function were bypassed.
    await h.asOwner();
    const solo = await h.failure("update public.organization_domains set is_shared = false where id = $1", [d1]);
    expect(solo).toMatch(/already confirmed for another organization/);
  });
});

// ---------------------------------------------------------------------------
describe("a stale source fails closed", () => {
  it("stops a host matching when the host, its organization or its source passes its review date", async () => {
    const id = await org();
    const d = await domain(id);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);

    await makeOverdue("organization_domains", d);
    expect(await allows(REGISTERED_HOST, id)).toBe(false);

    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'renew', $2, 180)", [d, src]);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);

    await makeOverdue("verification_organizations", id);
    expect(await allows(REGISTERED_HOST, id)).toBe(false);
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'renew', $2, 180)", [id, src]);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);

    await makeOverdue("registry_sources", src);
    expect(await allows(REGISTERED_HOST, id)).toBe(false);
    await asAdmin();
    await h.db.query("select public.registry_review('source', $1, 'renew', null, 180)", [src]);
    expect(await allows(REGISTERED_HOST, id)).toBe(true);
    await asAdmin();
    await h.db.query("select public.registry_review('source', $1, 'deactivate')", [src]);
    expect(await allows(REGISTERED_HOST, id)).toBe(false);
  });

  it("lists everything past its review date, saying what that stops", async () => {
    const id = await org();
    const d = await domain(id);
    await makeOverdue("organization_domains", d);
    await makeOverdue("verification_organizations", id);
    await asAdmin();
    const due = await h.rows<{ entity: string; id: string; reason: string; blocks_use: boolean }>("select entity, id, reason, blocks_use from public.registry_stewardship_due() where reason = 'overdue'");
    expect(due.map((r) => `${r.entity}`).sort()).toEqual(["domain", "organization"]);
    expect(due.every((r) => r.blocks_use)).toBe(true);
    expect(due.find((r) => r.entity === "domain")?.id).toBe(d);
  });

  it("lists unreviewed entries only when asked, and methods that cite a page but have no registry source", async () => {
    await asAdmin();
    const plain = await h.rows<{ reason: string }>("select reason from public.registry_stewardship_due()");
    expect(plain.some((r) => r.reason === 'unreviewed')).toBe(false);
    const unlinked = await h.rows<{ label: string; reason: string; blocks_use: boolean }>("select label, reason, blocks_use from public.registry_stewardship_due() where reason = 'no_source'");
    expect(unlinked.length).toBeGreaterThan(0);
    expect(unlinked.every((r) => !r.blocks_use)).toBe(true);
    const all = await h.rows<{ reason: string }>("select reason from public.registry_stewardship_due(true) where reason = 'unreviewed'");
    expect(all.length).toBeGreaterThan(20);
  });

  describe("for a verification method", () => {
    const CONSENT = "student-verification-2026-11-draft";
    const inst = async (slug: string) => (await one<{ id: string }>("select id from public.academic_institutions where slug = $1", [slug])).id;
    const start = async (who: string, slug: string, method: string) => {
      const id = await inst(slug);
      await h.asUser(who);
      return h.failure("select public.start_student_verification($1, null, 'CURRENT_STUDENT', $2)", [id, method]);
    };

    it("closes the method for new requests once its source is overdue, and leaves everything else open", async () => {
      const laval = await inst("laval");
      const src = await source();
      await asAdmin();
      await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);

      // Fresh source: the method works.
      expect(await start(alice, "laval", "REGISTRAR_CONFIRMATION")).toBeNull();

      await makeOverdue("registry_sources", src);
      expect(await start(bob, "laval", "REGISTRAR_CONFIRMATION")).toMatch(/not available for this institution right now/);
      // The reviewed-attestation route names no institutional procedure and stays open.
      expect(await start(bob, "laval", "OFFICIAL_ATTESTATION_REVIEW")).toBeNull();
      // A method with no linked source behaves as before.
      expect(await start(carol, "uqam", "REGISTRAR_CONFIRMATION")).toBeNull();

      // Alice's request, opened while the source was current, is untouched and can still move.
      await h.asUser(alice);
      const mine = await one<{ id: string; status: string }>("select id, status from public.student_verification_requests where user_id = $1", [alice]);
      expect(mine.status).toBe("DRAFT");
      await h.db.query("select public.skip_email_step($1)", [mine.id]);
      await h.db.query("select public.submit_student_verification($1, $2)", [mine.id, CONSENT]);

      // Renewing the source opens the method again.
      await asAdmin();
      await h.db.query("select public.registry_review('source', $1, 'renew', null, 180)", [src]);
      expect(await start(carol, "laval", "REGISTRAR_CONFIRMATION")).toBeNull();
    });

    it("closes it when the source is retired, and lists it as held shut", async () => {
      const laval = await inst("laval");
      const src = await source();
      await asAdmin();
      await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);
      await h.db.query("select public.registry_review('source', $1, 'deactivate')", [src]);
      expect(await start(alice, "laval", "REGISTRAR_CONFIRMATION")).toMatch(/right now/);
      await asAdmin();
      const held = await h.rows<{ label: string; blocks_use: boolean }>("select label, blocks_use from public.registry_stewardship_due() where reason = 'source_overdue'");
      expect(held.some((r) => /REGISTRAR_CONFIRMATION/.test(r.label) && r.blocks_use)).toBe(true);
    });

    it("links only a confirmed, current source, only to a method that exists, and cannot be unlinked or re-pointed by hand", async () => {
      const laval = await inst("laval");
      const unconfirmed = await source({ confirm: false });
      await asAdmin();
      expect(await h.failure("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, unconfirmed])).toMatch(/confirmed source/);
      const src = await source();
      await asAdmin();
      expect(await h.failure("select public.registry_link_method_source($1, 'NOT_A_METHOD', $2)", [laval, src])).toMatch(/no such method/);
      await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, src]);
      // An administrator with table access still cannot drop the link to escape the review date.
      expect(await h.failure("update public.institution_verification_methods set source_id = null where institution_id = $1 and method = 'REGISTRAR_CONFIRMATION'", [laval])).toMatch(/Use the registry/);
      const other = await source();
      await asAdmin();
      await h.db.query("select public.registry_link_method_source($1, 'REGISTRAR_CONFIRMATION', $2)", [laval, other]);
    });
  });
});

// ---------------------------------------------------------------------------
describe("the missing-organization route", () => {
  const submit = async (who: string, name: string, kind = "employer", website: string | null = null) => {
    await h.asUser(who);
    return one<{ id: string }>("select public.submit_organization_request($1, $2, $3) as id", [name, kind, website]);
  };
  const fail = async (who: string, name: string, kind = "employer", website: string | null = null) => {
    await h.asUser(who);
    return h.failure("select public.submit_organization_request($1, $2, $3)", [name, kind, website]);
  };

  it("takes a name, a kind and an optional public website, and nothing else", async () => {
    const { id } = await submit(alice, "Fictional Community Clinic", "clinic_or_pharmacy", "https://clinic.example/about");
    await h.asUser(alice);
    const mine = await one<Record<string, unknown>>("select name, kind, website, status from public.organization_requests where id = $1", [id]);
    expect(mine).toEqual({ name: "Fictional Community Clinic", kind: "clinic_or_pharmacy", website: "https://clinic.example/about", status: "submitted" });
    await h.asOwner();
    const columns = (await h.rows<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'organization_requests' order by 1",
    )).map((c) => c.column_name);
    // No document, no address, no free-text note: nothing a member could attach personal details to.
    expect(columns).toEqual([
      "created_at", "decline_reason", "id", "kind", "name", "name_key", "requester_id", "resolved_at",
      "resolved_by", "resolved_organization_id", "status", "website",
    ]);
  });

  it("records the suggestion in the audit log without its text", async () => {
    const { id } = await submit(alice, "Fictional Community Clinic", "employer");
    await h.asOwner();
    const row = await one<{ action: string; actor_id: string; metadata: unknown }>("select action, actor_id, metadata from public.verification_audit_log where target_id = $1", [id]);
    expect(row.action).toBe("registry.request_submitted");
    expect(row.actor_id).toBe(alice);
    expect(JSON.stringify(row.metadata)).not.toMatch(/Clinic/);
  });

  it("refuses names that carry an address, a link or markup, bad kinds, and unsafe websites", async () => {
    for (const name of ["x", "ab", "Contact me at jane@example.com", "See https://evil.example", "<script>alert(1)</script>", "Name with\u0007bell", "a".repeat(201)]) {
      expect(await fail(alice, name), name).toMatch(/Check the form/);
    }
    expect(await fail(alice, "Fictional Clinic", "spaceport")).toMatch(/Check the form/);
    for (const site of ["http://plain.example", "https://user:pass@clinic.example", "https://clinic.example/#frag", "https://clinic.example/?token=abc", "ftp://clinic.example", "https://clinic.example/a b"]) {
      expect(await fail(alice, "Fictional Clinic", "employer", site), site).toMatch(/Check the form/);
    }
  });

  it("refuses an exact repeat while the first is open, however it is spelled", async () => {
    await submit(alice, "Clinique Médicale l'Étoile");
    expect(await fail(alice, "clinique medicale l etoile")).toMatch(/already suggested/);
    expect(await fail(alice, "  CLINIQUE   MÉDICALE   L’ÉTOILE ")).toMatch(/already suggested/);
    // A different kind is a different suggestion.
    expect(await fail(alice, "Clinique Médicale l'Étoile", "clinic_or_pharmacy")).toBeNull();
  });

  it("limits a member to three suggestions a day", async () => {
    await submit(alice, "First Clinic");
    await submit(alice, "Second Clinic");
    await submit(alice, "Third Clinic");
    expect(await fail(alice, "Fourth Clinic")).toMatch(/several suggestions today/);
    // Another member is not affected.
    expect(await fail(bob, "Fourth Clinic")).toBeNull();
  });

  it("limits how many a member may have waiting, and how many the queue holds", async () => {
    await h.asOwner();
    await h.db.exec(`insert into public.organization_requests (requester_id, name, name_key, kind, created_at)
      select '${alice}', 'Old suggestion ' || g, 'old suggestion ' || g, 'employer', now() - interval '3 days' from generate_series(1, 5) g`);
    expect(await fail(alice, "Sixth Clinic")).toMatch(/several suggestions waiting/);

    await h.asOwner();
    await h.db.exec(`delete from public.organization_requests`);
    await h.db.exec(`insert into public.organization_requests (requester_id, name, name_key, kind, created_at)
      select (array['${alice}','${carol}','${admin}']::uuid[])[(g % 3) + 1], 'Flood ' || g, 'flood ' || g, 'employer', now() - interval '3 days'
      from generate_series(1, 500) g`);
    expect(await fail(bob, "One more clinic")).toMatch(/cannot take new suggestions/);
  });

  it("is open only to members who finished joining", async () => {
    expect(await fail(dave, "Fictional Clinic")).toMatch(NOT_ALLOWED);
    await h.asUser(null);
    expect(await h.failure("select public.submit_organization_request('Fictional Clinic', 'employer', null)")).toMatch(DENIED);
  });

  it("shows a member their own suggestions and status, and nobody else's, with no reviewer detail", async () => {
    const mine = await submit(alice, "Alice's Clinic");
    const theirs = await submit(bob, "Bob's Clinic");
    await h.asUser(alice);
    const rows = await h.rows<{ id: string }>("select id from public.organization_requests");
    expect(rows.map((r) => r.id)).toEqual([mine.id]);
    expect(rows.some((r) => r.id === theirs.id)).toBe(false);
    for (const column of ["resolved_by", "resolved_organization_id", "name_key"]) {
      expect(await h.failure(`select ${column} from public.organization_requests`)).toMatch(DENIED);
    }
    expect(await h.failure("insert into public.organization_requests (requester_id, name, name_key, kind) values ($1, 'Forged Clinic', 'forged clinic', 'employer')", [alice])).toMatch(DENIED);
    expect(await h.failure("update public.organization_requests set status = 'created' where id = $1", [mine.id])).toMatch(DENIED);
    expect(await h.failure("delete from public.organization_requests where id = $1", [mine.id])).toMatch(DENIED);
  });

  it("lets only the owner withdraw, and only while it waits", async () => {
    const { id } = await submit(alice, "Withdrawn Clinic");
    await h.asUser(bob);
    expect(await h.failure("select public.withdraw_organization_request($1)", [id])).toMatch(/cannot be withdrawn/);
    await h.asUser(alice);
    await h.db.query("select public.withdraw_organization_request($1)", [id]);
    expect((await one<{ status: string }>("select status from public.organization_requests where id = $1", [id])).status).toBe("withdrawn");
    expect(await h.failure("select public.withdraw_organization_request($1)", [id])).toMatch(/cannot be withdrawn/);
    await asAdmin();
    expect(await h.failure("select public.resolve_organization_request($1, 'decline', null, 'other')", [id])).toMatch(/not waiting for review/);
  });

  it("is a queue only a reviewer can read, with a count of identical suggestions", async () => {
    await submit(alice, "Popular Clinic");
    await submit(bob, "Popular Clinic");
    await submit(carol, "Rare Clinic");
    await h.asUser(alice);
    expect(await h.failure("select * from public.registry_admin_requests()")).toMatch(NOT_ALLOWED);
    await asAdmin();
    const queue = await h.rows<{ name: string; same_name_open: number }>("select name, same_name_open from public.registry_admin_requests()");
    expect(queue.length).toBe(3);
    expect(queue.find((q) => q.name === "Popular Clinic")?.same_name_open).toBe(2);
    expect(queue.find((q) => q.name === "Rare Clinic")?.same_name_open).toBe(1);
  });

  it("creates an unconfirmed entry, never visible to members and never trusting the suggested website", async () => {
    const { id } = await submit(alice, "New Community Group", "community_organization", "https://group.example");
    await asAdmin();
    const { target } = await one<{ target: string }>("select public.resolve_organization_request($1, 'create') as target", [id]);
    await h.asOwner();
    const created = await one<{ status: string; official_url: string | null; suggested_url: string; kind: string; source_id: string | null }>(
      "select status, official_url, suggested_url, kind, source_id from public.verification_organizations where id = $1",
      [target],
    );
    expect(created).toEqual({ status: "unconfirmed", official_url: null, suggested_url: "https://group.example", kind: "community_organization", source_id: null });
    expect(await h.rows("select 1 from public.organization_domains where organization_id = $1", [target])).toEqual([]);

    await h.asUser(alice);
    expect(await h.rows("select id from public.verification_organizations where id = $1", [target])).toEqual([]);
    const status = await one<{ status: string; decline_reason: string | null }>("select status, decline_reason from public.organization_requests where id = $1", [id]);
    expect(status).toEqual({ status: "created", decline_reason: null });
  });

  it("merges with an existing entry", async () => {
    const existing = await org("Existing Employer", { kind: "employer" });
    const { id } = await submit(alice, "Existing Employer Inc.", "employer");
    await asAdmin();
    await h.db.query("select public.resolve_organization_request($1, 'merge', $2)", [id, existing]);
    await h.asOwner();
    const r = await one<{ status: string; resolved_organization_id: string }>("select status, resolved_organization_id from public.organization_requests where id = $1", [id]);
    expect(r).toEqual({ status: "merged", resolved_organization_id: existing });
    expect(await h.rows("select 1 from public.verification_organizations where name like 'Existing Employer Inc%'")).toEqual([]);

    const second = await submit(bob, "Another Name", "employer");
    await asAdmin();
    expect(await h.failure("select public.resolve_organization_request($1, 'merge', null)", [second.id])).toMatch(/existing entry/);
    expect(await h.failure("select public.resolve_organization_request($1, 'merge', '00000000-0000-0000-0000-0000000000ff')", [second.id])).toMatch(/existing entry/);
  });

  it("declines only with a reason from the fixed list, which the member can read", async () => {
    const { id } = await submit(alice, "Unclear Organization");
    await asAdmin();
    for (const reason of [null, "", "because I said so", "rejected"]) {
      expect(await h.failure("select public.resolve_organization_request($1, 'decline', null, $2)", [id, reason]), String(reason)).toMatch(/Choose a reason/);
    }
    await h.db.query("select public.resolve_organization_request($1, 'decline', null, 'cannot_identify')", [id]);
    await h.asUser(alice);
    expect(await one("select status, decline_reason from public.organization_requests where id = $1", [id])).toEqual({ status: "declined", decline_reason: "cannot_identify" });
  });

  it("refuses to resolve twice, to resolve one's own suggestion, or to create a name that already exists", async () => {
    const { id } = await submit(alice, "Once Only Clinic");
    await asAdmin();
    await h.db.query("select public.resolve_organization_request($1, 'create')", [id]);
    expect(await h.failure("select public.resolve_organization_request($1, 'create')", [id])).toMatch(/not waiting for review/);

    const mine = await submit(admin, "Admin's Own Suggestion");
    await asAdmin();
    expect(await h.failure("select public.resolve_organization_request($1, 'create')", [mine.id])).toMatch(/your own suggestion/);

    const dup = await submit(bob, "once only clinic");
    await asAdmin();
    expect(await h.failure("select public.resolve_organization_request($1, 'create')", [dup.id])).toMatch(/already exists/);
    expect(await h.failure("select public.resolve_organization_request($1, 'explode')", [dup.id])).toMatch(/Choose create, merge or decline/);
  });

  it("settles every identical open suggestion at once when asked", async () => {
    const first = await submit(alice, "Spammed Clinic");
    const second = await submit(bob, "SPAMMED clinic");
    const other = await submit(carol, "Different Clinic");
    await asAdmin();
    await h.db.query("select public.resolve_organization_request($1, 'decline', null, 'duplicate_request', true)", [first.id]);
    await h.asOwner();
    const rows = await h.rows<{ id: string; status: string }>("select id, status from public.organization_requests order by name");
    expect(rows.find((r) => r.id === second.id)?.status).toBe("declined");
    expect(rows.find((r) => r.id === first.id)?.status).toBe("declined");
    expect(rows.find((r) => r.id === other.id)?.status).toBe("submitted");
  });

  it("issues no credential, host or confirmed entry from a suggestion", async () => {
    const { id } = await submit(alice, "Fictional Community Clinic", "employer", "https://clinic.example");
    await asAdmin();
    await h.db.query("select public.resolve_organization_request($1, 'create')", [id]);
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.student_verified_credentials")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.verification_organizations where status = 'confirmed'")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.organization_domains where hostname = 'clinic.example'")).toEqual({ n: 0 });
  });

  it("audits every resolution with ids and decisions only", async () => {
    const { id } = await submit(alice, "Audited Clinic");
    await asAdmin();
    await h.db.query("select public.resolve_organization_request($1, 'decline', null, 'out_of_scope')", [id]);
    await h.asOwner();
    const rows = await h.rows<{ action: string; actor_id: string; metadata: Record<string, unknown> }>(
      "select action, actor_id, metadata from public.verification_audit_log where target_id = $1 order by created_at",
      [id],
    );
    expect(rows.map((r) => r.action)).toEqual(["registry.request_submitted", "registry.request_declined"]);
    expect(rows[1].actor_id).toBe(admin);
    expect(rows[1].metadata).toMatchObject({ reason: "out_of_scope" });
    expect(JSON.stringify(rows)).not.toMatch(/Audited Clinic/);
  });
});
