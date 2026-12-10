// @vitest-environment node
//
// The second sign-in step for a client that is not the website: the challenge the database keeps
// on its behalf, and the limits that go with it. Run against the real migrations in PGlite.
// Every person is fictional, and no real code is ever involved -- the database only ever sees a
// digest, which is the point.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice, bob } = ids;
const WRITER_KEY = "test-writer-key-0123456789-0123456789";
const SESSION = "session-alice-0001";
const OTHER_SESSION = "session-alice-0002";
/** Stand-ins for the keyed digest the server computes; the database only compares them. */
const RIGHT = "a".repeat(64);
const WRONG = "b".repeat(64);

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
  await h.asOwner();
  await h.db.exec("delete from public.two_factor_events");
  await h.db.query(
    "insert into public.verification_writer_keys (key_hash, label) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'test') on conflict do nothing",
    [WRITER_KEY],
  );
});
afterAll(async () => {
  await h.db.close();
});

async function start(user: string = alice, session = SESSION, hash = RIGHT, minutes = 10, key = WRITER_KEY) {
  await h.asUser(null);
  const rows = await h.rows<{ r: string }>(
    "select public.member_step_up_start($1, $2, $3, $4, $5) as r",
    [key, user, session, hash, minutes],
  );
  return rows[0].r;
}

async function confirm(user: string = alice, session = SESSION, hash = RIGHT, key = WRITER_KEY) {
  await h.asUser(null);
  const rows = await h.rows<{ r: string }>(
    "select public.member_step_up_confirm($1, $2, $3, $4) as r",
    [key, user, session, hash],
  );
  return rows[0].r;
}

async function stepUpRows(session = SESSION) {
  // confirm() leaves the connection acting as anon, which cannot look into the private schema.
  await h.asOwner();
  const rows = await h.rows<{ n: number }>(
    "select count(*)::int as n from private.member_stepups where session_id = $1",
    [session],
  );
  return rows[0].n;
}

/** Pretends the sends or failures happened a while ago, so a limit window can be tested. */
const ageEvents = (minutes: number) =>
  h.db.query("update public.two_factor_events set at = at - make_interval(mins => $1)", [minutes]);

describe("asking for a code", () => {
  it("needs the writer key", async () => {
    expect(await h.failure("select public.member_step_up_start($1, $2, $3, $4, 10)", ["x".repeat(40), alice, SESSION, RIGHT])).toMatch(/Not allowed/);
  });

  it("refuses a digest that is not a digest", async () => {
    expect(await h.failure("select public.member_step_up_start($1, $2, $3, 'nope', 10)", [WRITER_KEY, alice, SESSION])).toMatch(/step_up:invalid/);
  });

  it("stores one challenge and logs the send", async () => {
    expect(await start()).toBe("ok");
    await h.asOwner();
    const rows = await h.rows<{ n: number }>("select count(*)::int as n from private.member_step_up_challenges where session_id = $1", [SESSION]);
    expect(rows[0].n).toBe(1);
    const sends = await h.rows<{ n: number }>("select count(*)::int as n from public.two_factor_events where kind = 'send'");
    expect(sends[0].n).toBe(1);
  });

  it("allows one code a minute", async () => {
    expect(await start()).toBe("ok");
    expect(await start()).toBe("cooldown");
    await h.asOwner();
    await ageEvents(2);
    expect(await start()).toBe("ok");
  });

  it("allows five an hour, counted with the website's own sends", async () => {
    for (let i = 0; i < 5; i += 1) {
      expect(await start()).toBe("ok");
      await h.asOwner();
      await ageEvents(2);
    }
    expect(await start()).toBe("too_many");
  });

  it("replaces the previous challenge for that session rather than adding one", async () => {
    await start();
    await h.asOwner();
    await ageEvents(2);
    await start(alice, SESSION, WRONG);
    await h.asOwner();
    const rows = await h.rows<{ n: number; code_hash: string }>(
      "select count(*)::int as n, min(code_hash) as code_hash from private.member_step_up_challenges where session_id = $1",
      [SESSION],
    );
    expect(rows[0]).toMatchObject({ n: 1, code_hash: WRONG });
  });
});

describe("entering the code", () => {
  beforeEach(async () => {
    expect(await start()).toBe("ok");
  });

  it("records the step when it matches, and clears the challenge", async () => {
    expect(await confirm()).toBe("ok");
    expect(await stepUpRows()).toBe(1);
    await h.asOwner();
    const left = await h.rows<{ n: number }>("select count(*)::int as n from private.member_step_up_challenges");
    expect(left[0].n).toBe(0);
  });

  it("counts a wrong guess in the database, where the app cannot erase it", async () => {
    expect(await confirm(alice, SESSION, WRONG)).toBe("wrong");
    expect(await stepUpRows()).toBe(0);
    await h.asOwner();
    const rows = await h.rows<{ n: number }>("select count(*)::int as n from public.two_factor_events where kind = 'failure'");
    expect(rows[0].n).toBe(1);
  });

  it("stops after five wrong guesses in fifteen minutes", async () => {
    for (let i = 0; i < 5; i += 1) expect(await confirm(alice, SESSION, WRONG)).toBe("wrong");
    // Even the right code is refused while the member is over the limit.
    expect(await confirm()).toBe("too_many");
    expect(await stepUpRows()).toBe(0);
  });

  it("refuses an expired challenge", async () => {
    await h.asOwner();
    // Move the whole row back rather than only its expiry: msuc_window keeps expires_at after
    // created_at, and that constraint is right -- a challenge that expired before it existed
    // would be nonsense.
    await h.db.query(
      `update private.member_step_up_challenges
         set created_at = created_at - interval '2 hours', expires_at = expires_at - interval '2 hours'
       where session_id = $1`,
      [SESSION],
    );
    expect(await confirm()).toBe("expired");
    expect(await stepUpRows()).toBe(0);
  });

  it("does not let one session's challenge confirm another", async () => {
    expect(await confirm(alice, OTHER_SESSION)).toBe("expired");
    expect(await stepUpRows(OTHER_SESSION)).toBe(0);
  });

  it("does not let another member use it", async () => {
    expect(await confirm(bob, SESSION)).toBe("expired");
    expect(await stepUpRows()).toBe(0);
  });

  it("needs the writer key", async () => {
    expect(await h.failure("select public.member_step_up_confirm($1, $2, $3, $4)", ["x".repeat(40), alice, SESSION, RIGHT])).toMatch(/Not allowed/);
  });
});

describe("the challenges", () => {
  it("are not readable or writable by a client", async () => {
    await start();
    await h.asUser(alice, "aal1", SESSION);
    expect(await h.failure("select * from private.member_step_up_challenges")).toMatch(/permission denied/);
    expect(
      await h.failure("insert into private.member_step_up_challenges (session_id, user_id, code_hash, expires_at) values ($1, $2, $3, now() + interval '1 hour')", [SESSION, alice, RIGHT]),
    ).toMatch(/permission denied/);
  });
});

describe("asking whether the step is still owed", () => {
  it("says no while the database does not require it", async () => {
    await h.asUser(alice, "aal1", SESSION);
    const rows = await h.rows<{ r: boolean }>("select public.member_step_up_needed() as r");
    expect(rows[0].r).toBe(false);
  });

  it("says yes once it is required, and no once the step is passed", async () => {
    await h.asOwner();
    await h.db.exec("update private.member_security set mfa_required = true where id");
    await h.asUser(alice, "aal1", SESSION);
    expect((await h.rows<{ r: boolean }>("select public.member_step_up_needed() as r"))[0].r).toBe(true);

    await start();
    expect(await confirm()).toBe("ok");
    await h.asUser(alice, "aal1", SESSION);
    expect((await h.rows<{ r: boolean }>("select public.member_step_up_needed() as r"))[0].r).toBe(false);
  });

  it("answers only about the session asking", async () => {
    await h.asOwner();
    await h.db.exec("update private.member_security set mfa_required = true where id");
    await start();
    expect(await confirm()).toBe("ok");
    // A second session of the same member still owes it.
    await h.asUser(alice, "aal1", OTHER_SESSION);
    expect((await h.rows<{ r: boolean }>("select public.member_step_up_needed() as r"))[0].r).toBe(true);
  });
});
