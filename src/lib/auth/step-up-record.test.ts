// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
let client: { rpc: typeof rpc } | null = { rpc };
const report = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => client }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: (...a: unknown[]) => report(...a) }));

const { recordMemberStepUp } = await import("@/lib/auth/step-up-record");
const KEY = "k".repeat(40);

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  client = { rpc };
  rpc.mockResolvedValue({ data: true, error: null });
});

describe("recordMemberStepUp", () => {
  it("sends the key, the user and the session to the database", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    await recordMemberStepUp("user-1", "session-12345678");
    expect(rpc).toHaveBeenCalledWith("record_member_stepup", {
      p_secret: KEY,
      p_user: "user-1",
      p_session: "session-12345678",
    });
  });

  it("does nothing when the writer key is missing or too short", async () => {
    await recordMemberStepUp("user-1", "session-12345678");
    vi.stubEnv("VERIFICATION_WRITER_KEY", "short");
    await recordMemberStepUp("user-1", "session-12345678");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does nothing without a client, a user or a session", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    client = null;
    await recordMemberStepUp("user-1", "session-12345678");
    client = { rpc };
    await recordMemberStepUp("", "session-12345678");
    await recordMemberStepUp("user-1", "");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never throws, so a failure here can never block a sign-in", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "nope" } });
    await expect(recordMemberStepUp("user-1", "session-12345678")).resolves.toBeUndefined();
    rpc.mockRejectedValueOnce(new Error("network"));
    await expect(recordMemberStepUp("user-1", "session-12345678")).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("keeps the writer key out of anything it reports", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "nope" } });
    await recordMemberStepUp("user-1", "session-12345678");
    expect(JSON.stringify(report.mock.calls)).not.toContain(KEY);
  });
});
