// @vitest-environment node
//
// "Don't ask again on this device for 30 days": who gets it, what ends it, what never counts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SESSION = "33333333-3333-4333-8333-333333333333";
const DAY = 24 * 60 * 60 * 1000;

const jar = new Map<string, string>();
const markVerified = vi.fn(async (...args: unknown[]) => void args);
let role: string | null;
let resetId: number | null; // newest row in trusted_device_resets, if any
let readFails: boolean;
let inserts: unknown[];

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("@/lib/monitoring/report", () => ({ reportError: () => {} }));

const real = await vi.importActual<typeof import("@/lib/auth/two-factor")>("@/lib/auth/two-factor");
vi.mock("@/lib/auth/two-factor", async (original) => ({
  ...(await original<typeof import("@/lib/auth/two-factor")>()),
  isTwoFactorConfigured: () => true,
  markVerified: (...a: unknown[]) => markVerified(...a),
}));
void real;

const client = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: role ? { role } : null, error: readFails ? { message: "x" } : null }),
        order: () => ({
          limit: async () => ({
            data: resetId === null ? [] : [{ id: resetId }],
            error: readFails ? { message: "x" } : null,
          }),
        }),
      }),
    }),
    insert: async (row: unknown) => (inserts.push([table, row]), { error: null }),
  }),
  auth: { getClaims: async () => ({ data: { claims: { session_id: SESSION } }, error: null }) },
} as never;

const trust = await import("@/lib/auth/trusted-device");

beforeEach(() => {
  vi.stubEnv("TWO_FACTOR_SECRET", "x".repeat(40));
  vi.useRealTimers();
  jar.clear();
  markVerified.mockClear();
  role = null;
  resetId = null;
  readFails = false;
  inserts = [];
});

describe("trusting a device", () => {
  it("lets a member skip the code at the next sign-in, until the trust ends", async () => {
    const until = await trust.trustDevice(client, ME);
    expect(until).toBeGreaterThan(Date.now() + 29 * DAY);
    await trust.applyTrustedDevice(client, ME);
    expect(markVerified).toHaveBeenCalledWith(ME, SESSION, until);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31 * DAY);
    markVerified.mockClear();
    await trust.applyTrustedDevice(client, ME);
    expect(markVerified).not.toHaveBeenCalled();
  });

  it("is ended by a newer reset, on every device", async () => {
    resetId = 4;
    await trust.trustDevice(client, ME);
    resetId = 5;
    await trust.applyTrustedDevice(client, ME);
    expect(markVerified).not.toHaveBeenCalled();
  });

  it("never applies to administrators, and cannot be unreadable", async () => {
    role = "admin";
    expect(await trust.canTrustDevice(client, ME)).toBe(false);
    expect(await trust.trustDevice(client, ME)).toBeNull();
    expect(jar.size).toBe(0);

    role = null;
    readFails = true; // for example before the database change is applied
    expect(await trust.canTrustDevice(client, ME)).toBe(false);
    readFails = false;
    await trust.trustDevice(client, ME);
    role = "admin";
    await trust.applyTrustedDevice(client, ME);
    expect(markVerified).not.toHaveBeenCalled();
  });

  it("rejects a cookie that was edited or belongs to another member", async () => {
    await trust.trustDevice(client, ME);
    const mine = jar.get(trust.trustCookie(ME))!;
    jar.set(trust.trustCookie(ME), `${mine.split(".")[0]}.forged`);
    await trust.applyTrustedDevice(client, ME);
    jar.set(trust.trustCookie(OTHER), mine); // someone else's cookie moved to another account
    await trust.applyTrustedDevice(client, OTHER);
    expect(markVerified).not.toHaveBeenCalled();
  });

  it("forgets every device by adding a reset, and drops this device's cookie", async () => {
    await trust.trustDevice(client, ME);
    await trust.forgetTrustedDevices(client, ME);
    expect(inserts).toEqual([["trusted_device_resets", { user_id: ME }]]);
    expect(jar.has(trust.trustCookie(ME))).toBe(false);
  });
});
