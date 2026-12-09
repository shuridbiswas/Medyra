// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { CONSUMER_MAIL_HOSTS, ROLE_MAILBOXES, normalizeWorkAddress, workEmailProblem } = await import("@/features/work-email/rules");
const { generateWorkCode, isWorkEmailHashConfigured, workAddressHash, workCodeHash } = await import("@/features/work-email/crypto");
const { NOTICE, REFUSAL, t } = await import("@/features/work-email/content");
const { refusalToken } = await import("@/features/work-email/errors");
const { confirmSchema, removeSchema, startSchema } = await import("@/features/work-email/schemas");
const { workEmailCodeEmail } = await import("@/lib/email/templates");

describe("which addresses can be a work address", () => {
  it("accepts an ordinary personal address at an organization host", () => {
    expect(workEmailProblem("jane.doe@acme-health.example")).toBeNull();
    expect(workEmailProblem("j@acme-health.example")).toBeNull();
  });

  it("refuses every listed personal provider, whatever the capitalisation", () => {
    for (const host of CONSUMER_MAIL_HOSTS) {
      expect(workEmailProblem(`someone@${host}`), host).toBe("consumer");
      expect(workEmailProblem(`Someone@${host.toUpperCase()}`), host).toBe("consumer");
    }
    for (const host of ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "aol.com"]) {
      expect(CONSUMER_MAIL_HOSTS).toContain(host);
    }
  });

  it("refuses shared mailboxes, plus addresses and malformed text", () => {
    for (const local of ROLE_MAILBOXES) expect(workEmailProblem(`${local}@acme-health.example`), local).toBe("role");
    expect(workEmailProblem("no-reply@acme-health.example")).toBe("role");
    expect(workEmailProblem("noreply-billing@acme-health.example")).toBe("role");
    expect(workEmailProblem("jane+news@acme-health.example")).toBe("plus");
    for (const bad of ["", "jane", "jane@", "@acme.example", "a@@b.example", "a b@acme.example", "a@acme.example.", "a@localhost", "a@10.0.0.1"]) {
      expect(workEmailProblem(bad), bad).toBe("malformed");
    }
  });

  it("does not treat a name that merely contains a role word as a role mailbox", () => {
    expect(workEmailProblem("hrant@acme-health.example")).toBeNull();
    expect(workEmailProblem("jane.info@acme-health.example")).toBeNull();
  });

  it("normalizes to trimmed lower case", () => {
    expect(normalizeWorkAddress("  Jane.Doe@ACME-health.example \n")).toBe("jane.doe@acme-health.example");
  });
});

describe("digests and codes", () => {
  beforeEach(() => {
    vi.stubEnv("VERIFICATION_SECRET", "a-secret-for-tests-only-0123456789");
    vi.stubEnv("TWO_FACTOR_SECRET", "");
  });

  it("makes 8-digit codes with leading zeros kept, from a spread of values", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      const code = generateWorkCode();
      expect(code).toMatch(/^\d{8}$/);
      seen.add(code);
    }
    expect(seen.size).toBeGreaterThan(290);
  });

  it("hashes an address the same way whatever its case or padding, and differently per address", () => {
    expect(workAddressHash(" Jane@Acme-Health.example ")).toBe(workAddressHash("jane@acme-health.example"));
    expect(workAddressHash("jane@acme-health.example")).not.toBe(workAddressHash("june@acme-health.example"));
    expect(workAddressHash("jane@acme-health.example")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ties a code digest to the member, the organization and the code", () => {
    const base = workCodeHash("user-a", "org-a", "12345678");
    expect(workCodeHash("user-a", "org-a", "12345678")).toBe(base);
    expect(workCodeHash("user-b", "org-a", "12345678")).not.toBe(base);
    expect(workCodeHash("user-a", "org-b", "12345678")).not.toBe(base);
    expect(workCodeHash("user-a", "org-a", "12345679")).not.toBe(base);
  });

  it("keeps the two purposes apart: an address digest is never a code digest", () => {
    expect(workAddressHash("12345678")).not.toBe(workCodeHash("", "", "12345678"));
  });

  it("changes when the secret changes, and refuses to run without one", () => {
    const a = workAddressHash("jane@acme-health.example");
    vi.stubEnv("VERIFICATION_SECRET", "another-secret-for-tests-9876543210");
    expect(workAddressHash("jane@acme-health.example")).not.toBe(a);
    vi.stubEnv("VERIFICATION_SECRET", "");
    expect(isWorkEmailHashConfigured()).toBe(false);
    expect(() => workAddressHash("jane@acme-health.example")).toThrow("verification_secret_missing");
    vi.stubEnv("TWO_FACTOR_SECRET", "falls-back-to-this-one-0123456789");
    expect(isWorkEmailHashConfigured()).toBe(true);
  });
});

describe("input shapes", () => {
  const uuid = "44444444-4444-4444-8444-444444444444";
  it("accepts a uuid and an address, and an 8-digit code", () => {
    expect(startSchema.safeParse({ organizationId: uuid, email: " a@b.example " }).success).toBe(true);
    expect(confirmSchema.safeParse({ organizationId: uuid, code: "00000042" }).success).toBe(true);
    expect(removeSchema.safeParse({ confirmationId: uuid }).success).toBe(true);
  });
  it("refuses everything else", () => {
    expect(startSchema.safeParse({ organizationId: "x", email: "a@b.example" }).success).toBe(false);
    expect(startSchema.safeParse({ organizationId: uuid, email: "a".repeat(255) }).success).toBe(false);
    for (const code of ["1234567", "123456789", "1234567a", " 12345678", ""]) {
      expect(confirmSchema.safeParse({ organizationId: uuid, code }).success, code).toBe(false);
    }
    expect(removeSchema.safeParse({ confirmationId: "1 or 1=1" }).success).toBe(false);
  });
});

describe("wording", () => {
  const strings = (value: unknown): { en: string; fr: string }[] =>
    Object.values(value as Record<string, { en: string; fr: string }>);

  it("has English and French for every line, and they are not the same text", () => {
    for (const group of [t, REFUSAL, NOTICE]) {
      for (const [key, pair] of Object.entries(group)) {
        expect(pair.en.length, key).toBeGreaterThan(3);
        expect(pair.fr.length, key).toBeGreaterThan(3);
      }
    }
    for (const [key, pair] of Object.entries({ ...t, ...REFUSAL })) {
      if (["off", "unavailable"].includes(key)) continue;
      expect(pair.fr, key).not.toBe(pair.en);
    }
  });

  it("never claims employment, a job, verification or a badge", () => {
    const claims = /\b(verified|trusted|badge[ds]?|certified|proof of (employment|work))\b/i;
    for (const pair of [...strings(t), ...strings(REFUSAL), ...strings(NOTICE)]) {
      for (const text of [pair.en, pair.fr]) {
        // Lines may say what the step does NOT do ("does not verify", "ne vérifie pas"); they may not assert it.
        const withoutNegations = text.replace(/does not (verify|create)[^.]*\./gi, "").replace(/ne (vérifie|crée) pas[^.]*\./gi, "");
        expect(withoutNegations, text).not.toMatch(claims);
      }
    }
  });

  it("states plainly what the step proves and what it does not", () => {
    expect(t.proves.en).toMatch(/can read mail at that address/);
    expect(t.proves.en).toMatch(/does not verify that you work there/);
    expect(t.proves.fr).toMatch(/ne vérifie pas que vous y travaillez/);
    expect(t.proves.en).toMatch(/not shown to anyone/);
    expect(t.next.en).toMatch(/separate step that is not available yet/);
    expect(NOTICE.confirmed.en).toMatch(/does not verify your employment/);
  });

  it("covers every refusal the database can raise, and every word it can return", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261130000001_work_email.sql"), "utf8");
    const raised = [...sql.matchAll(/work_email:(?:%|([a-z_]+))/g)].map((m) => m[1]).filter(Boolean);
    const problems = [...sql.matchAll(/return '([a-z_]+)'; end if;/g)].map((m) => m[1]);
    const returned = [...sql.matchAll(/return '([a-z_]+)';/g)].map((m) => m[1]);
    for (const token of new Set([...raised, ...problems, ...returned])) {
      if (token === "ok") continue;
      expect(REFUSAL, `no wording for "${token}"`).toHaveProperty(token);
    }
  });

  it("maps a database error to its token, and anything else to a generic line", () => {
    expect(refusalToken({ code: "23514", message: "work_email:no_domain" })).toBe("no_domain");
    expect(refusalToken({ code: "23514", message: "work_email:something_new" })).toBe("generic");
    expect(refusalToken({ code: "42501", message: "Not allowed" })).toBe("unavailable");
    expect(refusalToken({ code: "XX000", message: 'violates constraint "wecf_hash_hex"' })).toBe("generic");
    expect(refusalToken(null)).toBe("generic");
  });
});

describe("the code email", () => {
  const mail = workEmailCodeEmail({ code: "12 34 56 78", minutes: 15, organization: "Acme <b>Health</b> & Co" });

  it("carries the code in English and French and says what it does not prove", () => {
    expect(mail.subject).toContain("12345678");
    expect(mail.text).toContain("12345678");
    expect(mail.html).toContain("Confirm your work email");
    expect(mail.html).toContain("Confirmez votre courriel de travail");
    expect(mail.text).toMatch(/does not verify your employment/);
    expect(mail.text).toMatch(/ne vérifie pas votre emploi/);
  });

  it("escapes the organization name and tracks nothing", () => {
    expect(mail.html).not.toContain("<b>Health</b>");
    expect(mail.html).toContain("&lt;b&gt;Health&lt;/b&gt;");
    expect(mail.html).not.toMatch(/<img|<script|<link|tracking|utm_/i);
  });
});
