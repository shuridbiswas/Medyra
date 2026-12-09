// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFormData } from "@/test/mocks";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ORG = "44444444-4444-4444-8444-444444444444";
const CONF = "66666666-6666-4666-8666-666666666666";
const KEY = "test-writer-key-0123456789-0123456789";

const order: string[] = [];
const memberRpc = vi.fn();
const anonRpc = vi.fn();
const send = vi.fn();
const report = vi.fn();
let limit: { ok: true } | { ok: false; message: string } = { ok: true };
let anonAvailable = true;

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
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => limit }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: (...a: unknown[]) => report(...a) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: (...a: unknown[]) => (order.push("member-rpc"), memberRpc(...a)) }),
}));
vi.mock("@/lib/supabase/anon", () => ({
  createAnonClient: () => (anonAvailable ? { rpc: (...a: unknown[]) => (order.push("anon-rpc"), anonRpc(...a)) } : null),
}));
vi.mock("@/lib/auth/session", () => ({
  requireMember: async () => {
    order.push("requireMember");
    return { user: { id: ME }, profile: { id: ME } };
  },
}));
vi.mock("@/lib/email/send", () => ({ sendToAddress: (...a: unknown[]) => (order.push("send"), send(...a)) }));

const actions = await import("@/features/work-email/actions");
const { workAddressHash, workCodeHash } = await import("@/features/work-email/crypto");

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
  vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
  vi.stubEnv("VERIFICATION_SECRET", "a-secret-for-tests-only-0123456789");
  order.length = 0;
  limit = { ok: true };
  anonAvailable = true;
  anonRpc.mockResolvedValue({ data: "challenge-id", error: null });
  memberRpc.mockImplementation(async (name: string) =>
    name === "work_email_organizations" ? { data: [{ id: ORG, name: "Acme", name_en: "Acme Health", name_fr: "Acme Santé", kind: "employer" }], error: null } : { data: null, error: null },
  );
  send.mockResolvedValue({ status: "sent", id: "m1" });
});

describe("sendWorkEmailCode", () => {
  const form = (over: Record<string, string | undefined> = {}) =>
    makeFormData({ organizationId: ORG, email: "Jane.Doe@Acme-Health.example", ...over });

  it("checks the member first, then asks the database through the writer key with the verified member's id", async () => {
    const url = await redirectOf(() => actions.sendWorkEmailCode(form({ userId: OTHER, p_user: OTHER })));
    expect(order[0]).toBe("requireMember");
    expect(anonRpc).toHaveBeenCalledTimes(1);
    const [name, args] = anonRpc.mock.calls[0] as [string, Record<string, string>];
    expect(name).toBe("work_email_start");
    expect(args.p_secret).toBe(KEY);
    expect(args.p_user).toBe(ME);
    expect(args.p_organization).toBe(ORG);
    expect(args.p_address).toBe("jane.doe@acme-health.example");
    expect(args.p_address_hash).toBe(workAddressHash("jane.doe@acme-health.example"));
    expect(args.p_address_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(args.p_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(url.pathname).toBe("/verification/work-email");
    expect(url.searchParams.get("org")).toBe(ORG);
    expect(url.searchParams.get("notice")).toMatch(/Code sent/);
  });

  it("emails an 8-digit code to the address, labelled with the organization the registry names, and puts neither in the URL", async () => {
    const url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(send).toHaveBeenCalledTimes(1);
    const [to, message, rateKey, category] = send.mock.calls[0] as [string, { subject: string; text: string }, string, string];
    expect(to).toBe("jane.doe@acme-health.example");
    expect(rateKey).toBe(ME);
    expect(category).toBe("security");
    const code = /code is (\d{8})\./.exec(message.text)?.[1];
    expect(code).toMatch(/^\d{8}$/);
    expect(message.subject).toContain(code!);
    // The hash the database got is the hash of exactly that code, for this member and organization.
    const args = anonRpc.mock.calls[0][1] as Record<string, string>;
    expect(args.p_code_hash).toBe(workCodeHash(ME, ORG, code!));
    expect(url.toString()).not.toContain(code!);
    expect(url.toString()).not.toMatch(/jane|acme-health\.example|@/i);
  });

  it("sends nothing and calls nothing for an address the rules already rule out", async () => {
    for (const [email, text] of [
      ["jane@gmail.com", /personal email provider/],
      ["hr@acme-health.example", /shared mailbox/],
      ["jane+x@acme-health.example", /without a \+/],
      ["not an address", /valid email/],
    ] as const) {
      anonRpc.mockClear();
      send.mockClear();
      const url = await redirectOf(() => actions.sendWorkEmailCode(form({ email })));
      expect(url.searchParams.get("error"), email).toMatch(text);
      expect(anonRpc).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    }
  });

  it("rejects a bad organization id and an empty address before any call", async () => {
    for (const over of [{ organizationId: "nope" }, { email: "" }, { organizationId: "" }]) {
      const url = await redirectOf(() => actions.sendWorkEmailCode(form(over)));
      expect(url.searchParams.get("error")).toBeTruthy();
    }
    expect(anonRpc).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("is off, with no database call and no email, when the writer key or the hashing secret is missing", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", "");
    let url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/not available/);
    vi.stubEnv("VERIFICATION_WRITER_KEY", "too-short");
    url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/not available/);
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    vi.stubEnv("VERIFICATION_SECRET", "");
    vi.stubEnv("TWO_FACTOR_SECRET", "");
    url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/not available/);
    anonAvailable = false;
    vi.stubEnv("VERIFICATION_SECRET", "a-secret-for-tests-only-0123456789");
    url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/not available/);
    expect(anonRpc).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["work_email:no_domain", /email domain is not confirmed with us yet/],
    ["work_email:cooldown", /wait a minute/],
    ["work_email:too_many", /Too many codes/],
    ["work_email:unavailable", /cannot be used for this account/],
    ["work_email:already", /already have a current confirmation/],
  ])("words the database refusal %s and sends no email", async (message, expected) => {
    anonRpc.mockResolvedValue({ data: null, error: { code: "23514", message } });
    const url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(expected);
    expect(send).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it("answers in French when asked", async () => {
    anonRpc.mockResolvedValue({ data: null, error: { code: "23514", message: "work_email:cooldown" } });
    const url = await redirectOf(() => actions.sendWorkEmailCode(form({ lang: "fr" })));
    expect(url.searchParams.get("lang")).toBe("fr");
    expect(url.searchParams.get("error")).toMatch(/patienter une minute/);
  });

  it("reports an unexpected database error without echoing it, and shows one generic line", async () => {
    anonRpc.mockResolvedValue({ data: null, error: { code: "XX000", message: 'relation "work_email_challenges" constraint wecf_hash_hex' } });
    const url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toBe("Something went wrong. Please try again.");
    expect(url.toString()).not.toMatch(/relation|constraint|wecf/);
    expect(report).toHaveBeenCalledWith("work_email.start", expect.anything());
    expect(send).not.toHaveBeenCalled();
  });

  it("says so when the email could not be sent", async () => {
    send.mockResolvedValue({ status: "failed", retryable: false });
    const url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/could not be sent/);
  });

  it("stops at the member's rate limit", async () => {
    limit = { ok: false, message: "Slow down." };
    const url = await redirectOf(() => actions.sendWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toBe("Slow down.");
    expect(anonRpc).not.toHaveBeenCalled();
  });
});

describe("confirmWorkEmailCode", () => {
  const form = (over: Record<string, string | undefined> = {}) => makeFormData({ organizationId: ORG, code: "12345678", ...over });

  it("sends only the digest of the code, for the verified member and the chosen organization", async () => {
    anonRpc.mockResolvedValue({ data: "ok", error: null });
    const url = await redirectOf(() => actions.confirmWorkEmailCode(form({ userId: OTHER })));
    expect(order[0]).toBe("requireMember");
    expect(anonRpc).toHaveBeenCalledWith("work_email_confirm", {
      p_secret: KEY,
      p_user: ME,
      p_organization: ORG,
      p_code_hash: workCodeHash(ME, ORG, "12345678"),
    });
    expect(JSON.stringify(anonRpc.mock.calls[0])).not.toContain('"12345678"');
    expect(url.searchParams.get("notice")).toMatch(/does not verify your employment/);
    expect(url.searchParams.get("error")).toBeNull();
  });

  it("accepts a code typed with spaces", async () => {
    anonRpc.mockResolvedValue({ data: "ok", error: null });
    await redirectOf(() => actions.confirmWorkEmailCode(form({ code: "1234 5678" })));
    expect((anonRpc.mock.calls[0][1] as Record<string, string>).p_code_hash).toBe(workCodeHash(ME, ORG, "12345678"));
  });

  it("rejects a code that is not exactly 8 digits before any call", async () => {
    for (const code of ["1234567", "123456789", "abcdefgh", "", "1234567a"]) {
      const url = await redirectOf(() => actions.confirmWorkEmailCode(form({ code })));
      expect(url.searchParams.get("error"), code).toMatch(/didn't match/);
    }
    expect(anonRpc).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", /didn't match/],
    ["expired", /has expired/],
    ["invalid", /no code waiting/],
    ["locked", /Too many wrong tries/],
    ["in_use", /already confirmed another account/],
    ["domain_changed", /no longer confirmed/],
  ])("words the answer %s", async (answer, expected) => {
    anonRpc.mockResolvedValue({ data: answer, error: null });
    const url = await redirectOf(() => actions.confirmWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(expected);
    expect(url.searchParams.get("notice")).toBeNull();
    expect(url.searchParams.get("org")).toBe(ORG);
  });

  it("treats an answer it does not know as a failure, never as a success", async () => {
    anonRpc.mockResolvedValue({ data: "surprise", error: null });
    const url = await redirectOf(() => actions.confirmWorkEmailCode(form()));
    expect(url.searchParams.get("notice")).toBeNull();
    expect(url.searchParams.get("error")).toBeTruthy();
  });

  it("is off when the writer key is missing", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", "");
    const url = await redirectOf(() => actions.confirmWorkEmailCode(form()));
    expect(url.searchParams.get("error")).toMatch(/not available/);
    expect(anonRpc).not.toHaveBeenCalled();
  });

  it("does not report a refusal it can word, and reports one it cannot", async () => {
    anonRpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Not allowed" } });
    await redirectOf(() => actions.confirmWorkEmailCode(form()));
    expect(report).not.toHaveBeenCalled();
    anonRpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    await redirectOf(() => actions.confirmWorkEmailCode(form()));
    expect(report).toHaveBeenCalledWith("work_email.confirm", expect.anything());
  });
});

describe("removeWorkEmail", () => {
  it("removes through the member's own session, never the writer key", async () => {
    const url = await redirectOf(() => actions.removeWorkEmail(makeFormData({ confirmationId: CONF })));
    expect(order[0]).toBe("requireMember");
    expect(memberRpc).toHaveBeenCalledWith("work_email_remove", { p_confirmation: CONF });
    expect(anonRpc).not.toHaveBeenCalled();
    expect(url.searchParams.get("notice")).toMatch(/removed/);
  });

  it("rejects an id that is not a uuid before any call", async () => {
    const url = await redirectOf(() => actions.removeWorkEmail(makeFormData({ confirmationId: "1; drop table" })));
    expect(url.searchParams.get("error")).toBeTruthy();
    expect(memberRpc).not.toHaveBeenCalled();
  });

  it("shows one generic line when the database refuses", async () => {
    memberRpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "That work email is not on your account." } });
    const url = await redirectOf(() => actions.removeWorkEmail(makeFormData({ confirmationId: CONF })));
    expect(url.searchParams.get("error")).toBe("Something went wrong. Please try again.");
  });
});
