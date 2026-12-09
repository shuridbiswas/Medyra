// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DECLINE_REASONS,
  DECLINE_REASON_LABEL,
  KIND_LABEL,
  MEMBER_STRINGS,
  ORGANIZATION_KINDS,
  REQUEST_STATUSES,
  REQUEST_STATUS_HELP,
  REQUEST_STATUS_LABEL,
} from "@/features/registry/content";

const migrations = path.resolve(import.meta.dirname, "../../../supabase/migrations");
const registrySql = readFileSync(path.join(migrations, "20261120000001_verification_registry.sql"), "utf8");
const requestSql = readFileSync(path.join(migrations, "20261120000002_missing_organization.sql"), "utf8");

/** The quoted words of the first `in ( ... )` list after a constraint name. */
function listAfter(sql: string, constraint: string): string[] {
  const start = sql.indexOf(constraint);
  expect(start, constraint).toBeGreaterThan(-1);
  const open = sql.indexOf("in (", start);
  const close = sql.indexOf(")", open);
  return [...sql.slice(open, close).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

describe("the option lists match the database", () => {
  it("organization kinds", () => {
    expect(listAfter(registrySql, "vo_kind_valid").sort()).toEqual([...ORGANIZATION_KINDS].sort());
    expect(listAfter(requestSql, "orq_kind_valid").sort()).toEqual([...ORGANIZATION_KINDS].sort());
  });

  it("request statuses and decline reasons", () => {
    expect(listAfter(requestSql, "orq_status_valid").sort()).toEqual([...REQUEST_STATUSES].sort());
    expect(listAfter(requestSql, "orq_decline_reason_valid").sort()).toEqual([...DECLINE_REASONS].sort());
  });

  it("has a label in both languages for every option", () => {
    for (const k of ORGANIZATION_KINDS) expect(KIND_LABEL[k]).toBeDefined();
    for (const s of REQUEST_STATUSES) {
      expect(REQUEST_STATUS_LABEL[s]).toBeDefined();
      expect(REQUEST_STATUS_HELP[s]).toBeDefined();
    }
    for (const d of DECLINE_REASONS) expect(DECLINE_REASON_LABEL[d]).toBeDefined();
  });
});

describe("member-facing wording", () => {
  it("is present in English and French, and the two differ", () => {
    expect(MEMBER_STRINGS.length).toBeGreaterThan(30);
    for (const s of MEMBER_STRINGS) {
      expect(s.en.trim().length, s.en).toBeGreaterThan(2);
      expect(s.fr.trim().length, s.en).toBeGreaterThan(2);
      expect(s.fr, s.en).not.toBe(s.en);
    }
  });

  it("never calls a registry entry or a suggestion verified, badged or certified", () => {
    for (const s of MEMBER_STRINGS) {
      for (const lang of ["en", "fr"] as const) {
        expect(s[lang], s[lang]).not.toMatch(/\bverified\b|\bbadge\b|\bcertified\b|\bvérifié|\bcertifié|\binsigne\b/i);
      }
    }
  });

  it("says plainly that a suggestion verifies nothing and that no personal documents belong in it", () => {
    const notice = MEMBER_STRINGS.find((s) => /not a verification/.test(s.en));
    expect(notice?.en).toMatch(/do not send documents/i);
    expect(notice?.en).toMatch(/does not have an agreement with every organization/i);
    expect(notice?.fr).toMatch(/n'est pas une vérification/);
  });

  it("claims no integration with any institution", () => {
    for (const s of MEMBER_STRINGS) expect(s.en).not.toMatch(/partner|integrat|connected to|official provider|automatic/i);
  });
});
