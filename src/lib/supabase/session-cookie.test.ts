import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applySessionPolicy, supabaseCookieOptions } from "@/lib/supabase/session-cookie";

describe("Supabase auth cookie options (audit F-05)", () => {
  it("marks the session cookies Secure in production only", () => {
    expect(supabaseCookieOptions("production").secure).toBe(true);
    expect(supabaseCookieOptions("development").secure).toBe(false);
    expect(supabaseCookieOptions("test").secure).toBe(false);
    expect(supabaseCookieOptions(undefined).secure).toBe(false);
  });

  it("is passed by every place that creates a Supabase client", () => {
    for (const file of ["server.ts", "proxy.ts", "client.ts"]) {
      const source = readFileSync(path.join(import.meta.dirname, file), "utf8");
      expect(source, file).toMatch(/cookieOptions: supabaseCookieOptions\(\)/);
    }
  });

  it("the keep-me-signed-in policy keeps Secure while dropping the expiry", () => {
    const options = { path: "/", sameSite: "lax" as const, secure: true, maxAge: 400 * 24 * 3600 };
    expect(applySessionPolicy(options, true)).toEqual({ path: "/", sameSite: "lax", secure: true });
    expect(applySessionPolicy(options, false)).toEqual(options);
    // A deletion (maxAge 0) is never turned into a session cookie.
    expect(applySessionPolicy({ ...options, maxAge: 0 }, true).maxAge).toBe(0);
  });
});
