// @vitest-environment node
//
// The database's own check that a session passed the second sign-in step, run against the real
// migrations in PGlite. Every person is fictional.
//
// The case that matters is the last one in "a record is bound to one session": before this, the
// second step lived only in the app's cookies, so anything that signed in to Supabase directly --
// a native app, a script -- held a session that every policy treated as fully authorised.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice, bob, admin } = ids;
const WRITER_KEY = "test-writer-key-0123456789-0123456789";
const SESSION = "session-alice-0001";
const OTHER_SESSION = "session-alice-0002";
const DENIED = /row-level security|permission denied/;

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.query(
    "insert into public.verification_writer_keys (key_hash, label) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'test') on conflict do nothing",
    [WRITER_KEY],
  );
});
afterAll(async () => {
  await h.db.close();
});

/** What the app's server does once it has checked the code: it holds the writer key, the client does not. */
async function record(user: string = alice, session = SESSION, key = WRITER_KEY) {
  await h.asUser(null);
  const rows = await h.rows<{ ok: boolean }>("select public.record_member_stepup($1, $2, $3) as ok", [key, user, session]);
  return rows[0].ok;
}

/** Turning the switch on directly, so the enforcement tests do not depend on the switch's own rules. */
async function requireStepUp() {
  await h.asOwner();
  await h.db.exec("update private.member_security set mfa_required = true where id");
}

const post = (body = "Hello") =>
  h.failure("insert into public.posts (author_id, category, body) values ($1, 'general_discussion', $2)", [alice, body]);
const visiblePosts = async () =>
  (await h.rows<{ n: number }>("select count(*)::int as n from public.posts"))[0].n;

describe("while the requirement is off", () => {
  it("changes nothing for a member who never passed the step", async () => {
    await h.newPost(bob);
    await h.asUser(alice);
    expect(await post()).toBeNull();
    expect(await visiblePosts()).toBeGreaterThan(0);
  });
});

describe("once the requirement is on", () => {
  beforeEach(async () => {
    await h.newPost(bob);
    await requireStepUp();
  });

  it("refuses a session that never passed the step", async () => {
    await h.asUser(alice, "aal1", SESSION);
    expect(await post()).toMatch(DENIED);
  });

  it("hides the feed from it as well", async () => {
    await h.asUser(alice, "aal1", SESSION);
    expect(await visiblePosts()).toBe(0);
  });

  it("lets a recorded session through", async () => {
    expect(await record()).toBe(true);
    await h.asUser(alice, "aal1", SESSION);
    expect(await post()).toBeNull();
    expect(await visiblePosts()).toBeGreaterThan(0);
  });

  it("does not care about the assurance level on its own", async () => {
    // An authenticator factor that Supabase knows about is not the step the app checked.
    await h.asUser(alice, "aal2", SESSION);
    expect(await post()).toMatch(DENIED);
  });
});

describe("a record is bound to one session", () => {
  beforeEach(async () => {
    await h.newPost(bob);
    await requireStepUp();
    expect(await record()).toBe(true);
  });

  it("does not carry to another session of the same member", async () => {
    await h.asUser(alice, "aal1", OTHER_SESSION);
    expect(await post()).toMatch(DENIED);
    expect(await visiblePosts()).toBe(0);
  });

  it("does not carry to a session with no session id at all", async () => {
    // This is what signing in to Supabase directly looked like: a password, and nothing else.
    await h.asUser(alice);
    expect(await post()).toMatch(DENIED);
  });

  it("does not help another member", async () => {
    await h.asUser(bob, "aal1", SESSION);
    expect(
      await h.failure("insert into public.posts (author_id, category, body) values ($1, 'general_discussion', 'hi')", [bob]),
    ).toMatch(DENIED);
  });

  it("stops counting after seven days", async () => {
    await h.asOwner();
    await h.db.query("update private.member_stepups set granted_at = now() - interval '8 days' where session_id = $1", [SESSION]);
    await h.asUser(alice, "aal1", SESSION);
    expect(await post()).toMatch(DENIED);
  });
});

describe("recording one", () => {
  it("needs the writer key", async () => {
    expect(await h.failure("select public.record_member_stepup($1, $2, $3)", ["x".repeat(40), alice, SESSION])).toMatch(/Not allowed/);
  });

  it("refuses a session id of the wrong shape", async () => {
    expect(await record(alice, "short")).toBe(false);
  });

  it("is idempotent for the same session", async () => {
    expect(await record()).toBe(true);
    expect(await record()).toBe(true);
    await h.asOwner();
    const rows = await h.rows<{ n: number }>("select count(*)::int as n from private.member_stepups where session_id = $1", [SESSION]);
    expect(rows[0].n).toBe(1);
  });

  it("keeps the records away from clients", async () => {
    await h.asUser(alice, "aal1", SESSION);
    expect(await h.failure("select * from private.member_stepups")).toMatch(/permission denied/);
    expect(await h.failure("select * from private.member_security")).toMatch(/permission denied/);
    expect(
      await h.failure("insert into private.member_stepups (session_id, user_id) values ($1, $2)", [SESSION, alice]),
    ).toMatch(/permission denied/);
  });
});

describe("the switch", () => {
  it("is off until somebody turns it on", async () => {
    await h.asOwner();
    const rows = await h.rows<{ mfa_required: boolean }>("select mfa_required from private.member_security");
    expect(rows[0].mfa_required).toBe(false);
  });

  it("is not a member's to touch", async () => {
    await h.asUser(alice, "aal1", SESSION);
    expect(await h.failure("select public.set_member_mfa_required(true)")).toMatch(/Not allowed/);
    expect(await h.failure("select * from public.member_security_status()")).toMatch(/Not allowed/);
  });

  it("cannot be turned on from a session the server did not record", async () => {
    // Otherwise an administrator could switch on a requirement the server is failing to record,
    // and lock every member out at once.
    await h.asUser(admin, "aal1", "session-admin-0001");
    expect(await h.failure("select public.set_member_mfa_required(true)")).toMatch(/Confirm this sign-in/);
  });

  it("can be turned on by an administrator whose session was recorded", async () => {
    expect(await record(admin, "session-admin-0001")).toBe(true);
    await h.asUser(admin, "aal1", "session-admin-0001");
    expect(await h.failure("select public.set_member_mfa_required(true)")).toBeNull();
    const rows = await h.rows<{ required: boolean; confirmed: boolean }>("select * from public.member_security_status()");
    expect(rows[0]).toMatchObject({ required: true, confirmed: true });
  });

  it("can always be turned off again, recorded session or not", async () => {
    await requireStepUp();
    await h.asUser(admin, "aal1", "session-admin-0009");
    expect(await h.failure("select public.set_member_mfa_required(false)")).toBeNull();
    await h.asOwner();
    const rows = await h.rows<{ mfa_required: boolean }>("select mfa_required from private.member_security");
    expect(rows[0].mfa_required).toBe(false);
  });
});
