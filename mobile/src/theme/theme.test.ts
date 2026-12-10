import { MIN_TAP, darkPalette, lightPalette, maroon, type Palette } from "./tokens";

/**
 * Contrast is a requirement, not a preference (CLAUDE.md: "4.5:1 contrast"). The website has no
 * dark mode, so the dark palette here is new and nothing upstream has ever checked it. This test
 * is that check, and it runs on every commit.
 */
function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.replace(/./g, (c) => c + c) : value;
  const channel = (i: number) => {
    const srgb = parseInt(full.slice(i * 2, i * 2 + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function ratio(a: string, b: string): number {
  const light = Math.max(luminance(a), luminance(b));
  const dark = Math.min(luminance(a), luminance(b));
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Every text pair the app actually draws. Note which token does which job: `accent` is the brand
 * colour for *text* (links, a secondary button's label, an active tab) and `primary` is the fill
 * of a filled button, which only ever carries `onPrimary`. Drawing text in `primary` on the
 * canvas would fail in dark mode, which is why the two are separate tokens.
 */
const textPairs = (p: Palette): [string, string, string][] => [
  ["body text on the page", p.ink, p.canvas],
  ["body text on a card", p.ink, p.surface],
  ["body text on a sand panel", p.ink, p.sand],
  ["a heading", p.heading, p.canvas],
  ["secondary text on the page", p.muted, p.canvas],
  ["secondary text on a card", p.muted, p.surface],
  ["secondary text on a sand panel", p.muted, p.sand],
  ["a link or secondary button label", p.accent, p.canvas],
  ["a link on a card", p.accent, p.surface],
  ["the label on a filled button", p.onPrimary, p.primary],
  ["the label on a selected chip", p.onPrimary, p.primary],
  ["an error message", p.danger, p.canvas],
  ["an error message on a card", p.danger, p.surface],
  ["text on a tinted panel", p.onTint, p.tint],
];

/**
 * Non-text pairs. WCAG asks 3:1 of a control's own boundary, not 4.5:1: these are a button
 * outline, a chip fill and the onboarding progress ticks, never a letter.
 */
const uiPairs = (p: Palette): [string, string, string][] => [
  ["a secondary button's outline", p.primary, p.canvas],
  ["a filled chip against the page", p.primary, p.canvas],
  ["an input outline on a card", p.borderStrong, p.surface],
  ["an input outline on the page", p.borderStrong, p.canvas],
  ["an unselected chip's outline", p.borderStrong, p.surface],
];

/**
 * Decorative hairlines -- a card's edge, the rule above a post's actions, the ring round an
 * avatar. These are not how a control is found, so 3:1 would make them heavy-handed; they only
 * have to be visible at all, which a flat token cannot be if it matches its background.
 */
const hairlines = (p: Palette): [string, string, string][] => [
  ["a card's edge", p.border, p.canvas],
  ["a rule inside a card", p.border, p.surface],
  ["a tinted panel's edge", p.tintBorder, p.tint],
];

describe.each([
  ["light", lightPalette],
  ["dark", darkPalette],
])("%s palette", (_name, palette) => {
  it.each(textPairs(palette))("%s reaches 4.5:1", (_what, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(uiPairs(palette))("%s reaches 3:1", (_what, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it.each(hairlines(palette))("%s is at least visible", (_what, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThan(1.1);
  });

  it("is written in hex, because React Native cannot parse the web's oklch()", () => {
    for (const [key, value] of Object.entries(palette)) {
      if (typeof value !== "string") continue;
      expect(value).toMatch(/^#[0-9a-f]{3,8}$/i);
      expect(`${key}=${value}`).not.toMatch(/oklch|var\(|hsl/);
    }
  });
});

describe("the maroon ramp", () => {
  it("has the eight steps the web tokens define", () => {
    expect(Object.keys(maroon).map(Number).sort((a, b) => a - b)).toEqual([
      50, 100, 200, 500, 600, 700, 800, 900,
    ]);
  });

  it("gets darker as the number goes up", () => {
    const steps = Object.keys(maroon)
      .map(Number)
      .sort((a, b) => a - b)
      .map((step) => luminance(maroon[step as keyof typeof maroon]));
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeLessThan(steps[i - 1]!);
    }
  });
});

describe("tap targets", () => {
  it("never goes below Apple's 44pt minimum", () => {
    expect(MIN_TAP).toBeGreaterThanOrEqual(44);
  });
});
