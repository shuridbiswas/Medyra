import { StyleSheet, View } from "react-native";
import { space, useTheme } from "../theme";
import { Icon } from "./ui/icon";
import { Text } from "./ui/text";

/**
 * The same three statements the web app's `SafetyNotice` makes, kept word for word. They are
 * honesty requirements, not decoration: do not shorten them because the screen is small, and
 * change them only in the same commit as the behaviour they describe.
 *
 * `compact` drops the second sentence for the version shown under a list, exactly as on the web.
 */
export function SafetyNotice({ compact = false }: { compact?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessibilityRole="summary">
      <Icon sf="exclamationmark.shield" md="gpp-maybe" size="sm" color={theme.color.accent} />
      <View style={styles.body}>
        <Text variant="tiny" tone="heading">
          Never share identifiable patient information.
        </Text>
        <Text variant="tiny" tone="muted">
          Posts are written by members and are not verified medical advice.
          {compact
            ? ""
            : " Member identities are not verified yet and posts are not automatically moderated."}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  body: { flex: 1, gap: 2 },
});
