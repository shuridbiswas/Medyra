/**
 * Brand tokens, converted from the web app's `oklch()` values in `src/app/globals.css` to hex,
 * because React Native cannot parse `oklch`. If a token changes there, convert it here too —
 * these are a copy, not a reference, and nothing warns when they drift.
 */
export const color = {
  ink: "#251617",
  canvas: "#fffdfd",
  surface: "#ffffff",
  sand: "#fbf2f3",
  clay: "#eba0a5",
  maroon50: "#fff4f5",
  maroon100: "#ffe8eb",
  maroon200: "#fdd1d6",
  maroon500: "#c33d53",
  maroon600: "#9d2036",
  maroon700: "#821829",
  maroon800: "#62141f",
  maroon900: "#271516",
  border: "#eae2e3",
  mutedForeground: "#68595a",
  destructive: "#e7000b",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/**
 * Plus Jakarta Sans (headings) and Inter (body) are the brand faces. Loading them needs
 * `expo-font` and the font files, which are not here yet, so these fall back to the system
 * face. Do not describe the app as on-brand typographically until they are loaded.
 */
export const text = {
  title: { fontSize: 26, fontWeight: "700", color: color.maroon900 },
  heading: { fontSize: 19, fontWeight: "600", color: color.maroon900 },
  body: { fontSize: 15, lineHeight: 22, color: color.ink },
  small: { fontSize: 13, color: color.mutedForeground },
  tiny: { fontSize: 11, color: color.mutedForeground },
} as const;
