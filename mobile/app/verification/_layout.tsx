import { Stack } from "expo-router";
import { useTheme } from "../../src/theme";

/**
 * Verification is a pushed stack, not a tab: it is a task a member finishes and leaves, and it
 * should keep the back button to wherever they came from (the setup banner, Settings, or their
 * profile).
 */
export default function VerificationLayout() {
  const theme = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.surface },
        headerTintColor: theme.color.accent,
        headerTitleStyle: { color: theme.color.heading },
        contentStyle: { backgroundColor: theme.color.canvas },
      }}
    />
  );
}
