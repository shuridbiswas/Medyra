import {
  COMMENT_MAX_LENGTH,
  POST_CATEGORIES,
  POST_MAX_LENGTH,
  categoryLabel,
  cursorOf,
  writeError,
  type FeedPost,
} from "./api";

/**
 * These are the numbers and strings the database also enforces. A mobile build that disagrees
 * with the SQL would let a member type a post the server then refuses, so they are pinned here
 * and the values are copied from `src/features/feed/options.ts` on the web side.
 */
describe("feed limits match the web app and the database", () => {
  it("has the seven categories, in the web app's order", () => {
    expect(POST_CATEGORIES.map((c) => c.value)).toEqual([
      "general_discussion",
      "academic_life",
      "career_journey",
      "professional_advice",
      "research_knowledge",
      "personal_achievement",
      "questions",
    ]);
  });

  it("uses the same length limits as the CHECK constraints", () => {
    expect(POST_MAX_LENGTH).toBe(3000);
    expect(COMMENT_MAX_LENGTH).toBe(1000);
  });

  it("gives every category a label, and falls back rather than showing a raw value", () => {
    for (const { value, label } of POST_CATEGORIES) {
      expect(categoryLabel(value)).toBe(label);
      expect(label).not.toBe("");
    }
    expect(categoryLabel("a_category_added_later")).toBeTruthy();
  });
});

describe("cursorOf", () => {
  it("builds the keyset cursor the server validates", () => {
    const post = {
      id: "0b7d2c1e-0000-4000-8000-000000000001",
      created_at: "2026-12-01T10:30:00.000Z",
    } as FeedPost;
    expect(cursorOf(post)).toBe(
      "2026-12-01T10:30:00.000Z|0b7d2c1e-0000-4000-8000-000000000001",
    );
  });
});

describe("writeError", () => {
  it("reports a rate limit as a rate limit", () => {
    expect(writeError("P0001", "post")).toMatch(/last hour/);
  });

  it("gives one sentence for every refusal, so a block is never revealed", () => {
    // 42501 is row level security; 23503 a missing row. A suspended member, a member who blocked
    // you, a deleted post and an unrecorded second step all land here, and they must be
    // indistinguishable -- otherwise the app confirms that someone blocked you.
    const rls = writeError("42501", "post");
    const missing = writeError("23503", "post");
    expect(rls).toBe(missing);
    expect(rls).not.toMatch(/block|suspend|ban|deleted|permission|policy/i);
  });

  it("does not leak a database code to the member", () => {
    for (const code of ["42501", "23503", "P0001", "23505", undefined]) {
      const message = writeError(code, "post");
      expect(message).not.toMatch(/\d{5}|PGRST|row level/i);
    }
  });
});
