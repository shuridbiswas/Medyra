import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, space, useTheme } from "../../theme";
import { PressableScale } from "./pressable-scale";
import { Text } from "./text";

/** A static label: a post's category, a field of study, the "Unverified" marker. */
export function Chip({
  label,
  tone = "neutral",
  style,
}: {
  label: string;
  tone?: "neutral" | "brand";
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const brand = tone === "brand";
  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: brand ? theme.color.tint : theme.color.sand,
          borderColor: brand ? theme.color.tintBorder : theme.color.border,
        },
        style,
      ]}
    >
      <Text variant="tiny" tone={brand ? "onTint" : "muted"}>
        {label}
      </Text>
    </View>
  );
}

export type ChoiceOption = { value: string; label: string };

/**
 * A row of selectable chips. Used for the feed's category filter and for single-choice
 * onboarding steps; `multiple` turns it into a checkbox group. Announced with the right role so
 * VoiceOver says "selected" rather than just reading the label.
 */
export function ChipChoice({
  options,
  selected,
  onSelect,
  multiple = false,
  scroll = false,
  label,
}: {
  options: readonly ChoiceOption[];
  selected: readonly string[];
  onSelect: (value: string) => void;
  multiple?: boolean;
  scroll?: boolean;
  label?: string;
}) {
  const theme = useTheme();

  const items = options.map((option) => {
    const on = selected.includes(option.value);
    return (
      <PressableScale
        key={option.value}
        onPress={() => onSelect(option.value)}
        // A filter chip can be tapped several times in a row while scanning options, so it
        // dips a little less than a button and skips the haptic -- a buzz per chip is noise.
        scaleTo={0.94}
        haptic={false}
        accessibilityRole={multiple ? "checkbox" : "radio"}
        accessibilityState={{ checked: on, selected: on }}
        accessibilityLabel={option.label}
        style={[
          styles.chip,
          styles.choice,
          {
            backgroundColor: on ? theme.color.primary : theme.color.surface,
            borderColor: on ? theme.color.primary : theme.color.borderStrong,
          },
        ]}
      >
        <Text variant="label" tone={on ? "onPrimary" : "default"}>
          {option.label}
        </Text>
      </PressableScale>
    );
  });

  if (scroll) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollRow}
        accessibilityRole={multiple ? undefined : "radiogroup"}
        accessibilityLabel={label}
      >
        {items}
      </ScrollView>
    );
  }
  return (
    <View
      style={styles.wrapRow}
      accessibilityRole={multiple ? undefined : "radiogroup"}
      accessibilityLabel={label}
    >
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    alignSelf: "flex-start",
  },
  // Taller than a static chip, because this one is tapped.
  choice: { paddingVertical: space.sm + 2, paddingHorizontal: space.lg, borderWidth: 1 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  scrollRow: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg },
});
