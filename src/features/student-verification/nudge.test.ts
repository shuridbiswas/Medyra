// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "11111111-1111-4111-8111-111111111111";

const rpc = vi.fn();
let requests: { data: unknown; error: unknown } = { data: [], error: null };
const filters: unknown[][] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/monitoring/report", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    from: () => {
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return chain;
        },
        in: () => chain,
        order: () => chain,
        then: (done: (r: unknown) => unknown) => Promise.resolve(requests).then(done),
      };
      return chain;
    },
  }),
}));

const { getVerificationNudge } = await import("@/features/student-verification/nudge");

const student = { id: ME, member_type: "undergraduate_student", career_stage: "student" };
const open = (...statuses: string[]) => ({ data: statuses.map((status, i) => ({ id: `r${i}`, status })), error: null });

beforeEach(() => {
  vi.clearAllMocks();
  filters.length = 0;
  requests = { data: [], error: null };
  rpc.mockResolvedValue({ data: [], error: null });
});

describe("who is reminded to verify", () => {
  it("reminds an unverified student, asking only about that member", async () => {
    expect(await getVerificationNudge(student)).toEqual({ kind: "unverified" });
    expect(rpc).toHaveBeenCalledWith("verified_badges", { p_users: [ME] });
    expect(filters).toContainEqual(["user_id", ME]);
    expect(await getVerificationNudge({ id: ME, member_type: "graduate_student", career_stage: null })).toEqual({ kind: "unverified" });
    expect(await getVerificationNudge({ id: ME, member_type: null, career_stage: "student" })).toEqual({ kind: "unverified" });
  });

  it("stays silent for a verified student", async () => {
    rpc.mockResolvedValue({ data: [{ user_id: ME }], error: null });
    expect(await getVerificationNudge(student)).toBeNull();
  });

  it("stays silent for members who are not students, since they have no way to verify", async () => {
    expect(await getVerificationNudge({ id: ME, member_type: "healthcare_professional", career_stage: "mid_career" })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never tells someone they are unverified when it could not check", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000" } });
    expect(await getVerificationNudge(student)).toBeNull();
    rpc.mockResolvedValue({ data: [], error: null });
    requests = { data: null, error: { code: "XX000" } };
    expect(await getVerificationNudge(student)).toBeNull();
    rpc.mockRejectedValue(new Error("down"));
    expect(await getVerificationNudge(student)).toBeNull();
  });

  it("follows where an open request stands", async () => {
    requests = open("AWAITING_EVIDENCE");
    expect(await getVerificationNudge(student)).toEqual({ kind: "unfinished", requestId: "r0" });
    requests = open("UNDER_REVIEW");
    expect(await getVerificationNudge(student)).toEqual({ kind: "waiting" });
    requests = open("DRAFT", "SUBMITTED");
    expect(await getVerificationNudge(student)).toEqual({ kind: "waiting" });
    requests = open("SUBMITTED", "MORE_INFORMATION_REQUIRED");
    expect(await getVerificationNudge(student)).toEqual({ kind: "more_info", requestId: "r1" });
  });
});
