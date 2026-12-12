import { type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, space, useTheme } from "../../theme";

export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.color.surface, borderColor: theme.color.border },
        theme.shadow.card,
        padded && styles.padded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A quieter block for notices and inset rows: no shadow, tinted fill. */
export function Panel({
  children,
  tone = "sand",
  style,
}: {
  children: ReactNode;
  tone?: "sand" | "tint";
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const bg = tone === "tint" ? theme.color.tint : theme.color.sand;
  const border = tone === "tint" ? theme.color.tintBorder : theme.color.border;
  return (
    <View style={[styles.card, styles.padded, { backgroundColor: bg, borderColor: border }, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  padded: { padding: space.lg, gap: space.sm },
});
