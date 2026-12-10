import { Platform } from "react-native";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { iconSize, useTheme } from "../../theme";

type Size = keyof typeof iconSize;

export type IconProps = {
  /** An SF Symbol name, used on iOS. */
  sf: SymbolViewProps["name"];
  /** The Material Icons name used everywhere else. */
  md: keyof typeof MaterialIcons.glyphMap;
  size?: Size;
  color?: string;
  /** Icons are decorative by default; the control around them carries the label. */
  label?: string;
};

/**
 * SF Symbols on iOS, Material Icons elsewhere. Two names per icon is the price of looking native
 * on the platform this app is built for while staying runnable on Android and on web.
 *
 * An icon is never the only thing that conveys meaning: every control that uses one either has a
 * visible label beside it or an `accessibilityLabel` on the pressable itself.
 */
export function Icon({ sf, md, size = "md", color, label }: IconProps) {
  const theme = useTheme();
  const px = iconSize[size];
  const tint = color ?? theme.color.ink;

  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={sf}
        size={px}
        tintColor={tint}
        type="hierarchical"
        accessibilityLabel={label}
        accessibilityElementsHidden={label === undefined}
        importantForAccessibility={label === undefined ? "no-hide-descendants" : "yes"}
      />
    );
  }
  return (
    <MaterialIcons
      name={md}
      size={px}
      color={tint}
      accessibilityLabel={label}
      accessibilityElementsHidden={label === undefined}
    />
  );
}
