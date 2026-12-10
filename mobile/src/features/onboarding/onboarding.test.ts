import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CAREER_STAGES,
  FIELDS,
  MEMBER_TYPES,
  PURPOSES,
  RESERVED_USERNAMES,
  labelOf,
  values,
} from "./options";
import { AVATAR_MAX_BYTES, STEP_SCHEMAS, STEP_TITLES, emptyDraft, validateStep } from "./schemas";

/**
 * Every value here is also a SQL CHECK constraint, and the same list exists in the web app. A
 * mobile build that offers a choice the database rejects produces an onboarding that cannot be
 * finished, so the lists are pinned and then compared against the web source directly.
 */
describe("option values match the database constraints", () => {
  it("offers the eight member types the constraint allows", () => {
    expect(values(MEMBER_TYPES)).toEqual([
      "undergraduate_student",
      "graduate_student",
      "recent_graduate",
      "healthcare_professional",
      "social_services_professional",
      "educator",
      "researcher",
      "other",
    ]);
  });

  it("offers the six career stages the constraint allows", () => {
    expect(values(CAREER_STAGES)).toEqual([
      "student",
      "new_graduate",
      "early_career",
      "mid_career",
      "senior",
      "other",
    ]);
  });

  it("covers the eleven disciplines the product is for", () => {
    expect(values(FIELDS)).toContain("nursing");
    expect(values(FIELDS)).toContain("social_work");
    expect(values(FIELDS)).toContain("speech_language_pathology");
    expect(values(FIELDS)).toHaveLength(11);
  });

  it("gives every option a non-empty label", () => {
    for (const list of [MEMBER_TYPES, FIELDS, CAREER_STAGES, PURPOSES]) {
      for (const option of list) {
        expect(option.label.trim()).not.toBe("");
        expect(labelOf(list, option.value)).toBe(option.label);
      }
    }
  });

  it("asks for no country, city or location, by design", () => {
    const text = JSON.stringify([MEMBER_TYPES, FIELDS, CAREER_STAGES, PURPOSES]).toLowerCase();
    expect(text).not.toMatch(/country|city|province|postal|location/);
  });

  it("reserves the names the web app reserves, including the old product name", () => {
    for (const name of ["edit", "profile", "settings", "login", "medoras", "medyra", "admin"]) {
      expect(RESERVED_USERNAMES).toContain(name);
    }
  });
});

/**
 * The mobile lists are a copy, not an import -- Metro cannot resolve outside `mobile/` and the
 * web file pulls in server-only code. A copy drifts silently, so this reads the web source as
 * text and checks that every value the app offers still appears in it. It fails if someone
 * renames an option on one platform only.
 */
describe("parity with the web app's option lists", () => {
  const webSource = readFileSync(
    join(__dirname, "..", "..", "..", "..", "src", "features", "onboarding", "options.ts"),
    "utf8",
  );

  it.each([
    ["member type", values(MEMBER_TYPES)],
    ["field", values(FIELDS)],
    ["career stage", values(CAREER_STAGES)],
    ["purpose", values(PURPOSES)],
  ])("every %s the app offers exists in the web app's list", (_label, list) => {
    for (const value of list) {
      expect(webSource).toContain(`"${value}"`);
    }
  });

  it("reserves nothing the web app does not also reserve", () => {
    for (const name of RESERVED_USERNAMES) {
      expect(webSource).toContain(`"${name}"`);
    }
  });
});

describe("the wizard", () => {
  it("has a title for every one of the five steps", () => {
    expect(STEP_SCHEMAS).toHaveLength(5);
    expect(STEP_TITLES).toHaveLength(5);
  });

  it("limits a photo to the avatars bucket's own 2 MB", () => {
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
  });

  it("refuses an empty first step rather than writing a half-finished profile", () => {
    const errors = validateStep(0, emptyDraft());
    expect(errors?.memberType).toBeTruthy();
  });

  it("accepts a first step that is filled in", () => {
    expect(validateStep(0, { ...emptyDraft(), memberType: "graduate_student" })).toBeNull();
  });

  it("requires at least one field and allows at most five", () => {
    const base = emptyDraft();
    expect(validateStep(1, base)?.fields).toBeTruthy();
    expect(validateStep(1, { ...base, fields: ["nursing"] })).toBeNull();
    expect(
      validateStep(1, {
        ...base,
        fields: ["nursing", "medicine", "psychology", "social_work", "pharmacy"],
      }),
    ).toBeNull();
    expect(
      validateStep(1, {
        ...base,
        fields: ["nursing", "medicine", "psychology", "social_work", "pharmacy", "audiology"],
      })?.fields,
    ).toBeTruthy();
  });

  it("reports a reserved username as a username problem, not a server error", () => {
    const draft = {
      ...emptyDraft(),
      username: "settings",
      headline: "Nursing student",
    };
    expect(validateStep(4, draft)?.username).toBeTruthy();
  });

  it("refuses a username the database constraint would reject", () => {
    for (const username of ["ada lovelace", "ada!", "ad", "ada-lovelace", "a".repeat(31)]) {
      const draft = { ...emptyDraft(), username, headline: "Nursing student" };
      expect(validateStep(4, draft)?.username).toBeTruthy();
    }
  });

  it("accepts the username shape the constraint allows", () => {
    const draft = { ...emptyDraft(), username: "ada_lovelace9", headline: "Nursing student" };
    expect(validateStep(4, draft)).toBeNull();
  });
});
