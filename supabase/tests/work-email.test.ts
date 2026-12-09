// @vitest-environment node
//
// Work-email confirmation, run against the real migrations in PGlite. Every organization, host and person is
// fictional (.example is a reserved name that never resolves). The server-only writer key is a test value.
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";
import { LOOK_ALIKE_ADDRESSES, REGISTERED_HOST } from "../../src/features/registry/spoof-cases";
import { CONSUMER_MAIL_HOSTS, ROLE_MAILBOXES, workEmailProblem } from "../../src/features/work-email/rules";

let h: Harness;
let baseline: string;
const { alice, bob, carol, dave, admin } = ids;
const KEY = "test-writer-key-0123456789-0123456789";
const HOST = "acme-health.example";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const addressHash = (address: string) => sha(`address:${address.toLowerCase()}`);
const codeHash = (user: string, org: string, code: string) => sha(`code:${user}:${org}:${code}`);
const DENIED = /permission denied|row-level security/i;
const NOT_ALLOWED = /Not allowed/;

beforeAll(async () => {
  h = await createHarness();
  baseline = (await h.rows<{ t: string }>("select clock_timestamp()::text as t"))[0].t;
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.exec(`
    select set_config('registry.linking', 'on', false);
    update public.institution_verification_methods set source_id = null where source_id is not null;
    select set_config('registry.linking', 'off', false);
    update private.reviewer_security set mfa_required = false where id;
    delete from public.work_email_confirmations;
    delete from public.work_email_challenges;
    delete from public.organization_requests;
    delete from public.organization_domains where created_at > '${baseline}';
    delete from public.organization_sites where created_at > '${baseline}';
    delete from public.verification_organizations where created_at > '${baseline}';
    delete from public.academic_institutions where created_at > '${baseline}';
    delete from public.registry_sources where created_at > '${baseline}';
    delete from public.verification_writer_keys;
  `);
  await h.db.query(
    "insert into public.verification_writer_keys (key_hash, label) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'test')",
    [KEY],
  );
});
afterAll(async () => {
  await h.db.close();
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await h.rows<T>(sql, params))[0];
const asAdmin = () => h.asUser(admin);

async function source(days = 180) {
  await asAdmin();
  const { id } = await one<{ id: string }>("select public.registry_add_source($1, $2, $3, 'DISCOVERED', null) as id", [
    "Fictional publisher",
    `https://registry.example/${Math.random().toString(36).slice(2)}`,
    "Lists the fictional organization's mail host.",
  ]);
  await h.db.query("select public.registry_review('source', $1, 'confirm', null, $2)", [id, days]);
  return id;
}

async function org(name = "Acme Health Network", opts: { kind?: string; confirm?: boolean } = {}) {
  await asAdmin();
  const { id } = await one<{ id: string }>("select public.registry_add_organization($1, $2, $3, $4) as id", [
    opts.kind ?? "employer",
    name,
    `${name} (EN)`,
    `${name} (FR)`,
  ]);
  if (opts.confirm !== false) {
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('organization', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

async function domain(
  orgId: string,
  host = HOST,
  opts: { populations?: string[]; confirm?: boolean; purpose?: string; shared?: boolean } = {},
) {
  await asAdmin();
  const { id } = await one<{ id: string }>("select public.registry_add_domain($1, $2, $3, $4::text[], null) as id", [
    orgId,
    host,
    opts.purpose ?? "work_email",
    opts.populations ?? ["employee"],
  ]);
  if (opts.shared) await h.db.query("select public.registry_set_domain_shared($1, true)", [id]);
  if (opts.confirm !== false) {
    const src = await source();
    await asAdmin();
    await h.db.query("select public.registry_review('domain', $1, 'confirm', $2, 180)", [id, src]);
  }
  return id;
}

/** An organization with a confirmed work-email host: the usual starting point. */
async function ready(host = HOST) {
  const orgId = await org();
  await domain(orgId, host);
  return orgId;
}

const addr = (local: string, host = HOST) => `${local}@${host}`;

async function start(
  user: string,
  orgId: string,
  address: string,
  opts: { code?: string; key?: string; as?: "anon" | "member" } = {},
) {
  if (opts.as === "member") await h.asUser(user);
  else await h.asUser(null);
  const code = opts.code ?? "12345678";
  return h.failure("select public.work_email_start($1, $2, $3, $4, $5, $6)", [
    opts.key ?? KEY,
    user,
    orgId,
    address,
    addressHash(address),
    codeHash(user, orgId, code),
  ]);
}

async function startOk(user: string, orgId: string, address: string, code = "12345678") {
  await h.asUser(null);
  return (
    await one<{ id: string }>("select public.work_email_start($1, $2, $3, $4, $5, $6) as id", [
      KEY,
      user,
      orgId,
      address,
      addressHash(address),
      codeHash(user, orgId, code),
    ])
  ).id;
}

async function confirm(user: string, orgId: string, code = "12345678", key = KEY) {
  await h.asUser(null);
  return (await one<{ r: string }>("select public.work_email_confirm($1, $2, $3, $4) as r", [key, user, orgId, codeHash(user, orgId, code)])).r;
}

/** Start and confirm in one go. */
async function confirmed(user: string, orgId: string, address: string) {
  await startOk(user, orgId, address);
  expect(await confirm(user, orgId)).toBe("ok");
}

const age = async (sql: string, params: unknown[] = []) => {
  await h.asOwner();
  await h.db.query(sql, params);
};
const clearCooldown = () => age("update public.work_email_challenges set created_at = created_at - interval '2 minutes'");

const mine = async (user: string) => {
  await h.asUser(user);
  return h.rows<Record<string, unknown>>("select * from public.my_work_emails()");
};

// ---------------------------------------------------------------------------
describe("which addresses can never be a work address", () => {
  const CASES: [string, string | null][] = [
    ["jane.doe@acme-health.example", null],
    ["j.doe@acme-health.example", null],
    ["jane@gmail.com", "consumer"],
    ["JANE@GMAIL.COM", "consumer"],
    ["jane@yahoo.ca", "consumer"],
    ["jane@outlook.com", "consumer"],
    ["jane@hotmail.fr", "consumer"],
    ["jane@icloud.com", "consumer"],
    ["jane@proton.me", "consumer"],
    ["jane@videotron.ca", "consumer"],
    ["hr@acme-health.example", "role"],
    ["HR@acme-health.example", "role"],
    ["info@acme-health.example", "role"],
    ["rh@acme-health.example", "role"],
    ["noreply@acme-health.example", "role"],
    ["no-reply@acme-health.example", "role"],
    ["donotreply@acme-health.example", "role"],
    ["jane+tag@acme-health.example", "plus"],
    ["+@acme-health.example", "plus"],
    ["jane.doe", "malformed"],
    ["jane@", "malformed"],
    ["@acme-health.example", "malformed"],
    ["jane@@acme-health.example", "malformed"],
    ["jane doe@acme-health.example", "malformed"],
    ["jane@acme-health.example.", "malformed"],
    ["jane@localhost", "malformed"],
    ["jane@192.168.0.1", "malformed"],
    ["", "malformed"],
  ];

  it.each(CASES)("%s -> %s", async (address, expected) => {
    await h.asOwner();
    const row = await one<{ p: string | null }>("select private.work_email_problem($1) as p", [address]);
    expect(row.p).toBe(expected);
  });

  it("the app and the database agree on every case, every listed provider and every listed role mailbox", async () => {
    await h.asOwner();
    const addresses = [
      ...CASES.map(([a]) => a),
      ...CONSUMER_MAIL_HOSTS.map((host) => `someone@${host}`),
      ...ROLE_MAILBOXES.map((local) => `${local}@acme-health.example`),
      ...LOOK_ALIKE_ADDRESSES.map((a) => a.input),
    ];
    for (const a of addresses) {
      if (a.includes("\u0000")) continue; // PostgreSQL text cannot hold a NUL byte at all
      const row = await one<{ p: string | null }>("select private.work_email_problem($1) as p", [a]);
      expect(row.p, a).toBe(workEmailProblem(a));
    }
  });
});

// ---------------------------------------------------------------------------
describe("starting a code", () => {
  it("creates a challenge for an address at a confirmed work host, and stores no address or code", async () => {
    const orgId = await ready();
    const id = await startOk(alice, orgId, addr("alice"));
    await h.asOwner();
    const row = await one<Record<string, unknown>>("select * from public.work_email_challenges where id = $1", [id]);
    expect(row.user_id).toBe(alice);
    expect(row.email_domain).toBe(HOST);
    expect(row.attempts).toBe(0);
    // Nothing in the row is the address or the code; the digests are all there is.
    const text = JSON.stringify(row);
    expect(text).not.toContain("alice@");
    expect(text).not.toContain("12345678");
    expect(String(row.email_hash)).toMatch(/^[0-9a-f]{64}$/);
    const audit = await h.rows<{ action: string; actor_id: string }>("select action, actor_id from public.verification_audit_log where target_id = $1", [id]);
    expect(audit).toEqual([{ action: "work_email.code_sent", actor_id: alice }]);
  });

  it("refuses a call with no key, a wrong key, a short key and a revoked key", async () => {
    const orgId = await ready();
    expect(await start(alice, orgId, addr("alice"), { key: "" })).toMatch(NOT_ALLOWED);
    expect(await start(alice, orgId, addr("alice"), { key: "x".repeat(40) })).toMatch(NOT_ALLOWED);
    expect(await start(alice, orgId, addr("alice"), { key: "short" })).toMatch(NOT_ALLOWED);
    await h.asOwner();
    await h.db.exec("update public.verification_writer_keys set revoked_at = now() where revoked_at is null");
    expect(await start(alice, orgId, addr("alice"))).toMatch(NOT_ALLOWED);
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.work_email_challenges")).toEqual({ n: 0 });
  });

  it("is not something a member can use to pick their own code: without the key, a signed-in member is refused too", async () => {
    const orgId = await ready();
    expect(await start(alice, orgId, addr("alice"), { key: "", as: "member" })).toMatch(NOT_ALLOWED);
  });

  it("refuses a person who has not finished onboarding, a suspended member and an unknown id", async () => {
    const orgId = await ready();
    expect(await start(dave, orgId, addr("dave"))).toMatch(NOT_ALLOWED);
    expect(await start("00000000-0000-0000-0000-0000000000ff", orgId, addr("ghost"))).toMatch(NOT_ALLOWED);
    await h.asOwner();
    await h.db.query("insert into public.member_status (user_id, status) values ($1, 'suspended')", [bob]);
    expect(await start(bob, orgId, addr("bob"))).toMatch(NOT_ALLOWED);
  });

  it.each([
    ["a personal provider", "alice@gmail.com", "work_email:consumer"],
    ["a shared mailbox", "hr@acme-health.example", "work_email:role"],
    ["a plus address", "alice+x@acme-health.example", "work_email:plus"],
    ["a malformed address", "alice@", "work_email:malformed"],
  ])("refuses %s", async (_label, address, token) => {
    const orgId = await ready();
    expect(await start(alice, orgId, address)).toContain(token);
  });

  it("refuses malformed digests", async () => {
    const orgId = await ready();
    await h.asUser(null);
    const message = await h.failure("select public.work_email_start($1, $2, $3, $4, 'not-a-digest', $5)", [KEY, alice, orgId, addr("alice"), codeHash(alice, orgId, "1")]);
    expect(message).toContain("work_email:invalid");
  });
});

// ---------------------------------------------------------------------------
describe("only a host the registry confirmed for this organization counts", () => {
  it("refuses an organization that is not listed at all", async () => {
    await ready();
    expect(await start(alice, "11111111-1111-1111-1111-111111111111", addr("alice"))).toContain("work_email:no_domain");
  });

  it("refuses a host that is only unconfirmed", async () => {
    const orgId = await org();
    await domain(orgId, HOST, { confirm: false });
    expect(await start(alice, orgId, addr("alice"))).toContain("work_email:no_domain");
  });

  it("refuses a school-email host used as a work host", async () => {
    const orgId = await org("Keystone College", { kind: "college" });
    await domain(orgId, HOST, { purpose: "school_email", populations: ["student"] });
    expect(await start(alice, orgId, addr("alice"))).toContain("work_email:no_domain");
  });

  it("refuses a host that speaks only for students or alumni", async () => {
    const orgId = await org();
    await domain(orgId, HOST, { populations: ["student", "alumni"] });
    expect(await start(alice, orgId, addr("alice"))).toContain("work_email:no_domain");
  });

  it("accepts a host that speaks for staff, and for contractors", async () => {
    const orgId = await org();
    await domain(orgId, HOST, { populations: ["staff"] });
    expect(await start(alice, orgId, addr("alice"))).toBeNull();
    const other = await org("Contractor Co");
    await domain(other, "contractor-co.example", { populations: ["contractor"] });
    expect(await start(bob, other, addr("bob", "contractor-co.example"))).toBeNull();
  });

  it("refuses a host confirmed for a different organization", async () => {
    const a = await org("Acme Health Network");
    const b = await org("Beta Clinics");
    await domain(a, HOST);
    expect(await start(alice, b, addr("alice"))).toContain("work_email:no_domain");
    expect(await start(alice, a, addr("alice"))).toBeNull();
  });

  it("refuses a look-alike host: subdomains, suffixes, dots, ports, other letters", async () => {
    const orgId = await ready(REGISTERED_HOST);
    await clearCooldown();
    for (const { input } of LOOK_ALIKE_ADDRESSES) {
      if (input.includes("\u0000")) continue;
      await h.asOwner();
      await h.db.exec("delete from public.work_email_challenges");
      const message = await start(alice, orgId, input);
      expect(message, input).toMatch(/work_email:(no_domain|malformed|consumer|role|plus)/);
    }
  });

  it("matches the host exactly, whatever its capitalisation", async () => {
    const orgId = await ready();
    expect(await start(alice, orgId, `Alice@${HOST.toUpperCase()}`)).toBeNull();
  });

  const BREAKS: [string, string][] = [
    ["the organization is overdue", "update public.verification_organizations set review_due_at = now() - interval '1 day' where id = $1"],
    ["the host is overdue", "update public.organization_domains set review_due_at = now() - interval '1 day' where organization_id = $1"],
    [
      "the source is overdue",
      "update public.registry_sources set review_due_at = now() - interval '1 day' where id = (select source_id from public.organization_domains where organization_id = $1)",
    ],
    ["the host is retired", "update public.organization_domains set status = 'inactive' where organization_id = $1"],
    ["the organization is retired", "update public.verification_organizations set status = 'inactive' where id = $1"],
    ["the host is no longer confirmed", "update public.organization_domains set status = 'unconfirmed' where organization_id = $1"],
  ];
  it.each(BREAKS)("refuses once %s", async (label, sql) => {
    const host = "break-case.example";
    const orgId = await org(`Break Case ${label}`);
    await domain(orgId, host);
    await h.asOwner();
    // Retiring or lapsing an entry is a reviewer action; the raw update stands in for it here.
    await h.db.query(sql, [orgId]);
    expect(await start(alice, orgId, addr("alice", host))).toContain("work_email:no_domain");
  });
});

// ---------------------------------------------------------------------------
describe("limits", () => {
  it("makes a member wait a minute between codes", async () => {
    const orgId = await ready();
    expect(await start(alice, orgId, addr("alice"))).toBeNull();
    expect(await start(alice, orgId, addr("alice"))).toContain("work_email:cooldown");
    await clearCooldown();
    expect(await start(alice, orgId, addr("alice"))).toBeNull();
  });

  it("allows five codes an hour per member and then refuses", async () => {
    const orgId = await ready();
    for (let i = 0; i < 5; i += 1) {
      expect(await start(alice, orgId, addr(`alice${i}`)), `code ${i}`).toBeNull();
      await clearCooldown();
    }
    expect(await start(alice, orgId, addr("alice9"))).toContain("work_email:too_many");
  });

  it("allows three codes an hour to one address across all accounts, so a mailbox cannot be flooded", async () => {
    const orgId = await ready();
    const target = addr("victim");
    for (const user of [alice, bob, carol]) {
      expect(await start(user, orgId, target), user).toBeNull();
    }
    await clearCooldown();
    expect(await start(admin, orgId, target)).toContain("work_email:too_many");
  });
});

// ---------------------------------------------------------------------------
describe("confirming a code", () => {
  it("confirms with the right code and records only the domain and digests", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    expect(await confirm(alice, orgId)).toBe("ok");
    await h.asOwner();
    const c = await one<Record<string, unknown>>("select * from public.work_email_confirmations");
    expect(c).toMatchObject({ user_id: alice, organization_id: orgId, email_domain: HOST, scope: "organization", revoked_at: null });
    expect(JSON.stringify(c)).not.toContain("alice@");
    const days = await one<{ d: number }>("select extract(day from expires_at - confirmed_at)::int as d from public.work_email_confirmations");
    expect(days.d).toBe(365);
    const used = await one<{ consumed_at: string | null }>("select consumed_at from public.work_email_challenges");
    expect(used.consumed_at).not.toBeNull();
    const audit = await h.rows<{ action: string }>("select action from public.verification_audit_log where action = 'work_email.confirmed'");
    expect(audit).toHaveLength(1);
  });

  it("does not create a student credential, a badge or anything else", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.student_verified_credentials")).toEqual({ n: 0 });
    expect(await one("select count(*)::int as n from public.student_verification_requests")).toEqual({ n: 0 });
  });

  it("refuses a call with no key or a wrong key", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    await h.asUser(null);
    expect(await h.failure("select public.work_email_confirm($1, $2, $3, $4)", ["", alice, orgId, codeHash(alice, orgId, "12345678")])).toMatch(NOT_ALLOWED);
    expect(await h.failure("select public.work_email_confirm($1, $2, $3, $4)", ["y".repeat(40), alice, orgId, codeHash(alice, orgId, "12345678")])).toMatch(NOT_ALLOWED);
  });

  it("says 'wrong' for a wrong code and counts the attempt, which a raised error would roll back", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    expect(await confirm(alice, orgId, "00000000")).toBe("wrong");
    await h.asOwner();
    expect(await one("select attempts from public.work_email_challenges")).toEqual({ attempts: 1 });
  });

  it("locks after five wrong tries, even for the right code", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    for (let i = 0; i < 5; i += 1) expect(await confirm(alice, orgId, `0000000${i}`)).toBe("wrong");
    expect(await confirm(alice, orgId)).toBe("locked");
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.work_email_confirmations")).toEqual({ n: 0 });
  });

  it("the fifth try can still succeed; the sixth cannot", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    for (let i = 0; i < 4; i += 1) expect(await confirm(alice, orgId, `0000000${i}`)).toBe("wrong");
    expect(await confirm(alice, orgId)).toBe("ok");
  });

  it("expires at exactly the expiry time", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"));
    await age("update public.work_email_challenges set expires_at = now() + interval '1 minute'");
    expect(await confirm(alice, orgId, "00000000")).toBe("wrong");
    await age("update public.work_email_challenges set expires_at = now()");
    expect(await confirm(alice, orgId)).toBe("expired");
  });

  it("expires after fifteen minutes", async () => {
    const orgId = await ready();
    const id = await startOk(alice, orgId, addr("alice"));
    await h.asOwner();
    const w = await one<{ minutes: number }>("select extract(epoch from expires_at - created_at)::int / 60 as minutes from public.work_email_challenges where id = $1", [id]);
    expect(w.minutes).toBe(15);
  });

  it("cannot be replayed: a consumed challenge answers 'invalid'", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    expect(await confirm(alice, orgId)).toBe("invalid");
  });

  it("a new request replaces the old code: the old code no longer works, the new one does", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"), "11111111");
    await clearCooldown();
    await startOk(alice, orgId, addr("alice"), "22222222");
    expect(await confirm(alice, orgId, "11111111")).toBe("wrong");
    expect(await confirm(alice, orgId, "22222222")).toBe("ok");
  });

  it("a code copied to another account does not work", async () => {
    const orgId = await ready();
    await startOk(alice, orgId, addr("alice"), "12345678");
    // Bob has no challenge at all: nothing to consume.
    expect(await confirm(bob, orgId, "12345678")).toBe("invalid");
    // Bob with his own challenge for another address: Alice's code digest does not match his.
    await startOk(bob, orgId, addr("bob"), "99999999");
    expect(await confirm(bob, orgId, "12345678")).toBe("wrong");
    expect(await confirm(alice, orgId, "12345678")).toBe("ok");
  });

  it("a code for one organization does not confirm another", async () => {
    const a = await ready();
    const b = await org("Beta Clinics");
    await domain(b, "beta-clinics.example");
    await startOk(alice, a, addr("alice"));
    expect(await confirm(alice, b)).toBe("invalid");
    expect(await confirm(alice, a)).toBe("ok");
  });

  it("an address that already confirmed another account is refused at the start and, if raced, at the end", async () => {
    const orgId = await ready();
    // Both start before either confirms.
    await startOk(alice, orgId, addr("shared-person"), "11111111");
    await startOk(bob, orgId, addr("shared-person"), "22222222");
    expect(await confirm(alice, orgId, "11111111")).toBe("ok");
    expect(await confirm(bob, orgId, "22222222")).toBe("in_use");
    // A fresh start for the same address is refused too, with the same sentence for every reason.
    await clearCooldown();
    expect(await start(carol, orgId, addr("shared-person"))).toContain("work_email:unavailable");
    // And Bob's confirmation did not leave a half-written row behind.
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.work_email_confirmations")).toEqual({ n: 1 });
  });

  it("does not confirm when the registry stopped standing behind the host after the code was sent", async () => {
    const orgId = await org();
    const d = await domain(orgId);
    await startOk(alice, orgId, addr("alice"));
    await age("update public.organization_domains set status = 'inactive' where id = $1", [d]);
    expect(await confirm(alice, orgId)).toBe("domain_changed");
    await h.asOwner();
    expect(await one("select count(*)::int as n from public.work_email_confirmations")).toEqual({ n: 0 });
  });

  it("records a shared host at network scope only", async () => {
    const a = await org("Network North");
    const b = await org("Network South");
    await domain(a, "shared-network.example", { shared: true });
    await domain(b, "shared-network.example", { shared: true });
    await confirmed(alice, a, addr("alice", "shared-network.example"));
    await h.asOwner();
    expect(await one("select scope from public.work_email_confirmations")).toEqual({ scope: "network" });
  });

  it("lets a member hold separate confirmations for several organizations", async () => {
    const a = await ready();
    const b = await org("Beta Clinics");
    await domain(b, "beta-clinics.example");
    await confirmed(alice, a, addr("alice"));
    await clearCooldown();
    await confirmed(alice, b, addr("alice", "beta-clinics.example"));
    const rows = await mine(alice);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.is_current === true)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("renewal", () => {
  it("refuses a second confirmation while the first has more than 30 days left", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    await clearCooldown();
    expect(await start(alice, orgId, addr("alice"))).toContain("work_email:already");
  });

  it("allows it in the last 30 days and replaces the old confirmation", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    await age("update public.work_email_confirmations set expires_at = now() + interval '10 days'");
    await clearCooldown();
    await confirmed(alice, orgId, addr("alice"));
    await h.asOwner();
    const rows = await h.rows<{ revoked_reason: string | null }>("select revoked_reason from public.work_email_confirmations order by confirmed_at");
    expect(rows.map((r) => r.revoked_reason).sort()).toEqual([null, "renewed"]);
  });

  it("frees an address whose confirmation has lapsed, for another person", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("pat"));
    await age("update public.work_email_confirmations set confirmed_at = now() - interval '400 days', expires_at = now() - interval '35 days'");
    await clearCooldown();
    await confirmed(bob, orgId, addr("pat"));
    await h.asOwner();
    const rows = await h.rows<{ user_id: string; revoked_reason: string | null }>("select user_id, revoked_reason from public.work_email_confirmations order by confirmed_at");
    expect(rows).toEqual([
      { user_id: alice, revoked_reason: "expired" },
      { user_id: bob, revoked_reason: null },
    ]);
  });
});

// ---------------------------------------------------------------------------
describe("what a member can read", () => {
  it("shows only their own confirmations, with no address, digest or other member's data", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    await clearCooldown();
    await confirmed(bob, orgId, addr("bob"));
    const rows = await mine(alice);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual([
      "confirmed_at", "email_domain", "expires_at", "id", "is_current", "is_expired", "organization_id",
      "organization_name", "organization_name_en", "organization_name_fr", "revoked_at", "scope",
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/alice@|bob@|[0-9a-f]{64}/);
    expect(await mine(carol)).toEqual([]);
  });

  it("shows nothing to a visitor with no session", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    await h.asUser(null);
    expect(await h.failure("select * from public.my_work_emails()")).toMatch(DENIED);
  });

  it("stops calling a confirmation current when the registry no longer stands behind its host, and when it lapses", async () => {
    const orgId = await org();
    const d = await domain(orgId);
    await confirmed(alice, orgId, addr("alice"));
    expect((await mine(alice))[0]).toMatchObject({ is_current: true, is_expired: false });
    await age("update public.organization_domains set review_due_at = now() - interval '1 day' where id = $1", [d]);
    expect((await mine(alice))[0]).toMatchObject({ is_current: false, is_expired: false });
    await age("update public.organization_domains set review_due_at = now() + interval '90 days' where id = $1", [d]);
    await age("update public.work_email_confirmations set confirmed_at = now() - interval '400 days', expires_at = now() - interval '1 day'");
    expect((await mine(alice))[0]).toMatchObject({ is_current: false, is_expired: true });
  });

  it("lists only organizations that have a usable work-email host, and only to members", async () => {
    const withHost = await ready();
    await org("No Host Yet");
    const unconfirmedHost = await org("Unconfirmed Host Co");
    await domain(unconfirmedHost, "unconfirmed-host.example", { confirm: false });
    const schoolOnly = await org("School Only College", { kind: "college" });
    await domain(schoolOnly, "school-only.example", { purpose: "school_email", populations: ["student"] });
    await h.asUser(alice);
    const rows = await h.rows<{ id: string; name: string }>("select id, name from public.work_email_organizations()");
    expect(rows.map((r) => r.id)).toEqual([withHost]);
    expect(Object.keys(rows[0]).sort()).toEqual(["id", "name"]);
    await h.asUser(dave);
    expect(await h.rows("select * from public.work_email_organizations()")).toEqual([]);
    await h.asUser(null);
    expect(await h.failure("select * from public.work_email_organizations()")).toMatch(DENIED);
  });
});

// ---------------------------------------------------------------------------
describe("removing a confirmation", () => {
  it("lets a member remove their own and leaves the rest of the account alone", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    const [row] = await mine(alice);
    await h.asUser(alice);
    await h.db.query("select public.work_email_remove($1)", [row.id]);
    const after = await mine(alice);
    expect(after[0]).toMatchObject({ is_current: false });
    expect(after[0].revoked_at).not.toBeNull();
    await h.asOwner();
    expect(await one("select revoked_reason from public.work_email_confirmations")).toEqual({ revoked_reason: "member_removed" });
    expect(await h.rows("select 1 from public.verification_audit_log where action = 'work_email.removed' and actor_id = $1", [alice])).toHaveLength(1);
  });

  it("frees the address and the organization slot for a new confirmation", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    const [row] = await mine(alice);
    await h.asUser(alice);
    await h.db.query("select public.work_email_remove($1)", [row.id]);
    await clearCooldown();
    await confirmed(alice, orgId, addr("alice"));
    expect((await mine(alice)).filter((r) => r.is_current)).toHaveLength(1);
  });

  it("refuses someone else's confirmation, a missing one, a second removal and a visitor", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    const [row] = await mine(alice);
    await h.asUser(bob);
    expect(await h.failure("select public.work_email_remove($1)", [row.id])).toMatch(/not on your account/);
    expect(await h.failure("select public.work_email_remove($1)", ["22222222-2222-2222-2222-222222222222"])).toMatch(/not on your account/);
    await h.asUser(alice);
    await h.db.query("select public.work_email_remove($1)", [row.id]);
    expect(await h.failure("select public.work_email_remove($1)", [row.id])).toMatch(/not on your account/);
    await h.asUser(null);
    expect(await h.failure("select public.work_email_remove($1)", [row.id])).toMatch(DENIED);
    await h.asOwner();
    expect(await h.rows("select 1 from public.work_email_confirmations where revoked_at is null")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("who can touch the data", () => {
  it("nobody reads or writes the tables directly", async () => {
    const orgId = await ready();
    await confirmed(alice, orgId, addr("alice"));
    for (const who of [alice, null] as const) {
      await h.asUser(who);
      for (const table of ["work_email_challenges", "work_email_confirmations"]) {
        expect(await h.failure(`select * from public.${table}`), `${table} read`).toMatch(DENIED);
        expect(await h.failure(`delete from public.${table} where true`), `${table} delete`).toMatch(DENIED);
        expect(await h.failure(`update public.${table} set email_domain = 'x.example' where true`), `${table} update`).toMatch(DENIED);
      }
      expect(
        await h.failure(
          "insert into public.work_email_confirmations (user_id, organization_id, email_domain, email_hash, expires_at) values ($1, $2, 'x.example', $3, now() + interval '1 day')",
          [alice, orgId, "a".repeat(64)],
        ),
      ).toMatch(DENIED);
    }
  });

  it("the helper functions are not callable from the browser's roles", async () => {
    const orgId = await ready();
    await h.asUser(alice);
    for (const sql of [
      "select private.consumer_mail_host('gmail.com')",
      "select private.role_mailbox('hr')",
      "select private.work_email_problem('a@b.example')",
      "select * from private.work_domain_match('x.example', '11111111-1111-1111-1111-111111111111')",
      "select private.member_ok(auth.uid())",
      "select private.purge_work_email_challenges()",
    ]) {
      expect(await h.failure(sql), sql).toMatch(DENIED);
    }
    void orgId;
  });

  it("exactly these roles can execute the new functions", async () => {
    await h.asOwner();
    const rows = await h.rows<{ fn: string; anon: boolean; authed: boolean; pub: boolean }>(`
      select p.proname as fn,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as authed,
        coalesce((select bool_or(a.grantee = 0) from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.privilege_type = 'EXECUTE'), false) as pub
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.proname in (
        'consumer_mail_host', 'role_mailbox', 'work_email_problem', 'work_domain_match', 'member_ok', 'purge_work_email_challenges',
        'work_email_organizations', 'my_work_emails', 'work_email_remove', 'work_email_start', 'work_email_confirm')
      order by 1`);
    const map = Object.fromEntries(rows.map((r) => [r.fn, { anon: r.anon, authed: r.authed, pub: r.pub }]));
    const closed = { anon: false, authed: false, pub: false };
    expect(map).toEqual({
      consumer_mail_host: closed,
      role_mailbox: closed,
      work_email_problem: closed,
      work_domain_match: closed,
      member_ok: closed,
      purge_work_email_challenges: closed,
      work_email_organizations: { anon: false, authed: true, pub: false },
      my_work_emails: { anon: false, authed: true, pub: false },
      work_email_remove: { anon: false, authed: true, pub: false },
      work_email_start: { anon: true, authed: true, pub: false },
      work_email_confirm: { anon: true, authed: true, pub: false },
    });
  });
});

// ---------------------------------------------------------------------------
describe("housekeeping", () => {
  it("removes challenges that can no longer be used, and keeps live ones", async () => {
    const orgId = await ready();
    const live = await startOk(alice, orgId, addr("alice"));
    await clearCooldown();
    const old = await startOk(bob, orgId, addr("bob"));
    await age("update public.work_email_challenges set created_at = now() - interval '3 days', expires_at = now() - interval '3 days' where id = $1", [old]);
    const n = await one<{ n: number }>("select private.purge_work_email_challenges() as n");
    expect(n.n).toBe(1);
    expect(await h.rows<{ id: string }>("select id from public.work_email_challenges")).toEqual([{ id: live }]);
  });
});
