// @vitest-environment node
//
// trusted_device_resets: a member can add a reset for themselves and read their own, and nothing
// else, so a reset can never be undone or forged for someone else. Every person is fictional.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHarness, ids, type Harness } from "./helpers";

let h: Harness;
const { alice, bob } = ids;

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await h.reset();
});
afterAll(async () => {
  await h.db.close();
});

describe("trusted_device_resets", () => {
  it("lets a member add and read their own resets", async () => {
    await h.asUser(alice);
    await h.db.query("insert into public.trusted_device_resets (user_id) values ($1)", [alice]);
    expect(await h.rows("select id from public.trusted_device_resets")).toHaveLength(1);
  });

  it("keeps one member's resets from another, in both directions", async () => {
    await h.asUser(alice);
    await h.db.query("insert into public.trusted_device_resets (user_id) values ($1)", [alice]);
    await h.asUser(bob);
    expect(await h.rows("select id from public.trusted_device_resets")).toHaveLength(0);
    expect(await h.failure("insert into public.trusted_device_resets (user_id) values ('" + alice + "')")).toMatch(/row-level security/);
  });

  it("cannot be changed, deleted or given a chosen time", async () => {
    await h.asUser(alice);
    await h.db.query("insert into public.trusted_device_resets (user_id) values ($1)", [alice]);
    expect(await h.failure("update public.trusted_device_resets set at = now() where user_id = '" + alice + "'")).toMatch(/permission denied/);
    expect(await h.failure("delete from public.trusted_device_resets where user_id = '" + alice + "'")).toMatch(/permission denied/);
    expect(await h.failure("insert into public.trusted_device_resets (user_id, at) values ('" + alice + "', now() - interval '1 year')")).toMatch(/permission denied/);
  });

  it("is closed to signed-out visitors", async () => {
    await h.asUser(null);
    expect(await h.failure("select id from public.trusted_device_resets")).toMatch(/permission denied/);
  });
});
