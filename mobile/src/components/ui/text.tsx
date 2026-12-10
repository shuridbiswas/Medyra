import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";
import { type TypeName, useTheme } from "../../theme";

type Tone = "default" | "muted" | "heading" | "accent" | "danger" | "onPrimary" | "onTint";

export type TextProps = RNTextProps & {
  /** A name from the type scale. Never set `fontSize` by hand. */
  variant?: TypeName;
  tone?: Tone;
  center?: boolean;
};

/**
 * Every piece of text in the app goes through here, so the brand faces and the type scale are
 * applied in one place. `allowFontScaling` is deliberately left at its default (true): the
 * reader's Dynamic Type setting is honoured and the layouts are built to stretch.
 */
export function Text({ variant = "body", tone = "default", center, style, ...rest }: TextProps) {
  const theme = useTheme();
  const { type, color } = theme;

  const tones: Record<Tone, string> = {
    default: color.ink,
    muted: color.muted,
    heading: color.heading,
    accent: color.accent,
    danger: color.danger,
    onPrimary: color.onPrimary,
    onTint: color.onTint,
  };

  const base: TextStyle = {
    ...type[variant],
    color: tones[tone],
    ...(center ? { textAlign: "center" as const } : null),
  };
  return <RNText {...rest} style={[base, style]} />;
}
