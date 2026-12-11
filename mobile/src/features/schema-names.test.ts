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

/**
 * Columns, not just table names.
 *
 * A wrong column is worse than a wrong table, because PostgREST answers 400 and the call sites
 * here mostly drop the error into an empty list -- so the screen renders a calm, confident lie.
 * `data_requests.created_at` (the column is `requested_at`) shipped that way: a member whose
 * account deletion was already recorded was shown the request button again, and the unique index
 * then refused the second attempt as a generic failure. Nothing failed loudly enough to notice.
 *
 * Only plain top-level columns are checked. Embedded selects (`post_likes(count)`), aliases and
 * `*` are skipped: resolving those means resolving relationships, which is more schema modelling
 * than this is worth. A table the migrations do not define is left to the table-name tests above.
 */
function columnsByTable(schema: string): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const add = (table: string, column: string) => {
    const set = tables.get(table) ?? new Set<string>();
    set.add(column);
    tables.set(table, set);
  };

  const createRe = /create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\);/g;
  for (const m of schema.matchAll(createRe)) {
    const table = m[1]!;
    tables.set(table, tables.get(table) ?? new Set<string>());
    for (const raw of m[2]!.split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("--")) continue;
      if (/^(constraint|primary key|unique|foreign key|check|exclude)\b/i.test(line)) continue;
      const col = /^(\w+)\s/.exec(line);
      if (col) add(table, col[1]!);
    }
  }
  const alterRe = /alter table (?:only )?(?:public\.)?(\w+)\s+add column (?:if not exists )?(\w+)/gi;
  for (const m of schema.matchAll(alterRe)) add(m[1]!, m[2]!);
  return tables;
}

/** Splits a PostgREST select list on top-level commas, leaving embeds intact. */
function topLevelParts(select: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let buffer = "";
  for (const ch of select) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(buffer);
      buffer = "";
    } else buffer += ch;
  }
  parts.push(buffer);
  return parts;
}

describe("every column the app selects exists on the table", () => {
  const tables = columnsByTable(sql());
  const code = sources();

  it("parses the migrations, so an empty map cannot pass this file silently", () => {
    expect(tables.size).toBeGreaterThan(40);
    expect(tables.get("data_requests")).toContain("requested_at");
    expect(tables.get("data_requests")).not.toContain("created_at");
  });

  it("asks for no column the schema does not have", () => {
    const wrong: string[] = [];
    const re = /\.from\("(\w+)"\)\s*\n?\s*\.select\(\s*"([^"]*)"/g;
    for (const m of code.matchAll(re)) {
      const table = m[1]!;
      const columns = tables.get(table);
      if (!columns) continue;
      for (const part of topLevelParts(m[2]!)) {
        const column = part.trim();
        if (!column || column === "*" || column.includes("(") || column.includes(":")) continue;
        if (!columns.has(column)) wrong.push(`${table}.${column}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
