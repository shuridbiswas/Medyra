// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const rpc = vi.fn();
const sendToMember = vi.fn();
let anonClient: { rpc: typeof rpc } | null = { rpc };

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "https://p.supabase.co", key: "pk" }) }));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => anonClient }));
vi.mock("@/lib/email/send", () => ({ sendToMember: (...a: unknown[]) => sendToMember(...a) }));
vi.mock("@/lib/email/templates", () => ({ twoFactorCodeEmail: (a: unknown) => a }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ ok: true, enforced: false }) }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: () => {} }));

const { authenticateBearer, startStepUp, confirmStepUp } = await import("@/features/security/native-step-up");
const { codeDigestHex } = await import("@/lib/auth/two-factor");

const SECRET = "s".repeat(40);
const WRITER = "w".repeat(40);
const USER = { id: "user-1", email: "alice@example.com", user_metadata: { first_name: "Alice" } };
const SESSION = "session-abcdefgh";

/** A token with the shape Supabase issues; only its middle segment is ever read here. */
function token(claims: object): string {
  const body = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return `header.${body}.signature`;
}
const request = (auth?: string) =>
  new Request("https://medyra.ca/api/auth/step-up/start", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("TWO_FACTOR_SECRET", SECRET);
  vi.stubEnv("RESEND_API_KEY", "re_x");
  vi.stubEnv("EMAIL_FROM", "hello@medyra.ca");
  vi.stubEnv("VERIFICATION_WRITER_KEY", WRITER);
  anonClient = { rpc };
  getUser.mockResolvedValue({ data: { user: USER }, error: null });
  rpc.mockResolvedValue({ data: "ok", error: null });
  sendToMember.mockResolvedValue({ status: "sent" });
});

describe("authenticateBearer", () => {
  it("takes the member and the session from the token, never from the request", async () => {
    const caller = await authenticateBearer(request(`Bearer ${token({ session_id: SESSION })}`));
    expect(caller).toMatchObject({ sessionId: SESSION });
    expect(caller?.user.id).toBe("user-1");
    // Supabase is what decides the token is genuine.
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it("refuses a missing or malformed header", async () => {
    expect(await authenticateBearer(request())).toBeNull();
    expect(await authenticateBearer(request("Basic abc"))).toBeNull();
    expect(await authenticateBearer(request("Bearer "))).toBeNull();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("refuses a token Supabase does not accept", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "bad jwt" } });
    expect(await authenticateBearer(request(`Bearer ${token({ session_id: SESSION })}`))).toBeNull();
  });

  it("refuses a valid token with no usable session id", async () => {
    expect(await authenticateBearer(request(`Bearer ${token({})}`))).toBeNull();
    expect(await authenticateBearer(request(`Bearer ${token({ session_id: "short" })}`))).toBeNull();
    expect(await authenticateBearer(request("Bearer not.a.jwt"))).toBeNull();
  });
});

describe("starting a step-up", () => {
  it("stores the challenge before sending, and never returns the code", async () => {
    const result = await startStepUp(USER as never, SESSION);
    expect(result).toMatchObject({ ok: true, sentTo: "a•••e@example.com" });
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args] = rpc.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe("member_step_up_start");
    expect(args.p_user).toBe("user-1");
    expect(args.p_session).toBe(SESSION);
    expect(args.p_code_hash).toMatch(/^[0-9a-f]{64}$/);
    // The limits live in the database, so the challenge is written before any mail goes out.
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(sendToMember.mock.invocationCallOrder[0]);
    expect(JSON.stringify(result)).not.toContain(args.p_code_hash);
  });

  it("passes the database's own refusals on in plain words", async () => {
    rpc.mockResolvedValueOnce({ data: "cooldown", error: null });
    expect(await startStepUp(USER as never, SESSION)).toMatchObject({ ok: false });
    rpc.mockResolvedValueOnce({ data: "too_many", error: null });
    expect(await startStepUp(USER as never, SESSION)).toMatchObject({ ok: false });
    expect(sendToMember).not.toHaveBeenCalled();
  });

  it("does nothing when the step or the writer key is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await startStepUp(USER as never, SESSION)).toMatchObject({ ok: false });
    vi.stubEnv("RESEND_API_KEY", "re_x");
    vi.stubEnv("VERIFICATION_WRITER_KEY", "");
    expect(await startStepUp(USER as never, SESSION)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("says so when the email does not go out", async () => {
    sendToMember.mockResolvedValue({ status: "failed" });
    expect(await startStepUp(USER as never, SESSION)).toMatchObject({ ok: false });
  });
});

describe("confirming a step-up", () => {
  it("sends the digest of what was typed, never the code", async () => {
    expect(await confirmStepUp(USER as never, SESSION, "123456")).toEqual({ ok: true });
    const [name, args] = rpc.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe("member_step_up_confirm");
    expect(args.p_code_hash).toBe(codeDigestHex("user-1", SESSION, "123456"));
    expect(JSON.stringify(args)).not.toContain("123456");
  });

  it("rejects anything that is not six digits without asking the database", async () => {
    for (const code of ["", "12345", "1234567", "12345a", " 12345 "]) {
      expect(await confirmStepUp(USER as never, SESSION, code)).toMatchObject({ ok: false });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("turns each database answer into one sentence for the member", async () => {
    for (const answer of ["wrong", "expired", "too_many", "something else"]) {
      rpc.mockResolvedValueOnce({ data: answer, error: null });
      const result = await confirmStepUp(USER as never, SESSION, "123456");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
    }
  });
});

describe("the keyed digest", () => {
  it("is hex, and differs from the cookie digest for the same code", async () => {
    const { codeDigest } = await import("@/lib/auth/two-factor");
    const hex = codeDigestHex("user-1", SESSION, "123456");
    expect(hex).toMatch(/^[0-9a-f]{64}$/);
    expect(hex).not.toBe(codeDigest("user-1", SESSION, "123456"));
  });

  it("changes with the member, the session and the code", async () => {
    const base = codeDigestHex("user-1", SESSION, "123456");
    expect(codeDigestHex("user-2", SESSION, "123456")).not.toBe(base);
    expect(codeDigestHex("user-1", "session-87654321", "123456")).not.toBe(base);
    expect(codeDigestHex("user-1", SESSION, "123457")).not.toBe(base);
  });
});
