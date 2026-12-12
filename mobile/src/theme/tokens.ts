/**
 * Medyra's design tokens for iOS.
 *
 * The light palette is the web app's, converted from the `oklch()` values in
 * `src/app/globals.css` to hex because React Native cannot parse `oklch`. The conversion was
 * done with the standard Oklab matrices and checked against the browser's rendering; if a token
 * changes on the web, convert it here too. These are a copy, not a reference, and nothing warns
 * when they drift. `src/theme/tokens.test.ts` pins the hex values so an accidental edit is caught.
 *
 * The DARK palette has no counterpart on the web -- the website is light only. It is new design
 * work for this app, derived from the same maroon ramp, and it has not been reviewed against the
 * brand. Every foreground/background pair used in the app is measured in the test file and must
 * stay at or above 4.5:1.
 */

/** The maroon ramp, shared by both themes. Converted from the web's `--maroon-*`. */
export const maroon = {
  50: "#fff4f5",
  100: "#ffe8eb",
  200: "#fdd1d6",
  500: "#c33d53",
  600: "#9d2036",
  700: "#821829",
  800: "#62141f",
  900: "#271516",
} as const;

export type Palette = {
  /** Page background. */
  canvas: string;
  /** Cards and anything raised off the canvas. */
  surface: string;
  /** A quieter fill for notices, chips and inset rows. */
  sand: string;
  /** Body text. */
  ink: string;
  /** Secondary text: timestamps, hints, counts. */
  muted: string;
  /** Decorative hairlines: the line between two rows, a card's edge. */
  border: string;
  /**
   * The outline of a control a member has to find and tap -- a text input above all. Kept apart
   * from `border` because WCAG 1.4.11 asks 3:1 of a control's own boundary, and a hairline faint
   * enough to be tasteful between rows is not findable as the edge of a field. `src/theme` has
   * a contrast test for both.
   */
  borderStrong: string;
  /** The brand colour for filled buttons. `onPrimary` goes on top of it. */
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  /** The brand colour for text and icons on the canvas: links, active tabs. */
  accent: string;
  /** Headings. */
  heading: string;
  /** Tinted blocks (notices, selected chips) and the text that goes on them. */
  tint: string;
  tintBorder: string;
  onTint: string;
  /** Errors, and destructive actions. */
  danger: string;
  /** A flat placeholder behind an avatar or cover that has not loaded. */
  placeholder: string;
};

export const lightPalette: Palette = {
  canvas: "#fffdfd",
  surface: "#ffffff",
  sand: "#fbf2f3",
  ink: "#251617",
  muted: "#68595a",
  border: "#eae2e3",
  borderStrong: "#9c8386",
  primary: maroon[700],
  primaryPressed: maroon[800],
  onPrimary: "#ffffff",
  accent: maroon[700],
  heading: maroon[900],
  tint: maroon[50],
  tintBorder: maroon[200],
  onTint: maroon[900],
  danger: "#e7000b",
  placeholder: "#f1e7e8",
};

export const darkPalette: Palette = {
  canvas: "#141011",
  surface: "#1d1718",
  sand: "#241d1e",
  ink: "#f7f1f2",
  muted: "#b3a5a6",
  border: "#332a2b",
  borderStrong: "#7a6467",
  // A mid maroon, not the web's maroon-700: on a dark canvas the darker fill reads as a hole.
  primary: maroon[500],
  primaryPressed: maroon[600],
  onPrimary: "#ffffff",
  accent: "#eba0a5",
  heading: "#f7f1f2",
  tint: "#2a2021",
  tintBorder: "#3d3031",
  onTint: maroon[100],
  // The web's red is too dark to read on a dark canvas.
  danger: "#ff6b6b",
  placeholder: "#2a2122",
};

/** A 4-point scale. Screen padding is `lg`; the gap between cards is `md`. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Icon sizes, in the two places icons appear: inline with text, and as a tap target. */
/** `xs` is for a glyph inside something else -- a badge on an avatar -- not for a control. */
export const iconSize = { xs: 12, sm: 16, md: 20, lg: 24, xl: 32 } as const;

/** The minimum tap target Apple asks for. Anything pressable is at least this tall. */
export const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;
export const MIN_TAP = 44;

/**
 * Two shadows only, both soft. The brand is "restrained shadows", and more than two levels on
 * one screen reads as a template rather than a product.
 */
export const shadow = {
  card: {
    shadowColor: "#251617",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  raised: {
    shadowColor: "#251617",
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
} as const;

/** On dark, a shadow is invisible; depth comes from the border instead. */
export const noShadow = {
  shadowOpacity: 0,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 0 },
  elevation: 0,
} as const;

export const duration = { fast: 120, normal: 200, slow: 320 } as const;

/**
 * Springs, for anything the finger is touching.
 *
 * A duration-and-damping spring rather than mass/stiffness: the two numbers say what you
 * actually want (how long, how bouncy) instead of describing a physics rig you then tune by
 * guesswork. `dampingRatio: 1` is critically damped -- it settles without overshooting, which
 * is what a press should do. `press` is deliberately faster than `duration.fast`: feedback
 * under a finger has to feel immediate, not animated.
 *
 * Anything here is a *response to touch*. Entrances and exits use `duration` above.
 */
export const spring = {
  /** Scale and opacity while a control is held. */
  press: { duration: 140, dampingRatio: 1 },
  /** Letting go: a trace of overshoot, so the control feels sprung rather than switched. */
  release: { duration: 320, dampingRatio: 0.72 },
} as const;

/** How far a pressed control shrinks. Small on purpose -- iOS barely moves, it just responds. */
export const PRESS_SCALE = 0.97;

export const fontFamily = {
  heading: "PlusJakartaSans_700Bold",
  headingSemi: "PlusJakartaSans_600SemiBold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
} as const;

/**
 * The type scale. Sizes are unscaled points: React Native's `Text` scales them with the reader's
 * Dynamic Type setting by default, and nothing in this app turns that off, so every layout has
 * to survive large text. `lineHeight` is left proportional for the same reason.
 */
export const type = {
  display: { fontFamily: fontFamily.heading, fontSize: 32, lineHeight: 38 },
  title: { fontFamily: fontFamily.heading, fontSize: 25, lineHeight: 31 },
  heading: { fontFamily: fontFamily.headingSemi, fontSize: 19, lineHeight: 25 },
  subheading: { fontFamily: fontFamily.headingSemi, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fontFamily.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fontFamily.bodySemi, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fontFamily.bodySemi, fontSize: 13, lineHeight: 18 },
  small: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 19 },
  tiny: { fontFamily: fontFamily.bodyMedium, fontSize: 11, lineHeight: 15 },
} as const;

export type TypeScale = typeof type;
export type TypeName = keyof TypeScale;
