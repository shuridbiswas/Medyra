// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
let client: { rpc: typeof rpc } | null = { rpc };
const report = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => client }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: (...a: unknown[]) => report(...a) }));

const { recordReviewerStepUp } = await import("@/features/verification/server/reviewer-stepup");
const KEY = "k".repeat(40);

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  client = { rpc };
  rpc.mockResolvedValue({ data: true, error: null });
});

describe("recordReviewerStepUp", () => {
  it("sends the key, the user and the session to the database", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    await recordReviewerStepUp("user-1", "session-12345678");
    expect(rpc).toHaveBeenCalledWith("record_reviewer_stepup", { p_secret: KEY, p_user: "user-1", p_session: "session-12345678" });
  });

  it("does nothing when the writer key is missing or too short", async () => {
    await recordReviewerStepUp("user-1", "session-12345678");
    vi.stubEnv("VERIFICATION_WRITER_KEY", "short");
    await recordReviewerStepUp("user-1", "session-12345678");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does nothing without a client, a user or a session", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    client = null;
    await recordReviewerStepUp("user-1", "session-12345678");
    client = { rpc };
    await recordReviewerStepUp("", "session-12345678");
    await recordReviewerStepUp("user-1", "");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never throws, and reports a failure without the key", async () => {
    vi.stubEnv("VERIFICATION_WRITER_KEY", KEY);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "nope" } });
    await expect(recordReviewerStepUp("user-1", "session-12345678")).resolves.toBeUndefined();
    rpc.mockRejectedValueOnce(new Error("network"));
    await expect(recordReviewerStepUp("user-1", "session-12345678")).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(report.mock.calls)).not.toContain(KEY);
  });
});
