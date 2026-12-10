import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Platform, useColorScheme } from "react-native";
import {
  darkPalette,
  lightPalette,
  noShadow,
  shadow as shadowTokens,
  type as typeScale,
  type Palette,
  type TypeScale,
} from "./tokens";

export * from "./tokens";

export type Theme = {
  scheme: "light" | "dark";
  color: Palette;
  /** The type scale, so a component needs only `useTheme()` to style text. */
  type: TypeScale;
  /** `shadow.card` / `shadow.raised`, flattened to nothing on dark where a shadow cannot be seen. */
  shadow: { card: object; raised: object };
};

function build(scheme: "light" | "dark"): Theme {
  const dark = scheme === "dark";
  return {
    scheme,
    color: dark ? darkPalette : lightPalette,
    type: typeScale,
    shadow: dark
      ? { card: noShadow, raised: noShadow }
      : { card: shadowTokens.card, raised: shadowTokens.raised },
  };
}

const lightTheme = build("light");
const darkTheme = build("dark");

const ThemeContext = createContext<Theme>(lightTheme);

/**
 * Follows the system appearance. There is no in-app light/dark switch: iOS members expect the
 * system setting to be obeyed, and a second control that can disagree with it is a bug factory.
 *
 * `override` exists for tests and for previewing both palettes, not for a user-facing toggle.
 */
export function ThemeProvider({
  children,
  override,
}: {
  children: ReactNode;
  override?: "light" | "dark";
}) {
  const system = useColorScheme();
  const scheme = override ?? (system === "dark" ? "dark" : "light");
  const theme = useMemo(() => (scheme === "dark" ? darkTheme : lightTheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): Theme => useContext(ThemeContext);

/** For the few places that need a palette outside a component (navigation options). */
export const paletteFor = (scheme: "light" | "dark" | null | undefined): Palette =>
  scheme === "dark" ? darkPalette : lightPalette;

/**
 * Whether the platform supports the native sheet and tab chrome this app asks for. Android gets
 * the same screens with the Material equivalents; web (used only for a quick look from a desktop)
 * gets plain stacks.
 */
export const isIOS = Platform.OS === "ios";
