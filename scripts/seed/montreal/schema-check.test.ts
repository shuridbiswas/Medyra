// @vitest-environment node
//
// Proves the generated Montreal dataset is one the real schema accepts, by inserting all of it into
// the actual migrations running in PGlite. Nothing touches Supabase.
//
// The generator validates against a transcription of the CHECK constraints, which can drift from
// the migrations. This test removes that doubt: it runs the migrations themselves, inserts every
// row as the owner, and lets Postgres be the judge. The dataset is generated if it is missing.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { supabaseStubs } from "../../../supabase/tests/helpers.ts";

const DATASET = path.join(process.cwd(), "scripts", ".montreal-dataset", "dataset.json");
const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const GENERATOR = path.join(process.cwd(), "scripts", "seed", "montreal", "generate.ts");

type Row = Record<string, unknown>;
type Arg = string | number | boolean | null | { ref: string } | { member: string } | { members: string[] };
type Operation =
  | { op: "insert"; table: string; as: string; at: string; row: Record<string, Arg | Arg[]>; bind?: string }
  | { op: "call"; fn: string; as: string; at: string; args: Arg[]; bind?: string }
  | { op: "update"; table: string; as: string; at: string; where: Record<string, Arg>; set: Record<string, Arg> };
type Dataset = {
  _meta: { counts: Record<string, number> };
  profiles: Row[];
  onboarding_preferences: Row[];
  profile_education: Row[];
  profile_experience: Row[];
  profile_skills: Row[];
  operations: Operation[];
};

let db: PGlite;
let data: Dataset;
/** slug -> uuid, so the foreign keys line up. */
const ids = new Map<string, string>();

const uuidFor = (i: number) => {
  const hex = (i + 1).toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
};

beforeAll(async () => {
  // The dataset is git-ignored, so a fresh checkout (CI, a new worktree) has none. The generator is
  // deterministic, local-only and takes well under a second: run it rather than fail (audit F-06).
  if (!existsSync(DATASET)) {
    execFileSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", GENERATOR], { stdio: "ignore" });
  }
  if (!existsSync(DATASET)) throw new Error(`The generator did not write ${DATASET}.`);
  data = JSON.parse(readFileSync(DATASET, "utf8")) as Dataset;
  db = new PGlite();
  // Reuse the policy tests' own stand-ins for Supabase's auth and storage schemas, so this
  // check cannot drift from what they install.
  await db.exec(supabaseStubs);
  for (const file of readdirSync(migrationsDir).sort()) {
    await db.exec(readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  data.profiles.forEach((p, i) => ids.set(p._slug as string, uuidFor(i)));
}, 180_000);

afterAll(async () => {
  await db?.close();
});

describe("the generated dataset against the real schema", () => {
  it("creates every member", async () => {
    for (const p of data.profiles) {
      const id = ids.get(p._slug as string)!;
      await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${String(p._slug)}@montreal.test`]);
      // A trigger creates the profile row from the auth user, so update rather than insert.
      await db.query(
        `update public.profiles set
           username = $2, first_name = $3, last_name = $4, headline = $5, bio = $6,
           member_type = $7, fields = $8, institution = $9, qualification = $10, specialty = $11,
           career_stage = $12, country = $13, location_label = $14,
           profile_visibility = $15, directory_listed = $16,
           looking_for_mentorship = $17, open_to_mentor = $18, onboarding_completed = $19
         where id = $1`,
        [
          id, p.username, p.first_name, p.last_name, p.headline, p.bio, p.member_type,
          p.fields as string[], p.institution, p.qualification, p.specialty, p.career_stage,
          p.country, p.location_label, p.profile_visibility, p.directory_listed,
          p.looking_for_mentorship, p.open_to_mentor, p.onboarding_completed,
        ],
      );
    }
    const n = await db.query<{ c: number }>("select count(*)::int as c from public.profiles");
    expect(n.rows[0].c).toBe(data.profiles.length);
  }, 120_000);

  it("accepts the education, experience and tag rows", async () => {
    for (const e of data.profile_education) {
      await db.query(
        `insert into public.profile_education
           (profile_id, institution, qualification, field_of_study, start_year, end_year, currently_studying, description)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [ids.get(e._slug as string), e.institution, e.qualification, e.field_of_study, e.start_year, e.end_year, e.currently_studying, e.description],
      );
    }
    for (const x of data.profile_experience) {
      await db.query(
        `insert into public.profile_experience
           (profile_id, title, organization, employment_type, start_date, end_date, is_current, description)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [ids.get(x._slug as string), x.title, x.organization, x.employment_type, x.start_date, x.end_date, x.is_current, x.description],
      );
    }
    for (const s of data.profile_skills) {
      await db.query("insert into public.profile_skills (profile_id, name, kind) values ($1, $2, $3)", [
        ids.get(s._slug as string), s.name, s.kind,
      ]);
    }
    const counts = await db.query<{ e: number; x: number; s: number }>(
      `select (select count(*) from public.profile_education)::int as e,
              (select count(*) from public.profile_experience)::int as x,
              (select count(*) from public.profile_skills)::int as s`,
    );
    expect(counts.rows[0].e).toBe(data.profile_education.length);
    expect(counts.rows[0].x).toBe(data.profile_experience.length);
    expect(counts.rows[0].s).toBe(data.profile_skills.length);
  }, 120_000);

  it("accepts the private onboarding answers", async () => {
    for (const o of data.onboarding_preferences) {
      await db.query(
        `insert into public.onboarding_preferences (user_id, city, purposes)
         values ($1, $2, $3)
         on conflict (user_id) do update set city = excluded.city, purposes = excluded.purposes`,
        [ids.get(o._slug as string), o.city, o.purposes as string[]],
      );
    }
    const n = await db.query<{ c: number }>("select count(*)::int as c from public.onboarding_preferences");
    expect(n.rows[0].c).toBe(data.onboarding_preferences.length);
  }, 120_000);

  it("leaves every member reachable by the product's own completeness rule", async () => {
    // profiles_completed_requires_essentials is the constraint; this checks the data's intent:
    // exactly the members flagged incomplete are the ones that cannot reach the feed.
    const rows = await db.query<{ username: string | null; onboarding_completed: boolean }>(
      "select username, onboarding_completed from public.profiles",
    );
    const incomplete = rows.rows.filter((r) => !r.onboarding_completed);
    expect(incomplete.every((r) => r.username === null)).toBe(true);
    expect(incomplete.length).toBeGreaterThan(0);
    expect(rows.rows.filter((r) => r.onboarding_completed).length).toBeGreaterThan(80);
  });

  it("stores no address, coordinate or postal code in any location", async () => {
    const rows = await db.query<{ location_label: string | null }>("select location_label from public.profiles");
    for (const r of rows.rows) {
      if (!r.location_label) continue;
      expect(r.location_label).not.toMatch(/\d{1,5}\s+\w+|[A-Z]\d[A-Z]\s?\d[A-Z]\d|-?\d{2,3}\.\d{3,}/);
    }
  });
});

// -----------------------------------------------------------------------------------------------
// The activity: an ordered list of operations, performed as the member who performs them.
// -----------------------------------------------------------------------------------------------
// This is the part worth testing. Most of the activity cannot be inserted directly -- forum
// content, conversations, participants, join decisions, mentorship decisions and the verification
// steps exist only inside security definer functions -- so the dataset describes operations, and
// the only honest way to validate it is to run them: as the acting member, with RLS on, against the
// real migrations. A permission or constraint mistake fails here rather than in Supabase.
describe("the generated activity against the real schema", () => {
  /** local id -> uuid, for the rows the operations create. */
  const bound = new Map<string, string>();
  const institutions = new Map<string, string>();
  const failures: string[] = [];

  const asMember = async (slug: string) => {
    const id = ids.get(slug);
    if (!id) throw new Error(`Unknown member ${slug}`);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ aal: "aal1" })]);
    await db.exec("set role authenticated");
  };

  const resolve = (a: Arg | Arg[]): unknown => {
    if (Array.isArray(a)) return a.map(resolve);
    if (a && typeof a === "object") {
      if ("member" in a) {
        const id = ids.get(a.member);
        if (!id) throw new Error(`Unknown member ${a.member}`);
        return id;
      }
      if ("members" in a) return a.members.map((m) => ids.get(m));
      if ("ref" in a) {
        if (a.ref.startsWith("institution:")) {
          const slug = a.ref.slice("institution:".length);
          const id = institutions.get(slug);
          if (!id) throw new Error(`No academic_institutions row for "${slug}"`);
          return id;
        }
        // An operation whose subject was never created leaves no id. That is a generator bug, so
        // surface it rather than quietly passing null into the database.
        const id = bound.get(a.ref);
        if (!id) throw new Error(`Unresolved reference ${a.ref}`);
        return id;
      }
    }
    return a;
  };

  beforeAll(async () => {
    const rows = await db.query<{ slug: string; id: string }>(
      "select slug, id from public.academic_institutions where active",
    );
    for (const r of rows.rows) institutions.set(r.slug, r.id);
  });

  it("performs every operation as the member who performs it", async () => {
    for (const [index, o] of data.operations.entries()) {
      try {
        await asMember(o.as);
        if (o.op === "insert") {
          const cols = Object.keys(o.row);
          const sql =
            `insert into public.${o.table} (${cols.join(", ")}) values ` +
            `(${cols.map((_, i) => `$${i + 1}`).join(", ")})${o.bind ? " returning id" : ""}`;
          const res = await db.query<{ id: string }>(sql, cols.map((c) => resolve(o.row[c])));
          if (o.bind) bound.set(o.bind, res.rows[0].id);
        } else if (o.op === "call") {
          const sql = `select public.${o.fn}(${o.args.map((_, i) => `$${i + 1}`).join(", ")}) as out`;
          // An evidence path has to start with "<member id>/<request id>/", which only the applier
          // knows, so the dataset carries placeholders for the two uuids it cannot predict.
          const args = o.args.map((a) => {
            const v = resolve(a);
            if (typeof v !== "string" || !v.includes("{me}")) return v;
            const request = resolve(o.args[0]);
            return v.replace("{me}", ids.get(o.as)!).replace("{request}", String(request));
          });
          const res = await db.query<{ out: string | null }>(sql, args);
          if (o.bind && res.rows[0].out) bound.set(o.bind, res.rows[0].out);
        } else {
          const setCols = Object.keys(o.set);
          const whereCols = Object.keys(o.where);
          const sql =
            `update public.${o.table} set ${setCols.map((c, i) => `${c} = $${i + 1}`).join(", ")} ` +
            `where ${whereCols.map((c, i) => `${c} = $${setCols.length + i + 1}`).join(" and ")}`;
          const res = await db.query(
            sql,
            [...setCols.map((c) => resolve(o.set[c])), ...whereCols.map((c) => resolve(o.where[c]))],
          );
          // Zero rows means the policy refused the update, which the product reports as a failure
          // rather than success, so the dataset must not contain one.
          if (res.affectedRows === 0) throw new Error("the update changed no rows");
        }
      } catch (error) {
        const what = o.op === "insert" ? `insert ${o.table}` : o.op === "call" ? `${o.fn}()` : `update ${o.table}`;
        failures.push(`#${index} ${what} as ${o.as}: ${(error as Error).message}`);
        if (failures.length > 20) break;
      }
    }
    await db.exec("reset role");
    expect(failures.join("\n")).toBe("");
  }, 900_000);

  it("creates only notifications a trigger produced", async () => {
    // The dataset generates no notification rows: there is no insert grant, every row comes from a
    // trigger. So whatever is in the table was produced by the operations above, which is exactly
    // what should happen -- and it should not be empty, or the triggers are not firing.
    const n = await db.query<{ c: number }>("select count(*)::int as c from public.notifications");
    expect(n.rows[0].c).toBeGreaterThan(0);
    const self = await db.query<{ c: number }>(
      "select count(*)::int as c from public.notifications where recipient_id = actor_id",
    );
    expect(self.rows[0].c).toBe(0);
  });

  it("never records the writer of anonymous forum content outside forum_identity", async () => {
    const leaks = await db.query<{ c: number }>(`
      select (
        (select count(*) from public.forum_questions where is_anonymous and author_id is not null) +
        (select count(*) from public.forum_answers where is_anonymous and author_id is not null) +
        (select count(*) from public.forum_replies where is_anonymous and author_id is not null) +
        -- A notification about an anonymous answer must not name the actor.
        (select count(*) from public.notifications n
           join public.forum_answers a on a.id = n.entity_id
          where a.is_anonymous and n.actor_id is not null)
      )::int as c
    `);
    expect(leaks.rows[0].c).toBe(0);
    const anon = await db.query<{ c: number }>(
      "select count(*)::int as c from public.forum_questions where is_anonymous",
    );
    expect(anon.rows[0].c).toBeGreaterThan(0);
  });

  it("issues no verification credential", async () => {
    // Approval is a reviewer's decision, taken by a person in the app. A dataset that handed out a
    // badge would be fabricating a credential, so there must be none.
    const reqs = await db.query<{ status: string }>(
      "select distinct status from public.student_verification_requests order by status",
    );
    expect(reqs.rows.length).toBeGreaterThan(1);
    for (const r of reqs.rows) {
      expect(["DRAFT", "EMAIL_PENDING", "AWAITING_EVIDENCE", "SUBMITTED"]).toContain(r.status);
    }
    const approved = await db.query<{ c: number }>(
      "select count(*)::int as c from public.student_verification_requests where status in ('APPROVED', 'REJECTED', 'REVOKED')",
    );
    expect(approved.rows[0].c).toBe(0);
  });

  it("leaves the moderation queue as a reviewer would find it", async () => {
    const reports = await db.query<{ status: string }>("select distinct status from public.reports");
    expect(reports.rows.map((r) => r.status)).toEqual(["open"]);
    const actions = await db.query<{ c: number }>("select count(*)::int as c from public.moderation_actions");
    expect(actions.rows[0].c).toBe(0);
  });

  it("backdates a post the way the applier will have to", async () => {
    // The seeder inserts as the member, then backdates as the owner, because the column grants stop
    // a member setting their own timestamps. Prove the second half works.
    await db.exec("reset role");
    const one = await db.query<{ id: string }>("select id from public.posts limit 1");
    await db.query("update public.posts set created_at = $2 where id = $1", [one.rows[0].id, "2026-07-01T10:00:00Z"]);
    const back = await db.query<{ created_at: Date }>("select created_at from public.posts where id = $1", [one.rows[0].id]);
    expect(new Date(back.rows[0].created_at).getUTCMonth()).toBe(6);
  });
});
