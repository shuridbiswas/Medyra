// @vitest-environment node
//
// An authenticator app replaces the emailed code only if this server linked it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Factor } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));

const { SIGN_IN_APPS_KEY, signInApps, withSignInApp } = await import("@/lib/auth/sign-in-app");
const { sign } = await import("@/lib/auth/two-factor");

const app = (id: string, status: "verified" | "unverified" = "verified") =>
  ({ id, factor_type: "totp", status }) as Factor;
const account = (id: string, factors: Factor[], links: unknown = undefined) => ({
  id,
  factors,
  user_metadata: { [SIGN_IN_APPS_KEY]: links },
});

beforeEach(() => vi.stubEnv("TWO_FACTOR_SECRET", "x".repeat(40)));

describe("signInApps", () => {
  it("accepts an app this server linked", () => {
    const links = withSignInApp(account("me", [app("a")]), "a");
    expect(signInApps(account("me", [app("a")], links))).toEqual(["a"]);
  });

  it("ignores an app that is only on the account", () => {
    expect(signInApps(account("me", [app("a")]))).toEqual([]);
    expect(signInApps(account("me", [app("a")], "a"))).toEqual([]);
  });

  it("ignores a forged, copied or reused link", () => {
    const mine = withSignInApp(account("me", [app("a")]), "a");
    const theirs = withSignInApp(account("other", [app("a")]), "a");
    const unsigned = `${mine[0].split(".")[0]}.forged`;
    expect(signInApps(account("me", [app("a")], [unsigned, ...theirs]))).toEqual([]);
    // A link names one app, so it does not carry over to an app added later.
    expect(signInApps(account("me", [app("b")], mine))).toEqual([]);
    expect(signInApps(account("me", [app("a")], [sign({ t: "v", u: "me", f: "a" })]))).toEqual([]);
  });

  it("ignores an unfinished setup, and anything once the secret changes", () => {
    const links = withSignInApp(account("me", [app("a")]), "a");
    expect(signInApps(account("me", [app("a", "unverified")], links))).toEqual([]);
    vi.stubEnv("TWO_FACTOR_SECRET", "y".repeat(40));
    expect(signInApps(account("me", [app("a")], links))).toEqual([]);
  });

  it("keeps a spare and drops links to removed apps", () => {
    const first = withSignInApp(account("me", [app("a")]), "a");
    const both = withSignInApp(account("me", [app("a"), app("b")], first), "b");
    expect(signInApps(account("me", [app("a"), app("b")], both))).toEqual(["a", "b"]);
    expect(withSignInApp(account("me", [app("b"), app("c")], both), "c")).toHaveLength(2);
  });
});
