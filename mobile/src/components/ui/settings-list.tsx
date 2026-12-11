import { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../../theme";
import { Icon } from "./icon";
import { PressableScale } from "./pressable-scale";
import { Text } from "./text";

/**
 * Grouped settings rows: an uppercase section header, a card of rows divided by hairlines, and
 * an explanatory footer underneath. The shape iOS has used for its own settings for years.
 *
 * **Why this is React Native and not `@expo/ui`'s `FieldGroup`/`ListItem`,** which look like the
 * obvious answer and were tried first:
 *
 *  1. `FieldGroup` is a SwiftUI `Form` -- its own documentation calls it "a scrollable
 *     container". Every screen here already sits inside `Screen`'s `ScrollView`, so several
 *     Forms stacked in one meant nesting scroll views and asking `Host matchContents` to measure
 *     a container that has no intrinsic height. Using it as designed would mean making the Form
 *     the screen's scroll root, which would give up the safe areas, keyboard avoidance and
 *     pull-to-refresh that `Screen` owns for every other screen.
 *  2. `ListItem`'s iOS build wraps the leading and trailing slots in `RNHostView` but passes the
 *     headline straight into a SwiftUI `VStack`. A React Native `<Text>` there is not a SwiftUI
 *     view, so the label would have rendered wrong, or not at all, on the one platform that
 *     matters. Nothing on web would have shown it: there `ListItem` is React Native already.
 *  3. That web build hardcodes its own greys (`colors.gray[900]`, `colors.background`), so the
 *     groups were drawing off-palette and outside `theme.test.ts`'s contrast checks.
 *
 * None of that is a fault in `@expo/ui` -- it is the wrong component for a row group inside an
 * existing scroll view. Bounded controls still belong to it: `Segmented` is a real
 * `UISegmentedControl` and the verification sheet is a real `BottomSheet`, both of which have an
 * intrinsic size, which is what `Host matchContents` is for.
 *
 * The row metrics below match SwiftUI's own `Form`: 48pt minimum height so a one-line row does
 * not collapse to its text, and 16pt horizontal insets.
 */

/** SwiftUI `Form` gives a single-line row this height; `MIN_TAP` (44) is the floor, not the look. */
const ROW_HEIGHT = 48;

export type SettingsRowProps = {
  label: string;
  /** A second line under the label: what this row is for. */
  detail?: string;
  /** A read-only value, greyed at the right, the way iOS shows a setting's current state. */
  value?: string;
  onPress?: () => void;
  /** Shows the chevron that means "this opens another screen". */
  navigates?: boolean;
  /** Leaves for the website. Marked with the system's "out of the box" symbol instead. */
  external?: boolean;
  /** Anything custom on the right. Wins over `value`, `navigates` and `external`. */
  trailing?: ReactNode;
};

export function SettingsRow({
  label,
  detail,
  value,
  onPress,
  navigates = false,
  external = false,
  trailing,
}: SettingsRowProps) {
  const theme = useTheme();

  // A chevron and an outward arrow are different promises -- "opens a screen here" against
  // "leaves the app" -- and iOS users already read them as different. Never show both.
  const right =
    trailing ??
    (value !== undefined ? (
      <Text variant="small" tone="muted" numberOfLines={1}>
        {value}
      </Text>
    ) : external ? (
      <Icon sf="arrow.up.right" md="open-in-new" size="sm" color={theme.color.muted} />
    ) : navigates ? (
      <Icon sf="chevron.right" md="chevron-right" size="sm" color={theme.color.muted} />
    ) : null);

  const body = (
    <View style={styles.row}>
      <View style={styles.labels}>
        <Text>{label}</Text>
        {detail ? (
          <Text variant="small" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );

  // A row with nowhere to go is not a button, so it gets no press feedback and no button role.
  if (!onPress) return body;

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.99}
      haptic={false}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityHint={external ? "Opens the Medyra website" : undefined}
    >
      {body}
    </PressableScale>
  );
}

/**
 * A titled group of rows with optional explanatory text underneath.
 *
 * The footer is not decoration. Several of these groups carry statements the product requires --
 * what verification covers, that the policy pages are drafts, that no automated moderation
 * exists -- and iOS puts exactly that kind of caveat in a section footer, which is why it maps
 * so cleanly. Moving a row out of a group without carrying its footer deletes a promise.
 */
export function SettingsGroup({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  // Hairlines are drawn between rows, never above the first or below the last, so the card's
  // own border is the only edge.
  const rows = Array.isArray(children) ? children.flat() : [children];
  const visible = rows.filter(Boolean);

  return (
    <View style={styles.group}>
      {title ? (
        <Text variant="tiny" tone="muted" style={styles.title}>
          {title.toUpperCase()}
        </Text>
      ) : null}

      <View
        style={[
          styles.card,
          { backgroundColor: theme.color.surface, borderColor: theme.color.border },
        ]}
      >
        {/* A group's rows are a fixed, ordered list, so the index is a stable key. */}
        {visible.map((row, index) => (
          <View key={index}>
            {index > 0 ? (
              <View style={[styles.divider, { backgroundColor: theme.color.border }]} />
            ) : null}
            {row}
          </View>
        ))}
      </View>

      {footer ? (
        <Text variant="tiny" tone="muted" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  title: { paddingHorizontal: space.lg, letterSpacing: 0.5 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  row: {
    minHeight: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  labels: { flex: 1, gap: 2 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: space.lg },
  footer: { paddingHorizontal: space.lg },
});
