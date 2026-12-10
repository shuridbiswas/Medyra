import { type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { space, useTheme } from "../../theme";
import { Button } from "./button";
import { Panel } from "./card";
import { Text } from "./text";

/** The whole screen, while the first page of something is on its way. */
export function Loading({ label = "Loading" }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={theme.color.accent} />
    </View>
  );
}

/**
 * Nothing to show, and that is not a failure. Always says what would appear here and, where
 * there is one, offers the action that would fill it.
 */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.block}>
      <Text variant="heading" tone="heading" center>
        {title}
      </Text>
      <Text variant="body" tone="muted" center>
        {body}
      </Text>
      {action}
    </View>
  );
}

/**
 * Something went wrong. A retry is offered whenever the caller can retry, because the commonest
 * cause on a phone is a network that came back a second later.
 */
export function ErrorNotice({
  message,
  onRetry,
  title = "That didn't work",
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <Panel tone="tint" style={styles.panel}>
      <Text variant="bodyStrong" tone="onTint" accessibilityLiveRegion="polite">
        {title}
      </Text>
      <Text variant="small" tone="onTint">
        {message}
      </Text>
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  block: { padding: space.xl, gap: space.sm, alignItems: "center" },
  panel: { gap: space.sm },
});
