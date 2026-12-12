import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAVED_PAGE_SIZE } from "./api";

const migrationsDir = join(__dirname, "..", "..", "..", "..", "supabase", "migrations");
const read = (name: string) => readFileSync(join(migrationsDir, name), "utf8");

/**
 * Saving is private, and these tests are about keeping it that way: the only guarantee a member
 * has is that nothing reads their saves but them, and that guarantee lives in the grants and
 * policies, not in this app.
 */
describe("saved items", () => {
  it("is keyed to the owner in every policy that touches it", () => {
    const sql = read("20261101000001_network.sql");
    const start = sql.indexOf('create policy "saved_items');
    expect(start).toBeGreaterThan(-1);
    const window = sql.slice(start, start + 1200);
    // Each saved_items policy must constrain user_id to the caller. A policy without that is a
    // policy that lets one member read another's saves.
    const policies = window.split("create policy").filter((p) => p.includes("saved_items"));
    expect(policies.length).toBeGreaterThan(0);
    for (const policy of policies) expect(policy).toMatch(/user_id = \(select auth\.uid\(\)\)/);
  });

  it("has no update grant, so a save cannot be moved to another member or item", () => {
    const sql = read("20261101000001_network.sql");
    expect(sql).toMatch(/grant select, delete on public\.saved_items to authenticated/);
    expect(sql).toMatch(/grant insert \(user_id, item_type, item_id\) on public\.saved_items/);
    expect(sql).not.toMatch(/grant update[^;]*on public\.saved_items/);
  });

  it("only writes item types the CHECK constraint allows", () => {
    // The app saves posts only. If this list ever grows here, it has to grow in SQL first.
    const sql = [
      read("20261101000001_network.sql"),
      read("20261103000001_communities_and_forums.sql"),
    ].join("\n");
    const constraints = sql
      .split("\n")
      .filter((line) => line.includes("saved_items_type_valid"));
    expect(constraints.length).toBeGreaterThan(0);
    expect(constraints.join(" ")).toContain("'post'");
  });

  it("asks for a sensible page of saves", () => {
    expect(SAVED_PAGE_SIZE).toBeGreaterThan(0);
    expect(SAVED_PAGE_SIZE).toBeLessThanOrEqual(50);
  });
});
