import { type ReactNode } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MIN_TAP, radius, space, useTheme } from "../../theme";
import { PressableScale } from "./pressable-scale";
import { Text } from "./text";

type Variant = "primary" | "secondary" | "quiet" | "danger";

export type ButtonProps = Omit<PressableProps, "style" | "children"> & {
  label: string;
  variant?: Variant;
  busy?: boolean;
  /** Fills the width of its parent. Primary actions on a form usually should. */
  block?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** A light tap on press. Off for anything that fires repeatedly, like paging. */
  haptic?: boolean;
};

export function Button({
  label,
  variant = "primary",
  busy = false,
  block = false,
  icon,
  disabled,
  style,
  haptic = true,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const { color } = theme;
  const off = disabled || busy;

  // No pressed colour. A native button does not change hue under the finger -- it dips and
  // dims, which `PressableScale` does on the UI thread. Swapping the background on press is a
  // hover state wearing a touch costume, and it arrives a render late.
  const fills: Record<Variant, { bg: string; border: string; tone: "onPrimary" | "accent" | "danger" }> = {
    primary: { bg: color.primary, border: "transparent", tone: "onPrimary" },
    secondary: { bg: "transparent", border: color.primary, tone: "accent" },
    quiet: { bg: "transparent", border: "transparent", tone: "accent" },
    danger: { bg: "transparent", border: color.danger, tone: "danger" },
  };
  const fill = fills[variant];

  return (
    <PressableScale
      accessibilityRole="button"
      // Named explicitly rather than left to the child text: while `busy` the label is replaced
      // by a spinner, and without this the button would lose its name exactly when a screen
      // reader user most needs to know which action is in flight.
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      haptic={haptic}
      style={[
        styles.base,
        {
          backgroundColor: fill.bg,
          borderColor: fill.border,
          borderWidth: fill.border === "transparent" ? 0 : 1,
        },
        block && styles.block,
        off && styles.off,
        style,
      ]}
      {...rest}
    >
      {busy ? (
        <ActivityIndicator
          color={variant === "primary" ? color.onPrimary : color.accent}
          size="small"
        />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text variant="bodyStrong" tone={fill.tone}>
            {label}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TAP,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    alignItems: "center",
    justifyContent: "center",
  },
  block: { alignSelf: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  // Dimmed rather than greyed out: the label stays readable, which matters when the reason a
  // button is disabled is shown next to it.
  off: { opacity: 0.45 },
});
