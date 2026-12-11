// @vitest-environment node
//
// Whole-catalogue guards for what the database exposes to clients (website audit F-02, ACCESS-06,
// MED-06, MED-08). The per-feature suites test behaviour; this one checks the shape of the grants,
// so a new function or table that forgets its revoke fails here even if nobody wrote a test for it.
//
// Hosted Supabase gives `anon` and `authenticated` EXECUTE on every new public function through
// default privileges. PGlite has no such default, so this suite adds the same one before running
// the migrations: a migration that only revokes from PUBLIC is caught the way it would be live.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { supabaseStubs } from "./helpers";

const migrationsDir = path.resolve(import.meta.dirname, "../migrations");

/**
 * The only public functions a caller WITHOUT a session may execute. Each takes the server-held
 * writer key as its first argument and checks it inside; the server calls them with no member
 * session (webhooks, the native step-up routes, keyed work-email codes). Adding to this list needs
 * the same design: a secret the browser never holds, checked inside the function.
 */
const ANON_CALLABLE = [
  "complete_sso_attempt",
  "ingest_provider_result",
  "member_step_up_confirm",
  "member_step_up_start",
  "provider_attempt_context",
  "record_document_analysis",
  "record_member_stepup",
  "record_reviewer_stepup",
  "sso_attempt_context",
  "work_email_confirm",
  "work_email_start",
].sort();

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(supabaseStubs);
  // Supabase's default privileges for objects the migration role creates in public.
  await db.exec(`
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  for (const file of readdirSync(migrationsDir).sort()) {
    await db.exec(readFileSync(path.join(migrationsDir, file), "utf8"));
  }
});

afterAll(async () => {
  await db?.close();
});

const names = async (sql: string) => (await db.query<{ n: string }>(sql)).rows.map((r) => r.n).sort();

describe("function grants", () => {
  it("anon can execute only the writer-key functions", async () => {
    const anon = await names(`
      select p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
    expect(anon).toEqual(ANON_CALLABLE);
  });

  it("every anon-callable function takes the writer key first", async () => {
    const firstArgs = await db.query<{ n: string; a: string }>(`
      select p.proname n, pg_get_function_identity_arguments(p.oid) a from pg_proc p
      join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
    for (const row of firstArgs.rows) expect(row.a, row.n).toMatch(/^p_secret text\b/);
  });

  it("anon can execute nothing in the private schema and cannot even use it", async () => {
    expect(await names(`
      select p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')`)).toEqual([]);
    const { rows } = await db.query<{ u: boolean }>("select has_schema_privilege('anon', 'private', 'usage') u");
    expect(rows[0].u).toBe(false);
  });

  it("every security definer function pins an empty search_path", async () => {
    expect(await names(`
      select s.nspname || '.' || p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where p.prosecdef and s.nspname in ('public', 'private')
        and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))`)).toEqual([]);
  });

  it("the thirteen functions closed by F-02 stay executable for authenticated", async () => {
    const closed = [
      "apply_document_analysis_to_review", "apply_provider_result_to_review", "cancel_sso_attempt",
      "member_security_status", "member_step_up_needed", "my_provisional_affiliations",
      "record_provider_result", "set_attempt_progress", "set_document_authenticity",
      "set_member_mfa_required", "start_provider_attempt", "start_provider_request", "start_sso_attempt",
    ].sort();
    const rows = (await db.query<{ n: string; anon: boolean; auth: boolean }>(`
      select p.proname n, has_function_privilege('anon', p.oid, 'execute') anon,
             has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and p.proname = any($1)`, [closed])).rows;
    expect(rows.map((r) => r.n).sort()).toEqual(closed);
    for (const r of rows) expect({ n: r.n, anon: r.anon, auth: r.auth }).toEqual({ n: r.n, anon: false, auth: true });
  });

  it("an anonymous caller is refused before the function body runs; a member still gets an answer", async () => {
    await db.exec("set role anon");
    await expect(db.query("select * from public.my_provisional_affiliations()")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.start_provider_request(gen_random_uuid())")).rejects.toThrow(/permission denied/);
    // This one used to answer an anonymous caller with the platform-wide step-up switch.
    await expect(db.query("select * from public.member_security_status()")).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", ["00000000-0000-0000-0000-00000000000a"]);
    await db.exec("set role authenticated");
    // No affiliations exist, but the call itself is allowed and returns an empty answer.
    const { rows } = await db.query("select * from public.my_provisional_affiliations()");
    expect(rows).toEqual([]);
    await db.exec("reset role");
  });
});

describe("table grants", () => {
  it("anon holds no privilege on any public table", async () => {
    expect(await names(`
      select distinct table_name n from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'`)).toEqual([]);
  });

  it("every public table has row level security on", async () => {
    expect(await names(`
      select c.relname n from pg_class c join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`)).toEqual([]);
  });
});
