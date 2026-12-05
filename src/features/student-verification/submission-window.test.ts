// @vitest-environment node
import { describe, expect, it } from "vitest";
import { submissionDeadline, withinSubmissionWindow } from "@/features/student-verification/machine";
import { submissionWindowNote } from "@/features/student-verification/content";

describe("submissionDeadline", () => {
  it("adds the grace window to the join date", () => {
    expect(submissionDeadline("2026-01-01T00:00:00.000Z", 60).toISOString()).toBe("2026-03-02T00:00:00.000Z");
  });

  it("accepts a Date and does not mutate it", () => {
    const joined = new Date("2026-01-01T12:30:00.000Z");
    const deadline = submissionDeadline(joined, 60);
    expect(joined.toISOString()).toBe("2026-01-01T12:30:00.000Z");
    expect(deadline.toISOString()).toBe("2026-03-02T12:30:00.000Z");
  });

  it("crosses a leap day correctly", () => {
    // 2028 is a leap year, so 60 days from 1 Jan lands a day earlier in March than in 2026.
    expect(submissionDeadline("2028-01-01T00:00:00.000Z", 60).toISOString()).toBe("2028-03-01T00:00:00.000Z");
  });

  it("rejects an unusable join date or grace window", () => {
    expect(() => submissionDeadline("not a date", 60)).toThrow(RangeError);
    expect(() => submissionDeadline("2026-01-01T00:00:00.000Z", 0)).toThrow(RangeError);
    expect(() => submissionDeadline("2026-01-01T00:00:00.000Z", 1.5)).toThrow(RangeError);
  });
});

describe("withinSubmissionWindow", () => {
  const deadline = new Date("2026-03-02T00:00:00.000Z");

  it("is open before and exactly at the deadline, closed after", () => {
    expect(withinSubmissionWindow(deadline, new Date("2026-03-01T23:59:59.000Z"))).toBe(true);
    expect(withinSubmissionWindow(deadline, deadline)).toBe(true);
    expect(withinSubmissionWindow(deadline, new Date("2026-03-02T00:00:01.000Z"))).toBe(false);
  });
});

describe("submissionWindowNote", () => {
  it("states the window and that nothing is removed, in both languages", () => {
    const en = submissionWindowNote(60, "en");
    expect(en).toContain("60 days");
    expect(en).toContain("Nothing is removed");
    expect(en).toContain("Not Verified");

    const fr = submissionWindowNote(60, "fr");
    expect(fr).toContain("60 jours");
    expect(fr).toContain("Rien n'est supprimé");
  });
});
