import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MEMBER_GROUPS, MENTORSHIP_FILTERS, typesInGroup } from "./options";
import { MEMBER_TYPES } from "../onboarding/options";

/**
 * The directory filters. These matter because a wrong member type in a group silently returns an
 * empty list rather than failing, and because the mentorship filters must never read as a
 * credential.
 */
describe("member groups", () => {
  it("has the three groups the web has, with the same types", () => {
    const web = readFileSync(
      join(__dirname, "..", "..", "..", "..", "src", "features", "network", "options.ts"),
      "utf8",
    );
    for (const group of MEMBER_GROUPS) {
      expect(web).toContain(`value: "${group.value}"`);
      for (const type of group.types) expect(web).toContain(`"${type}"`);
    }
  });

  it("names only real member types", () => {
    const known = new Set(MEMBER_TYPES.map((t) => t.value));
    for (const group of MEMBER_GROUPS) {
      for (const type of group.types) expect(known.has(type)).toBe(true);
    }
  });

  it("puts every type in at most one group", () => {
    const seen = new Set<string>();
    for (const group of MEMBER_GROUPS) {
      for (const type of group.types) {
        expect(seen.has(type)).toBe(false);
        seen.add(type);
      }
    }
  });

  it("resolves a group to its types, and null to null", () => {
    expect(typesInGroup(null)).toBeNull();
    expect(typesInGroup("researcher")).toEqual(["researcher"]);
    expect(typesInGroup("student")).toContain("undergraduate_student");
  });
});

describe("mentorship filters", () => {
  it("has exactly offering and seeking", () => {
    expect(MENTORSHIP_FILTERS.map((m) => m.value)).toEqual(["offering", "seeking"]);
  });

  it("never labels a mentor as verified, qualified or approved", () => {
    // Both flags are ticked by the member themselves. A label implying otherwise would be a
    // credential claim with nothing behind it.
    const labels = MENTORSHIP_FILTERS.map((m) => m.label).join(" ");
    expect(labels).not.toMatch(/verified|qualified|approved|certified|licen[cs]ed/i);
  });
});
