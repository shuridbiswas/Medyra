// @vitest-environment node
//
// Hosted Supabase refuses an UPDATE or DELETE with no WHERE clause on requests that come through the
// API, including inside a security definer function. PGlite does not, so this reads the functions as
// the migrations leave them and looks for such statements.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.db.close();
});

const WRITE = /\b(?:update\s+(?:only\s+)?[a-z_."]+(?:\s+(?:as\s+)?(?!set\b)[a-z_]+)?\s+set\b|delete\s+from\b)[^;]*/g;

describe("database functions", () => {
  it("never update or delete without a WHERE clause", async () => {
    await h.asOwner();
    const functions = await h.rows<{ name: string; body: string }>(
      `select n.nspname || '.' || p.proname as name, p.prosrc as body
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private')`,
    );
    expect(functions.length).toBeGreaterThan(20);
    const unsafe = functions.filter(({ body }) =>
      (body.replace(/--.*$/gm, "").toLowerCase().match(WRITE) ?? []).some((s) => !/\bwhere\b/.test(s)),
    );
    expect(unsafe.map((f) => f.name)).toEqual([]);
  });
});
