// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFormData } from "@/test/mocks";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const REQ = "33333333-3333-4333-8333-333333333333";
const ORG = "44444444-4444-4444-8444-444444444444";
const SRC = "55555555-5555-4555-8555-555555555555";

const order: string[] = [];
const rpc = vi.fn();
let limit: { ok: true } | { ok: false; message: string } = { ok: true };
let asAdmin = true;

class Redirect extends Error {
  constructor(public url: string) {
    super(url);
  }
}
class NotFound extends Error {}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => limit }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    order.push("client");
    return { rpc: (...a: unknown[]) => (order.push("rpc"), rpc(...a)) };
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireMember: async () => {
    order.push("requireMember");
    return { user: { id: ME }, profile: { id: ME } };
  },
  requireAdmin: async () => {
    order.push("requireAdmin");
    if (!asAdmin) throw new NotFound();
    return { user: { id: ME }, profile: { id: ME } };
  },
}));

const member = await import("@/features/registry/actions");
const admin = await import("@/features/registry/admin-actions");

async function redirectOf(fn: () => Promise<void>): Promise<URL> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof Redirect) return new URL(e.url, "http://x");
    throw e;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  limit = { ok: true };
  asAdmin = true;
  rpc.mockResolvedValue({ data: null, error: null });
});

describe("submitOrganizationRequest", () => {
  const form = (over: Record<string, string | undefined> = {}) =>
    makeFormData({ name: "Fictional Community Clinic", kind: "clinic_or_pharmacy", website: "https://clinic.example", ...over });

  it("checks the member first, then sends only a name, a kind and a website", async () => {
    const url = await redirectOf(() => member.submitOrganizationRequest(form({ requester_id: OTHER, status: "created", p_requester: OTHER })));
    expect(order[0]).toBe("requireMember");
    expect(rpc).toHaveBeenCalledWith("submit_organization_request", {
      p_name: "Fictional Community Clinic",
      p_kind: "clinic_or_pharmacy",
      p_website: "https://clinic.example",
    });
    expect(url.pathname).toBe("/verification/organization");
    expect(url.searchParams.get("notice")).toMatch(/waiting for review/);
  });

  it("answers in French when asked, and treats the website as optional", async () => {
    const url = await redirectOf(() => member.submitOrganizationRequest(form({ lang: "fr", website: "" })));
    expect(rpc).toHaveBeenCalledWith("submit_organization_request", expect.objectContaining({ p_website: null }));
    expect(url.searchParams.get("lang")).toBe("fr");
    expect(url.searchParams.get("notice")).toMatch(/en attente d'examen/);
  });

  it("refuses bad input before the database is asked", async () => {
    for (const over of [
      { name: "ab" },
      { name: "Contact jane@example.com" },
      { name: "See https://evil.example" },
      { kind: "spaceport" },
      { kind: "" },
      { website: "http://plain.example" },
      { website: "https://user:pw@clinic.example" },
      { website: "https://clinic.example/?token=abc" },
    ]) {
      const url = await redirectOf(() => member.submitOrganizationRequest(form(over)));
      expect(url.searchParams.get("error"), JSON.stringify(over)).toMatch(/check the form/i);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stops at the rate limit without calling the database", async () => {
    limit = { ok: false, message: "Slow down." };
    const url = await redirectOf(() => member.submitOrganizationRequest(form()));
    expect(url.searchParams.get("error")).toBe("Slow down.");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows the database's own sentence for a limit, and a generic one for anything unexpected", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "You have sent several suggestions today. Please try again tomorrow." } });
    expect((await redirectOf(() => member.submitOrganizationRequest(form()))).searchParams.get("error")).toMatch(/several suggestions today/);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: 'relation "organization_requests" does not exist' } });
    expect((await redirectOf(() => member.submitOrganizationRequest(form()))).searchParams.get("error")).toBe("Something went wrong. Please try again.");
  });
});

describe("withdrawOrganizationRequest", () => {
  it("passes only the request id; the member comes from the session", async () => {
    const url = await redirectOf(() => member.withdrawOrganizationRequest(makeFormData({ requestId: REQ, requester_id: OTHER })));
    expect(order[0]).toBe("requireMember");
    expect(rpc).toHaveBeenCalledWith("withdraw_organization_request", { p_request: REQ });
    expect(url.searchParams.get("notice")).toMatch(/withdrawn/i);
  });

  it("refuses an id that is not a uuid", async () => {
    const url = await redirectOf(() => member.withdrawOrganizationRequest(makeFormData({ requestId: "1 or 1=1" })));
    expect(url.searchParams.get("error")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("steward actions", () => {
  it("every one asks for an administrator first and never reaches the database for anyone else", async () => {
    asAdmin = false;
    const calls: Array<() => Promise<void>> = [
      () => admin.resolveRequest(makeFormData({ action: "create", requestId: REQ })),
      () => admin.addSource(makeFormData({ publisher: "Pub", url: "https://a.example/x", fact: "A fact worth stating" })),
      () => admin.addOrganization(makeFormData({ kind: "employer", name: "Org" })),
      () => admin.editOrganization(makeFormData({ org: ORG, name: "Org" })),
      () => admin.addDomain(makeFormData({ org: ORG, hostname: "a.example", purpose: "school_email" })),
      () => admin.setDomainShared(makeFormData({ domainId: ORG, shared: "true" })),
      () => admin.addSite(makeFormData({ org: ORG, name: "Campus", kind: "campus" })),
      () => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "confirm", sourceId: SRC })),
      () => admin.linkMethodSource(makeFormData({ institutionId: ORG, sourceId: SRC, method: "REGISTRAR_CONFIRMATION" })),
    ];
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(NotFound);
    expect(order.filter((o) => o !== "requireAdmin")).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("resolves a suggestion with exactly the arguments the function expects", async () => {
    let url = await redirectOf(() => admin.resolveRequest(makeFormData({ action: "merge", requestId: REQ, organizationId: ORG, applyToSameName: "on" })));
    expect(rpc).toHaveBeenLastCalledWith("resolve_organization_request", {
      p_request: REQ, p_action: "merge", p_organization: ORG, p_reason: null, p_apply_to_same_name: true,
    });
    expect(url.searchParams.get("notice")).toMatch(/Merged/);
    await redirectOf(() => admin.resolveRequest(makeFormData({ action: "decline", requestId: REQ, reason: "out_of_scope" })));
    expect(rpc).toHaveBeenLastCalledWith("resolve_organization_request", {
      p_request: REQ, p_action: "decline", p_organization: null, p_reason: "out_of_scope", p_apply_to_same_name: false,
    });
    url = await redirectOf(() => admin.resolveRequest(makeFormData({ action: "create", requestId: REQ })));
    expect(url.searchParams.get("notice")).toMatch(/unconfirmed/);
  });

  it("refuses an unknown decline reason, a merge without a target and an unknown action", async () => {
    for (const fields of [
      { action: "decline", requestId: REQ, reason: "because" },
      { action: "decline", requestId: REQ },
      { action: "merge", requestId: REQ },
      { action: "approve", requestId: REQ },
      { action: "create", requestId: "nope" },
    ]) {
      const url = await redirectOf(() => admin.resolveRequest(makeFormData(fields)));
      expect(url.searchParams.get("error"), JSON.stringify(fields)).toBeTruthy();
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never lets a form add a source with a secret in its address, or an address that is not https", async () => {
    for (const url of ["http://a.example/x", "https://a.example/x?token=abc", "https://u:p@a.example/x", "https://a.example/x#frag", "javascript:alert(1)"]) {
      const out = await redirectOf(() => admin.addSource(makeFormData({ publisher: "Pub", url, fact: "A fact worth stating" })));
      expect(out.searchParams.get("error"), url).toBeTruthy();
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends a host exactly as typed and lets the database normalize it", async () => {
    await redirectOf(() =>
      admin.addDomain(makeFormData({ org: ORG, hostname: "KEYSTONE.EXAMPLE", purpose: "school_email", populations: ["student", "staff"], note: "From the IT page" })),
    );
    expect(rpc).toHaveBeenCalledWith("registry_add_domain", {
      p_organization: ORG, p_hostname: "KEYSTONE.EXAMPLE", p_purpose: "school_email", p_populations: ["student", "staff"], p_note: "From the IT page",
    });
    for (const populations of [["hacker"], ["student", "root"]]) {
      const out = await redirectOf(() => admin.addDomain(makeFormData({ org: ORG, hostname: "a.example", purpose: "school_email", populations })));
      expect(out.searchParams.get("error")).toBeTruthy();
    }
  });

  it("reviews with a source and a bounded number of days, returning to the tab it came from", async () => {
    const url = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "renew", sourceId: SRC, days: "90", tab: "due", org: ORG })));
    expect(rpc).toHaveBeenCalledWith("registry_review", { p_entity: "domain", p_id: ORG, p_outcome: "renew", p_source: SRC, p_days: 90 });
    expect(url.searchParams.get("tab")).toBe("due");
    for (const days of ["29", "366", "x"]) {
      const out = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "domain", id: ORG, outcome: "renew", sourceId: SRC, days })));
      expect(out.searchParams.get("error")).toBeTruthy();
    }
    const bad = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "planet", id: ORG, outcome: "confirm" })));
    expect(bad.searchParams.get("error")).toBeTruthy();
  });

  it("shows the database's refusal in plain words, and nothing technical", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "Choose a confirmed source that is not overdue for review." } });
    const url = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "organization", id: ORG, outcome: "confirm", sourceId: SRC })));
    expect(url.searchParams.get("error")).toBe("Choose a confirmed source that is not overdue for review.");
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "Not allowed" } });
    const denied = await redirectOf(() => admin.reviewEntry(makeFormData({ entity: "organization", id: ORG, outcome: "deactivate" })));
    expect(denied.searchParams.get("error")).toBe("You are not allowed to do that.");
  });

  it("links a method to a source only with a well-formed method name", async () => {
    await redirectOf(() => admin.linkMethodSource(makeFormData({ institutionId: ORG, sourceId: SRC, method: "REGISTRAR_CONFIRMATION" })));
    expect(rpc).toHaveBeenCalledWith("registry_link_method_source", { p_institution: ORG, p_method: "REGISTRAR_CONFIRMATION", p_source: SRC });
    rpc.mockClear();
    const out = await redirectOf(() => admin.linkMethodSource(makeFormData({ institutionId: ORG, sourceId: SRC, method: "x'; drop table" })));
    expect(out.searchParams.get("error")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });
});
