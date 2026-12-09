// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Nudge } from "@/features/student-verification/nudge";

const ME = "11111111-1111-4111-8111-111111111111";
let user: { id: string } | null;
let admin: boolean;
let apps: string[];
let configured: boolean;
let mode: "required" | "off";
let nudge: Nudge | null;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getUser: async () => user,
  getProfile: async () => ({ id: ME, member_type: "undergraduate_student", career_stage: null }),
  isAdmin: async () => admin,
}));
vi.mock("@/lib/auth/mfa", () => ({ mfaMode: () => mode }));
vi.mock("@/lib/auth/two-factor", () => ({ isTwoFactorConfigured: () => configured }));
vi.mock("@/lib/auth/sign-in-app", () => ({ signInApps: () => apps }));
vi.mock("@/features/student-verification/nudge", () => ({ getVerificationNudge: async () => nudge }));

const { getSetupState, setupItems } = await import("@/features/setup/state");
const { SetupBanner, WithSetup } = await import("@/features/setup/components/setup-slots");

beforeEach(() => {
  user = { id: ME };
  admin = false;
  apps = [];
  configured = true;
  mode = "required";
  nudge = { kind: "unverified" };
});

// getSetupState is cached per request in the app; in tests each call is its own request.
const state = () => getSetupState(ME);

describe("what a member still has to do", () => {
  it("asks for an authenticator app and, for an unverified student, verification", async () => {
    const s = await state();
    expect(s.authenticator).toEqual({ href: "/settings/authenticator" });
    expect(setupItems(s).map((i) => [i.key, i.href])).toEqual([
      ["authenticator", "/settings/authenticator"],
      ["verification", "/verification/student"],
    ]);
  });

  it("sends an administrator to the administrator's screen", async () => {
    admin = true;
    expect((await getSetupState(ME)).authenticator).toEqual({ href: "/admin/security" });
  });

  it("asks for nothing that is done or cannot be done", async () => {
    apps = ["app-1"];
    nudge = null;
    expect(setupItems(await getSetupState(ME))).toEqual([]);
    apps = [];
    configured = false; // no email codes, so no safe way to add an app
    expect((await getSetupState(ME)).authenticator).toBeNull();
    configured = true;
    mode = "off";
    expect((await getSetupState(ME)).authenticator).toBeNull();
  });

  it("does not highlight a verification that is only waiting for review", async () => {
    nudge = { kind: "waiting" };
    apps = ["app-1"];
    const s = await getSetupState(ME);
    expect(s.verification).not.toBeNull();
    expect(setupItems(s)).toEqual([]);
  });

  it("shows nothing for someone else's id or when no one is signed in", async () => {
    expect(await getSetupState("someone-else")).toEqual({ authenticator: null, verification: null });
    user = null;
    expect(await getSetupState(ME)).toEqual({ authenticator: null, verification: null });
  });
});

describe("the top banner and menu entries", () => {
  it("shows both reminders, each with its own button", async () => {
    const html = renderToStaticMarkup(await SetupBanner({ memberId: ME }));
    expect(html).toContain("Set up authenticator");
    expect(html).toContain('href="/settings/authenticator"');
    expect(html).toContain("You are not verified yet");
    expect(html).toContain('href="/verification/student"');
  });

  it("renders nothing when everything is done", async () => {
    apps = ["app-1"];
    nudge = null;
    expect(await SetupBanner({ memberId: ME })).toBeNull();
  });

  it("hands the menu its entries", async () => {
    const seen: string[] = [];
    await WithSetup({ memberId: ME, children: (items) => (seen.push(...items.map((i) => i.key)), null) });
    expect(seen).toEqual(["authenticator", "verification"]);
  });
});
