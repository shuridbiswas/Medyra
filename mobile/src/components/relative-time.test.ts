import { relativeTime } from "./relative-time";

const AT = Date.parse("2026-12-10T12:00:00.000Z");
const ago = (ms: number) => new Date(AT - ms).toISOString();

describe("relativeTime", () => {
  it("counts up through the units the web app uses", () => {
    expect(relativeTime(ago(5_000), AT)).toBe("just now");
    expect(relativeTime(ago(4 * 60_000), AT)).toBe("4 min");
    expect(relativeTime(ago(3 * 3_600_000), AT)).toBe("3 h");
    expect(relativeTime(ago(2 * 86_400_000), AT)).toBe("2 d");
  });

  it("switches to a date after a week rather than counting to '40 d'", () => {
    const old = relativeTime(ago(30 * 86_400_000), AT);
    expect(old).not.toMatch(/ d$|just now/);
    expect(old.length).toBeGreaterThan(0);
  });

  it("returns an empty string for an unparseable timestamp instead of 'NaN'", () => {
    expect(relativeTime("not a date", AT)).toBe("");
    expect(relativeTime("", AT)).toBe("");
  });

  it("does not show a negative age for a clock that is behind the server", () => {
    // A phone whose clock is a minute slow sees a post from the future.
    expect(relativeTime(new Date(AT + 60_000).toISOString(), AT)).toBe("just now");
  });
});
