import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMMUNITY_KINDS, ROLE_LABEL, VISIBILITY_HINT, kindLabel } from "./options";

/**
 * The parts of communities that are promises rather than code.
 *
 * The visibility hints are what a member reads before joining or posting, and the kinds must
 * match a database CHECK constraint -- a value this app invents is refused at insert time, which
 * on a phone looks like a button that does nothing.
 */
describe("community kinds", () => {
  it("matches the CHECK constraint in the migration", () => {
    const sql = readFileSync(
      join(
        __dirname, "..", "..", "..", "..",
        "supabase", "migrations", "20261103000001_communities_and_forums.sql",
      ),
      "utf8",
    );
    const constraint = sql
      .split("\n")
      .find((line) => line.includes("communities_kind_valid"));
    expect(constraint).toBeDefined();
    for (const kind of COMMUNITY_KINDS) {
      expect(constraint).toContain(`'${kind.value}'`);
    }
  });

  it("matches the web's own list", () => {
    const web = readFileSync(
      join(__dirname, "..", "..", "..", "..", "src", "features", "communities", "options.ts"),
      "utf8",
    );
    for (const kind of COMMUNITY_KINDS) expect(web).toContain(`value: "${kind.value}"`);
  });

  it("labels an unknown kind without throwing", () => {
    expect(kindLabel("profession")).toBe("Profession");
    expect(kindLabel("nonsense")).toBe("Community");
  });
});

describe("visibility wording", () => {
  it("says what a private community keeps from non-members", () => {
    const hint = VISIBILITY_HINT.private ?? "";
    expect(hint).toMatch(/posts/i);
    expect(hint).toMatch(/member list/i);
    expect(hint).toMatch(/moderator approves/i);
    // It must also say the name and description ARE listed, so nobody treats a private
    // community as hidden.
    expect(hint).toMatch(/name, description and rules are listed/i);
  });

  it("says a public community can be joined straight away", () => {
    expect(VISIBILITY_HINT.public ?? "").toMatch(/join straight away/i);
  });
});

describe("roles", () => {
  it("names the three roles the database has", () => {
    expect(Object.keys(ROLE_LABEL).sort()).toEqual(["member", "moderator", "owner"]);
  });
});
