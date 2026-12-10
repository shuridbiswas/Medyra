import { useId } from "react";
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { MIN_TAP, radius, space, useTheme } from "../../theme";
import { Text } from "./text";

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  /** Shown under the field, in muted text, when there is no error. */
  hint?: string;
  error?: string;
  /** Characters used / allowed. Drawn beside the label; turns red past the limit. */
  counter?: { value: number; max: number };
  style?: StyleProp<ViewStyle>;
};

/**
 * A labelled text input. Always controlled by the caller: React 19 resets an uncontrolled form
 * after submit, which on a failed post would silently throw away what the member typed -- the
 * same reason the web composer is controlled.
 */
export function TextField({
  label,
  hint,
  error,
  counter,
  style,
  multiline,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  const { color } = theme;
  const id = useId();
  const over = counter ? counter.value > counter.max : false;

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.labelRow}>
        <Text variant="label" tone="heading" nativeID={id}>
          {label}
        </Text>
        {counter ? (
          <Text variant="tiny" tone={over ? "danger" : "muted"}>
            {counter.value}/{counter.max}
          </Text>
        ) : null}
      </View>
      <TextInput
        accessibilityLabelledBy={id}
        accessibilityLabel={label}
        multiline={multiline}
        placeholderTextColor={color.muted}
        // Follows the system appearance, so the keyboard does not flash white over a dark screen.
        keyboardAppearance={theme.scheme}
        style={[
          styles.input,
          {
            backgroundColor: color.surface,
            borderColor: error ? color.danger : color.borderStrong,
            color: color.ink,
            ...theme.type.body,
            // 16pt or more, or iOS zooms the page on focus in the web build.
            fontSize: 16,
          },
          multiline && styles.multiline,
        ]}
        {...rest}
      />
      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  input: {
    minHeight: MIN_TAP,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  multiline: { minHeight: 120, textAlignVertical: "top" },
});
