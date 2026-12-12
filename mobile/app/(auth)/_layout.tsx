import { Stack } from "expo-router";
import { paletteFor } from "../../src/theme";
import { useColorScheme } from "react-native";

/**
 * The signed-out stack. Headers are large and transparent so these screens read as part of the
 * welcome flow rather than as settings pages.
 */
export default function AuthLayout() {
  const palette = paletteFor(useColorScheme());
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.canvas },
        headerTintColor: palette.accent,
        headerTitleStyle: { color: palette.heading },
        headerShadowVisible: false,
        headerLargeTitle: true,
        headerLargeTitleStyle: { color: palette.heading },
        contentStyle: { backgroundColor: palette.canvas },
      }}
    >
      <Stack.Screen name="sign-in" options={{ title: "Sign in" }} />
      <Stack.Screen name="sign-up" options={{ title: "Join Medyra" }} />
      <Stack.Screen name="forgot-password" options={{ title: "Reset password" }} />
      <Stack.Screen name="reset-password" options={{ title: "New password" }} />
      <Stack.Screen name="confirm" options={{ title: "Email confirmed" }} />
    </Stack>
  );
}
