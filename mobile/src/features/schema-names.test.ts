/**
 * Every table and function the app names must exist in the migrations.
 *
 * This test exists because a typo here is invisible everywhere else. The other suites mock
 * Supabase, so `.from("blocks")` passes them happily; TypeScript has no schema to check against;
 * and PostgREST answers an unknown table with a 404 that most call sites swallow into an empty
 * list. The app then quietly does nothing -- which, for the directory's blocked-member filter,
 * means showing someone a member they had blocked.
 *
 * That is exactly what happened: the table is `member_blocks` and the app asked for `blocks`.
 * Found by driving the running app and reading its network log, not by any test. Hence this one.
 *
 * It reads the migrations as text, the same contract as `onboarding.test.ts`. It cannot prove a
 * column, a policy or a grant is right -- only that the name resolves to something that exists.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(__dirname, "..", "..", "..", "supabase", "migrations");
const SOURCE = [join(__dirname, ".."), join(__dirname, "..", "..", "app")];

/** Buckets are storage, not Postgres: `supabase.storage.from(...)` shares the method name. */
const BUCKETS = new Set(["avatars", "covers", "student-verification-evidence"]);
/** Names used only inside a test's own fixtures. */
const FIXTURES = new Set(["hello"]);

function sql(): string {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(MIGRATIONS, f), "utf8"))
    .join("\n");
}

function sources(): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
        out.push(readFileSync(p, "utf8"));
    }
  };
  for (const dir of SOURCE) walk(dir);
  return out.join("\n");
}

function named(code: string, method: "from" | "rpc"): string[] {
  const re = new RegExp(`\\.${method}\\("([a-z_]+)"`, "g");
  const found = new Set<string>();
  for (const m of code.matchAll(re)) found.add(m[1]!);
  return [...found].sort();
}

describe("every name the app uses exists in the schema", () => {
  const schema = sql();
  const code = sources();

  it("names at least the tables and functions we expect, so the scan is not silently empty", () => {
    expect(named(code, "from").length).toBeGreaterThan(20);
    expect(named(code, "rpc").length).toBeGreaterThan(5);
  });

  it.each(named(code, "from").filter((t) => !BUCKETS.has(t) && !FIXTURES.has(t)))(
    "table %s is created by a migration",
    (table) => {
      expect(schema).toMatch(new RegExp(`create table (public\\.)?${table}\\b`));
    },
  );

  it.each(named(code, "rpc"))("function %s is created by a migration", (fn) => {
    expect(schema).toMatch(new RegExp(`function (public\\.)?${fn}\\b`));
  });

  it("asks for member_blocks, never blocks", () => {
    // The directory filter and the block action both used the wrong name once.
    expect(code).not.toMatch(/\.from\("blocks"\)/);
    expect(code).toMatch(/\.from\("member_blocks"\)/);
  });
});
