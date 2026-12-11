import { type ReactNode } from "react";
import { FieldGroup, Host, ListItem } from "@expo/ui";
import { Text as RNText } from "react-native";
import { useTheme } from "../../theme";
import { Icon } from "./icon";

export type SettingsRowProps = {
  label: string;
  /** The second line: what this row is for. */
  detail?: string;
  /** A read-only value, shown greyed at the right, the way iOS shows a setting's current state. */
  value?: string;
  onPress?: () => void;
  /** Shows the chevron that means "this opens somewhere else". */
  navigates?: boolean;
  /** Leaves the website. Shown with the system's own "opens elsewhere" symbol. */
  external?: boolean;
  /** Deletion and the like. Tints the label. */
  destructive?: boolean;
  trailing?: ReactNode;
};

/**
 * One row in a grouped settings list.
 *
 * On iOS this is a SwiftUI row inside a `Form` section: full-width, separators drawn by the
 * platform, the whole rectangle tappable including the gap between the label and the chevron.
 * Everywhere else `@expo/ui` falls back to a React Native row that looks the same.
 *
 * The chevron is passed rather than assumed. A row that opens a screen gets one; a row that
 * leaves for the website gets the system's "up and out of the box" symbol instead, because
 * those are different promises and iOS users read them as different.
 */
export function SettingsRow({
  label,
  detail,
  value,
  onPress,
  navigates = false,
  external = false,
  destructive = false,
  trailing,
}: SettingsRowProps) {
  const theme = useTheme();
  const indicator =
    trailing ??
    (value !== undefined ? (
      <RNText style={{ color: theme.color.muted }} numberOfLines={1}>
        {value}
      </RNText>
    ) : external ? (
      <Icon sf="arrow.up.right" md="open-in-new" size="sm" color={theme.color.muted} />
    ) : navigates ? (
      <Icon sf="chevron.right" md="chevron-right" size="sm" color={theme.color.muted} />
    ) : undefined);

  return (
    <ListItem
      onPress={onPress}
      supportingText={detail}
      trailing={indicator}
    >
      <RNText style={{ color: destructive ? theme.color.danger : theme.color.ink }}>
        {label}
      </RNText>
    </ListItem>
  );
}

/**
 * A titled group of settings rows, with optional explanatory text underneath.
 *
 * The footer is not decoration and it is not optional here by accident: several of these groups
 * carry statements the product requires -- what verification does and does not cover, that no
 * automated moderation exists, that the policy pages are drafts. iOS puts exactly that kind of
 * caveat in a section footer, which is why this maps so cleanly. Moving a group's rows without
 * carrying its footer would quietly delete a promise.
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
  return (
    <Host matchContents>
      <FieldGroup>
        <FieldGroup.Section title={title} titleUppercase>
          {children}
          {footer ? (
            <FieldGroup.SectionFooter>
              <RNText style={{ color: theme.color.muted, fontSize: 13, lineHeight: 18 }}>
                {footer}
              </RNText>
            </FieldGroup.SectionFooter>
          ) : null}
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
