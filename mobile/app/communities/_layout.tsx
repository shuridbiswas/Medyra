import { Stack } from "expo-router";
import { useTheme } from "../../src/theme";

export default function CommunitiesLayout() {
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
