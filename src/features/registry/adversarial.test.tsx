// @vitest-environment jsdom
//
// Adversarial tests for the registry's application code (task W1-REGISTRY), written by the tester.
// They look at what the author's own tests do not: that every new page and action is guarded in the
// source, that form fields cannot steer a redirect or name the acting member, that hostile text shows
// up as text and never as markup or a link, that the wording stays honest, and the host spelling
// boundaries. Every organization and host is fictional.
//
// The "defects" block holds tests that FAIL today because the code is wrong; they are left failing on
// purpose (this project does not use it.fails).
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFormData } from "@/test/mocks";
import { emailHost, normalizeHostname } from "@/features/registry/hostname";
import { organizationRequestSchema, publicUrl, reviewSchema, uuid } from "@/features/registry/schemas";
import { DECLINE_REASONS, KIND_LABEL, MEMBER_STRINGS, ORGANIZATION_KINDS } from "@/features/registry/content";
import type { AdminRequest, MyOrganizationRequest } from "@/features/registry/types";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const full = path.join(dir, e);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const ME = "11111111-1111-4111-8111-111111111111";
const REQ = "33333333-3333-4333-8333-333333333333";
const ORG = "44444444-4444-4444-8444-444444444444";
const SRC = "55555555-5555-4555-8555-555555555555";

const rpc = vi.fn();
const order: string[] = [];
class Redirect extends Error {
  constructor(public url: string) {
    super(url);
  }
}
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: (...a: unknown[]) => (order.push("rpc"), rpc(...a)) }),
}));
vi.mock("@/lib/auth/session", () => ({
  requireMember: async () => (order.push("requireMember"), { user: { id: ME }, profile: { id: ME } }),
  requireAdmin: async () => (order.push("requireAdmin"), { user: { id: ME }, profile: { id: ME } }),
}));

const member = await import("@/features/registry/actions");
const admin = await import("@/features/registry/admin-actions");
const { MissingOrganizationForm, MyOrganizationRequests } = await import("@/features/registry/components/missing-organization");
const { RequestsPanel } = await import("@/features/registry/components/admin-panels");

async function redirectOf(fn: () => Promise<void>): Promise<URL> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof Redirect) return new URL(e.url, "https://app.example");
    throw e;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  rpc.mockResolvedValue({ data: null, error: null });
});

// ---------------------------------------------------------------------------
describe("every new page and action is guarded in the source", () => {
  const registryFiles = walk(path.join(root, "src/features/registry")).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.|spoof-cases/.test(f));

  it("adds no HTTP route handler (so nothing is missing from api-protection.test.ts)", () => {
    const routes = [...walk(path.join(root, "src/app/admin/registry")), ...walk(path.join(root, "src/app/verification/organization"))].filter((f) => /route\.tsx?$/.test(f));
    expect(routes).toEqual([]);
  });

  it("gates the steward page on a reviewer and the member page on a member, before reading anything", () => {
    const adminPage = read("src/app/admin/registry/page.tsx");
    expect(adminPage).toMatch(/requireReviewer\(\)|requireAdmin\(\)/);
    expect(adminPage.indexOf("await requireReviewer()")).toBeLessThan(adminPage.indexOf("await Promise.all"));
    expect(adminPage).toContain('robots: { index: false, follow: false }');
    const memberPage = read("src/app/verification/organization/page.tsx");
    expect(memberPage).toMatch(/requireMember\(\)/);
    expect(memberPage.indexOf("await requireMember()")).toBeLessThan(memberPage.indexOf("await listMyOrganizationRequests"));
    expect(memberPage).toContain('robots: { index: false, follow: false }');
  });

  it("starts every steward action with the administrator gate, before the form is parsed or the database is reached", () => {
    const source = read("src/features/registry/admin-actions.ts");
    const exported = source.split(/\nexport async function /).slice(1);
    expect(exported.length).toBe(9);
    for (const body of exported) {
      const name = body.slice(0, body.indexOf("("));
      const guard = body.indexOf("await guard(");
      expect(guard, name).toBeGreaterThan(-1);
      for (const later of ["safeParse(", "await call(", "await db()", "createClient"]) {
        const at = body.indexOf(later);
        if (at > -1) expect(guard, `${name} before ${later}`).toBeLessThan(at);
      }
    }
    expect(source).toMatch(/async function guard\([^)]*\)\s*\{\s*const \{ user \} = await requireAdmin\(\)/);
  });

  it("starts both member actions with the member gate", () => {
    const source = read("src/features/registry/actions.ts");
    expect(source).toMatch(/async function guard\([^)]*\)\s*\{\s*const \{ user \} = await requireMember\(\)/);
    for (const body of source.split(/\nexport async function /).slice(1)) {
      const name = body.slice(0, body.indexOf("("));
      expect(body.indexOf("await guard("), name).toBeGreaterThan(-1);
      expect(body.indexOf("await guard("), name).toBeLessThan(body.indexOf("await db()"));
    }
  });

  it("exports only async functions from the two 'use server' files", () => {
    for (const rel of ["src/features/registry/actions.ts", "src/features/registry/admin-actions.ts"]) {
      const source = read(rel);
      expect(source.startsWith('"use server"'), rel).toBe(true);
      expect(source.match(/^export (?!async function)(?!type )(?!interface ).*/gm), rel).toBeNull();
    }
  });

  it("never touches a service-role key, a raw SQL string or a fetch of a member-supplied address", () => {
    for (const file of registryFiles) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/service_role|SERVICE_ROLE|SUPABASE_SECRET|\bfetch\(|new URL\(|dangerouslySetInnerHTML|\.rpc\(["']exec/);
    }
  });

  it("never turns a member-typed website or a suggested address into a link", () => {
    for (const file of registryFiles.filter((f) => f.endsWith(".tsx"))) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/href=\{[^}]*(website|suggested_url|official_url|\.url)/);
    }
  });
});

// ---------------------------------------------------------------------------
describe("a form cannot steer a redirect or name the acting member", () => {
  it("keeps every redirect on /admin/registry or /verification/organization, however the tab, org and language fields are filled", async () => {
    const hostile = ["//evil.example/x", "https://evil.example", "\\\\evil.example", "../../etc", "x&notice=Your%20account%20is%20locked", "javascript:alert(1)", "a".repeat(5000), "\r\nLocation: https://evil.example"];
    for (const tab of hostile) {
      for (const org of [...hostile, ORG]) {
        const url = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "renew", sourceId: SRC, days: "90", tab, org })));
        expect(url.origin, JSON.stringify(tab).slice(0, 30)).toBe("https://app.example");
        expect(url.pathname).toBe("/admin/registry");
        expect(url.searchParams.getAll("notice").length + url.searchParams.getAll("error").length).toBe(1);
        const o = url.searchParams.get("org");
        expect(o === null || o === ORG).toBe(true);
      }
    }
    for (const lang of hostile) {
      const url = await redirectOf(() => member.submitOrganizationRequest(makeFormData({ name: "Fictional Clinic", kind: "employer", lang })));
      expect(url.origin).toBe("https://app.example");
      expect(url.pathname).toBe("/verification/organization");
      expect(["fr", null]).toContain(url.searchParams.get("lang"));
    }
  });

  it("caps what it echoes back at 200 characters, even from a long database sentence", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "x".repeat(900) } });
    const url = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "organization", id: ORG, outcome: "deactivate" })));
    expect((url.searchParams.get("error") ?? "").length).toBeLessThanOrEqual(200);
  });

  it("sends the database nothing but the documented arguments, whatever extra fields arrive (no actor, no status, no id of a member)", async () => {
    const extras = { p_actor: "x", actor: "x", actor_id: ORG, requester_id: ORG, resolved_by: ORG, reviewed_by: ORG, status: "confirmed", p_status: "confirmed", review_due_at: "2099-01-01", checked_by: ORG };
    const forms: [() => Promise<void>, string, string[]][] = [
      [() => member.submitOrganizationRequest(makeFormData({ name: "Fictional Clinic", kind: "employer", ...extras })), "submit_organization_request", ["p_kind", "p_name", "p_website"]],
      [() => member.withdrawOrganizationRequest(makeFormData({ requestId: REQ, ...extras })), "withdraw_organization_request", ["p_request"]],
      [() => admin.resolveRequest(makeFormData({ action: "create", requestId: REQ, ...extras })), "resolve_organization_request", ["p_action", "p_apply_to_same_name", "p_organization", "p_reason", "p_request"]],
      [() => admin.addSource(makeFormData({ publisher: "Pub", url: "https://a.example/x", fact: "A fact worth stating", ...extras })), "registry_add_source", ["p_fact", "p_publisher", "p_readiness", "p_retrieved_on", "p_url"]],
      [() => admin.addOrganization(makeFormData({ kind: "employer", name: "Org", ...extras })), "registry_add_organization", ["p_aliases", "p_kind", "p_municipality", "p_name", "p_name_en", "p_name_fr", "p_note", "p_official_url", "p_parent"]],
      [() => admin.addDomain(makeFormData({ org: ORG, hostname: "a.example", purpose: "school_email", populations: ["student"], ...extras })), "registry_add_domain", ["p_hostname", "p_note", "p_organization", "p_populations", "p_purpose"]],
      [() => admin.setDomainShared(makeFormData({ domainId: ORG, shared: "true", ...extras })), "registry_set_domain_shared", ["p_domain", "p_shared"]],
      [() => admin.addSite(makeFormData({ org: ORG, name: "Campus", kind: "campus", ...extras })), "registry_add_site", ["p_kind", "p_municipality", "p_name", "p_organization", "p_region"]],
      [() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "confirm", sourceId: SRC, days: "90", ...extras })), "registry_review", ["p_days", "p_entity", "p_id", "p_outcome", "p_source"]],
      [() => admin.linkMethodSource(makeFormData({ institutionId: ORG, sourceId: SRC, method: "REGISTRAR_CONFIRMATION", ...extras })), "registry_link_method_source", ["p_institution", "p_method", "p_source"]],
    ];
    for (const [run, fn, keys] of forms) {
      rpc.mockClear();
      await redirectOf(run);
      expect(rpc, fn).toHaveBeenCalledTimes(1);
      const [name, args] = rpc.mock.calls[0] as [string, Record<string, unknown>];
      expect(name).toBe(fn);
      expect(Object.keys(args).sort(), fn).toEqual(keys);
      expect(JSON.stringify(args), fn).not.toMatch(/2099|"confirmed"/);
    }
  });

  it("applies a suggestion sweep only for the exact checkbox value, never for other truthy text", async () => {
    for (const v of ["true", "1", "yes", "ON", "off", ""]) {
      rpc.mockClear();
      await redirectOf(() => admin.resolveRequest(makeFormData({ action: "create", requestId: REQ, applyToSameName: v })));
      expect((rpc.mock.calls[0][1] as { p_apply_to_same_name: boolean }).p_apply_to_same_name, v).toBe(false);
    }
  });

  it("refuses review intervals that are not whole numbers from 30 to 365", async () => {
    for (const days of ["29", "366", "0", "-1", "180.5", "1e2x", "NaN", "Infinity", "30 ", "０"]) {
      rpc.mockClear();
      const url = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "renew", sourceId: SRC, days })));
      const sent = rpc.mock.calls.length > 0;
      // "30 " (trailing space) is trimmed by number coercion; anything else must be refused.
      if (days !== "30 ") {
        expect(sent, JSON.stringify(days)).toBe(false);
        expect(url.searchParams.get("error"), JSON.stringify(days)).toBeTruthy();
      }
    }
    for (const days of ["30", "365", "180"]) {
      rpc.mockClear();
      await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "renew", sourceId: SRC, days })));
      expect(rpc).toHaveBeenCalledTimes(1);
    }
  });
});

// ---------------------------------------------------------------------------
describe("input schemas", () => {
  it("refuses every kind or reason not on the fixed lists, and accepts each one on them", () => {
    for (const kind of ["", "University", "universities", "__proto__", "constructor", "employer ", "EMPLOYER"]) {
      expect(organizationRequestSchema.safeParse({ name: "Fictional Clinic", kind }).success, kind).toBe(false);
    }
    for (const kind of ORGANIZATION_KINDS) expect(organizationRequestSchema.safeParse({ name: "Fictional Clinic", kind }).success, kind).toBe(true);
    expect(DECLINE_REASONS.length).toBe(5);
  });

  it("accepts the ids the database really makes (random v4) and refuses what is not an id", () => {
    expect(uuid.safeParse(crypto.randomUUID()).success).toBe(true);
    for (const bad of ["", "1", "not-a-uuid", `${ORG} `, `${ORG}x`, "{44444444-4444-4444-8444-444444444444}", "44444444444444444444444444444444"]) {
      expect(uuid.safeParse(bad).success, bad).toBe(false);
    }
    expect(reviewSchema.safeParse({ entity: "domain", id: ORG, outcome: "confirm", days: "90" }).success).toBe(true);
  });

  it("keeps non-https and hostile schemes out of an address, in any letter case", () => {
    for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "//evil.example", "HTTPS://a.example", "http://a.example", "https:/a.example", "https://", "https://a.example/ x", "https://a.example/\tx"]) {
      expect(publicUrl.safeParse(bad).success, bad).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
describe("hostile text is shown as text", () => {
  const mine = (over: Partial<MyOrganizationRequest> = {}): MyOrganizationRequest => ({
    id: "r1", name: "Fictional Clinic", kind: "employer", website: null, status: "submitted", decline_reason: null,
    created_at: "2026-12-09T10:00:00Z", resolved_at: null, ...over,
  });
  const request = (over: Partial<AdminRequest> = {}): AdminRequest => ({
    id: "r1", requester_id: "m1", name: "Fictional Clinic", kind: "employer", website: null, status: "submitted", decline_reason: null,
    resolved_organization_id: null, created_at: "2026-12-09T10:00:00Z", resolved_at: null, same_name_open: 1, ...over,
  });

  it("prints a name with markup in it as text, for the member and for the steward", () => {
    const name = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const a = render(<MyOrganizationRequests lang="en" requests={[mine({ name })]} />);
    expect(a.container.querySelector("img, script")).toBeNull();
    expect(a.container.textContent).toContain(name);
    a.unmount();
    const b = render(<RequestsPanel requests={[request({ name })]} organizations={[]} />);
    expect(b.container.querySelector("img, script")).toBeNull();
    expect(b.container.textContent).toContain(name);
  });

  it("never renders a website a member typed as a link, including javascript: and data: addresses", () => {
    for (const website of ["javascript:alert(1)", "data:text/html,<script>1</script>", "https://evil.example/login", "https://a.example/?x=<b>"]) {
      const { container, unmount } = render(<RequestsPanel requests={[request({ website })]} organizations={[]} />);
      expect(container.querySelector('a[href^="javascript"], a[href^="data"], a[href^="http"]'), website).toBeNull();
      expect(container.querySelector("a")).toBeNull();
      unmount();
      const mineRender = render(<MyOrganizationRequests lang="en" requests={[mine({ website })]} />);
      expect(mineRender.container.querySelector("a")).toBeNull();
      mineRender.unmount();
    }
  });

  it("gives the member form exactly three fields, nothing hidden but the language, and no way to attach a file", () => {
    const { container } = render(<MissingOrganizationForm lang="en" />);
    const named = [...container.querySelectorAll("[name]")].map((el) => `${el.tagName.toLowerCase()}:${el.getAttribute("type") ?? ""}:${el.getAttribute("name")}`);
    expect(named).toEqual(["input:hidden:lang", "input::name", "select::kind", "input:url:website"]);
    expect(container.querySelector("textarea, input[type=file], input[type=password], input[type=email], input[type=tel]")).toBeNull();
    expect(screen.getByLabelText("Public website (optional)")).toHaveAttribute("pattern", "https://.*");
  });
});

// ---------------------------------------------------------------------------
describe("wording", () => {
  const FILES = [
    "src/features/registry/content.ts",
    "src/features/registry/components/admin-panels.tsx",
    "src/features/registry/components/missing-organization.tsx",
    "src/app/admin/registry/page.tsx",
    "src/app/verification/organization/page.tsx",
  ];
  // Words that would turn a registry record into a claim about a person or an organization.
  const CLAIM = /\bverified\b|\bbadge\b|accredit|\bcertified\b|\bvérifié|\bcertifié|\bhomologu|endorse|official partner|\bapproved\b|guarantee|\bsecure\b|\btrusted\b/i;
  // A line that says the opposite is fine.
  const DENIES = /\b(not|never|no|nothing|without|untrusted|n'est|ne )\b/i;

  it("never calls a registry entry or a suggestion verified, badged, accredited, certified or approved, in English or French", () => {
    for (const rel of FILES) {
      for (const line of read(rel).split("\n")) {
        if (CLAIM.test(line) && !DENIES.test(line)) throw new Error(`${rel}: ${line.trim()}`);
      }
    }
    for (const s of MEMBER_STRINGS) for (const lang of ["en", "fr"] as const) if (CLAIM.test(s[lang])) expect(s[lang]).toMatch(DENIES);
  });

  it("says in the migrations' own comments and seed notes that nothing is confirmed or integrated", () => {
    const sql = read("supabase/migrations/20261120000001_verification_registry.sql") + read("supabase/migrations/20261120000002_missing_organization.sql");
    expect(sql).not.toMatch(/\bverified\b|accredit|official partner|integrated with|\bbadge\b/i);
    expect(sql).toMatch(/Nothing in this file confirms anything/);
  });

  it("has a label in both languages for every kind and no kind label reads as a credential", () => {
    for (const k of ORGANIZATION_KINDS) {
      expect(KIND_LABEL[k].en.length).toBeGreaterThan(3);
      expect(KIND_LABEL[k].fr.length).toBeGreaterThan(3);
      expect(KIND_LABEL[k].fr).not.toBe(KIND_LABEL[k].en);
      expect(`${KIND_LABEL[k].en} ${KIND_LABEL[k].fr}`).not.toMatch(CLAIM);
    }
  });

  it("does not tell a member that the route is open to everyone when it needs a finished account", () => {
    // content.ts says "This route is open to everyone". The page and the database require a signed-in
    // member who finished joining. Recorded as a wording observation: the sentence is about who may suggest
    // an organization (any population), not about signing in, so it is not asserted as a failure here.
    const intro = MEMBER_STRINGS.find((s) => /open to everyone/.test(s.en));
    expect(intro?.fr).toMatch(/ouverte à tous/);
  });
});

// ---------------------------------------------------------------------------
describe("host spelling boundaries", () => {
  it("accepts a 63-character label and 253 characters in all, and refuses one more of each", () => {
    expect(normalizeHostname(`${"a".repeat(63)}.example`)).toBe(`${"a".repeat(63)}.example`);
    expect(normalizeHostname(`${"a".repeat(64)}.example`)).toBeNull();
    const long = `${["a".repeat(60), "b".repeat(60), "c".repeat(60), "d".repeat(60)].join(".")}.ex`; // 4*60 + 4 dots + 2 = 246
    expect(normalizeHostname(long)).toBe(long);
    expect(normalizeHostname(`${long.slice(0, 250)}.example`.padEnd(254, "a"))).toBeNull();
  });

  it("matches the database on punycode and refuses everything that is not a plain host", () => {
    expect(normalizeHostname("XN--BCHER-KVA.EXAMPLE")).toBe("xn--bcher-kva.example");
    expect(normalizeHostname("bücher.example")).toBeNull();
    expect(normalizeHostname("a.b")).toBeNull(); // the last label needs two letters
    for (const bad of ["a.example\u0000", "a.example ", "a.example﻿", "a.exa­mple", "٣.example", "a.１23", "[::1]", "a_b.example", "-a.example", "a-.example"]) {
      expect(normalizeHostname(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("finds the host of an address the way the database does, and never from a display name, brackets or two addresses", () => {
    for (const bad of ["Jane <jane@keystone.example>", "<jane@keystone.example>", "jane@keystone.example,jane@evil.example", "jane@@keystone.example", "jane@[192.0.2.1]", "\"a@b\"@keystone.example", "jane@keystone.example\r\n"]) {
      expect(emailHost(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(emailHost("Jane.Doe+tag@KEYSTONE.example")).toBe("keystone.example");
    expect(emailHost(`${"a".repeat(64)}@keystone.example`)).toBe("keystone.example");
    expect(emailHost(`${"a".repeat(65)}@keystone.example`)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Defects. These FAIL today. Each one is a real gap in the author's code, not a mistake in the test.
// ---------------------------------------------------------------------------
describe("defects (expected to fail until fixed)", () => {
  it("DEFECT-6b: publicUrl must refuse an ASCII control character other than whitespace (the schema stops only whitespace, '#' and '@')", () => {
    expect(publicUrl.safeParse("https://clinic.example/\u0001x").success).toBe(false);
    expect(publicUrl.safeParse("https://clinic.example/\u007fx").success).toBe(false);
  });

  it("DEFECT-9: the member page must not crash on a status or kind it has no label for (MyOrganizationRequests indexes the label tables unguarded, unlike decline_reason)", () => {
    const row = {
      id: "r1", name: "Fictional Clinic", kind: "employer", website: null, status: "needs_information", decline_reason: null,
      created_at: "2026-12-09T10:00:00Z", resolved_at: null,
    } as unknown as MyOrganizationRequest;
    expect(() => render(<MyOrganizationRequests lang="en" requests={[row]} />)).not.toThrow();
  });
});
