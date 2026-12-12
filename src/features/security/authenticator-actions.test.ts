// @vitest-environment node
//
// The administrator's authenticator-app actions, against a recording stand-in for Supabase Auth.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectMock, redirectOf } from "@/test/mocks";

const OLD = "33333333-3333-4333-8333-333333333333";
const NEW = "44444444-4444-4444-8444-444444444444";
type Factor = { id: string; factor_type: string; status: "verified" | "unverified" };
let factors: Factor[];
let calls: [string, unknown][];
let verifyError: { code?: string } | null;
let rpcError: { message: string } | null;
let required: boolean;
let allowed: boolean;
let secondStep: boolean;
let linkError: { code?: string } | null;
const record = (name: string, args: unknown) => void calls.push([name, args]);

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));
vi.mock("@/lib/monitoring/report", () => ({ reportError: () => {} }));
vi.mock("@/lib/auth/sign-in-app", () => ({
  SIGN_IN_APPS_KEY: "signin_apps",
  withSignInApp: (_user: unknown, id: string) => [`link:${id}`],
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: async () => (allowed ? { ok: true } : { ok: false, message: "Too many attempts." }),
}));
vi.mock("@/lib/auth/mfa", () => ({ mfaMode: () => "required" }));
vi.mock("@/lib/auth/two-factor", () => ({ isTwoFactorConfigured: () => true }));
vi.mock("@/lib/auth/session", () => ({
  requireMember: async () => {
    record("requireMember", null);
    return { user: { id: "admin" } };
  },
  requireAdmin: async () => {
    record("requireAdmin", null);
    return { user: { id: "admin" } };
  },
  getTwoFactorState: async () => ({ configured: true, verified: secondStep }),
  getReviewerSecurity: async () => ({ available: true, required, confirmed: true }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => (record(name, args), { error: rpcError }),
    auth: {
      getUser: async () => ({ data: { user: { id: "admin" } } }),
      updateUser: async (args: unknown) => (record("updateUser", args), { error: linkError }),
      mfa: {
        listFactors: async () => ({
          data: { all: factors, totp: factors.filter((f) => f.status === "verified") },
          error: null,
        }),
        enroll: async (args: unknown) => (
          record("enroll", args), { data: { id: NEW, totp: { qr_code: "data:qr", secret: "SETUPKEY" } }, error: null }
        ),
        unenroll: async (args: unknown) => (record("unenroll", args), { error: null }),
        challengeAndVerify: async (args: unknown) => (record("verify", args), { error: verifyError }),
      },
    },
  }),
}));

const actions = await import("@/features/security/authenticator-actions");
const idle = { status: "idle" as const };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const did = (name: string) => calls.filter(([n]) => n === name).map(([, a]) => a);

beforeEach(() => {
  factors = [];
  calls = [];
  verifyError = null;
  rpcError = null;
  required = false;
  allowed = true;
  secondStep = true;
  linkError = null;
});

describe("setting up an app", () => {
  it("clears an unfinished setup and returns the square and key", async () => {
    factors = [{ id: OLD, factor_type: "totp", status: "unverified" }];
    expect(await actions.startAuthenticatorSetup()).toEqual({ ok: true, factorId: NEW, qr: "data:qr", secret: "SETUPKEY" });
    expect(did("unenroll")).toEqual([{ factorId: OLD }]);
    expect(calls[0][0]).toBe("requireMember");
  });

  it("does nothing past the rate limit", async () => {
    allowed = false;
    expect(await actions.startAuthenticatorSetup()).toMatchObject({ ok: false });
    expect(did("enroll")).toEqual([]);
  });
});

describe("who may use it", () => {
  it("needs a sign-in that already passed the second step, for every member", async () => {
    secondStep = false;
    expect(await redirectOf(() => actions.startAuthenticatorSetup())).toBe("/mfa/verify");
    expect(await redirectOf(() => actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "123456" })))).toBe("/mfa/verify");
    expect(await redirectOf(() => actions.removeAuthenticator(idle, form({ factorId: OLD })))).toBe("/mfa/verify");
    expect(did("enroll")).toEqual([]);
    expect(did("verify")).toEqual([]);
    expect(did("unenroll")).toEqual([]);
  });

  it("keeps the review requirement for administrators only", async () => {
    await redirectOf(() => actions.setReviewerRequirement(idle, form({ required: "off" })));
    expect(did("requireAdmin")).toHaveLength(1);
  });

  it("returns to the screen the form came from, and to no other address", async () => {
    const back = (from: string) =>
      redirectOf(() => actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "123456", from })));
    expect(await back("admin")).toBe("/admin/security?done=confirmed");
    expect(await back("member")).toBe("/settings/authenticator?done=confirmed");
    expect(await back("https://elsewhere.example")).toBe("/settings/authenticator?done=confirmed");
  });
});

describe("entering a code", () => {
  it("checks it and returns to a safe address only", async () => {
    const to = (next: string) =>
      redirectOf(() => actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "123 456", next })));
    expect(await to("/admin/student-verifications")).toBe("/admin/student-verifications");
    expect(await to("https://elsewhere.example")).toBe("/settings/authenticator?done=confirmed");
    expect(did("verify")[0]).toEqual({ factorId: OLD, code: "123456" });
  });

  it("rejects a malformed code without asking Supabase, and reports a wrong one", async () => {
    expect(await actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "12" }))).toMatchObject({ status: "error" });
    expect(did("verify")).toEqual([]);
    verifyError = { code: "mfa_verification_failed" };
    expect(await actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "000000" }))).toMatchObject({
      status: "error",
      message: expect.stringContaining("did not work"),
    });
  });
});

describe("linking the app to sign-in", () => {
  const submit = () => actions.confirmAuthenticator(idle, form({ factorId: OLD, code: "123456" }));

  it("happens only after the code is accepted", async () => {
    verifyError = { code: "mfa_verification_failed" };
    await submit();
    expect(did("updateUser")).toEqual([]);
    verifyError = null;
    await redirectOf(submit);
    expect(did("updateUser")).toEqual([{ data: { signin_apps: [`link:${OLD}`] } }]);
  });

  it("does not undo the confirmation if it cannot be saved", async () => {
    linkError = { code: "unexpected_failure" };
    expect(await redirectOf(submit)).toBe("/settings/authenticator?done=confirmed");
  });
});

describe("removing an app", () => {
  it("keeps the only app while it is required", async () => {
    factors = [{ id: OLD, factor_type: "totp", status: "verified" }];
    required = true;
    expect(await actions.removeAuthenticator(idle, form({ factorId: OLD }))).toMatchObject({ status: "error" });
    expect(did("unenroll")).toEqual([]);
  });

  it("removes a spare, or the only one when nothing requires it", async () => {
    factors = [{ id: OLD, factor_type: "totp", status: "verified" }];
    expect(await redirectOf(() => actions.removeAuthenticator(idle, form({ factorId: OLD, from: "admin" })))).toBe("/admin/security?done=removed");
    expect(did("unenroll")).toEqual([{ factorId: OLD }]);
  });
});

describe("the requirement", () => {
  it("is not switched on without the acknowledgement", async () => {
    expect(await actions.setReviewerRequirement(idle, form({ required: "on" }))).toMatchObject({ status: "error" });
    expect(did("set_reviewer_mfa_required")).toEqual([]);
  });

  it("asks the database, which has the final say", async () => {
    expect(await redirectOf(() => actions.setReviewerRequirement(idle, form({ required: "on", acknowledge: "yes" })))).toBe(
      "/admin/security?done=required",
    );
    expect(did("set_reviewer_mfa_required")).toEqual([{ p_required: true }]);
    rpcError = { message: "Confirm with your authenticator app first." };
    expect(await actions.setReviewerRequirement(idle, form({ required: "off" }))).toMatchObject({ status: "error" });
  });
});

describe("requiring the second step of every client", () => {
  it("is not switched on without the acknowledgement", async () => {
    expect(await actions.setMemberStepUpRequirement(idle, form({ required: "on" }))).toMatchObject({ status: "error" });
    expect(did("set_member_mfa_required")).toEqual([]);
  });

  it("is for administrators only", async () => {
    await redirectOf(() => actions.setMemberStepUpRequirement(idle, form({ required: "off" })));
    expect(did("requireAdmin")).toHaveLength(1);
  });

  it("asks the database, which has the final say", async () => {
    expect(
      await redirectOf(() => actions.setMemberStepUpRequirement(idle, form({ required: "on", acknowledge: "yes" }))),
    ).toBe("/admin/security?done=members_required");
    expect(did("set_member_mfa_required")).toEqual([{ p_required: true }]);
  });

  it("passes the database's refusal on in words an administrator can act on", async () => {
    rpcError = { message: "Confirm this sign-in with a code first (sign out and in again if you just did)." };
    const state = await actions.setMemberStepUpRequirement(idle, form({ required: "on", acknowledge: "yes" }));
    expect(state).toMatchObject({ status: "error" });
    expect(state.message).toMatch(/confirm this sign-in/i);
  });

  it("can always be switched off", async () => {
    expect(await redirectOf(() => actions.setMemberStepUpRequirement(idle, form({ required: "off" })))).toBe(
      "/admin/security?done=members_not_required",
    );
    expect(did("set_member_mfa_required")).toEqual([{ p_required: false }]);
  });
});
