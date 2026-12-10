import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SessionProvider } from "../src/lib/session";
import { configError, projectRef } from "../src/lib/supabase";
import { color, radius, space, text } from "../src/theme";

export default function RootLayout() {
  if (configError) return <ConfigurationProblem reason={configError} />;

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: color.surface },
            headerTintColor: color.maroon800,
            headerTitleStyle: { fontWeight: "700" },
            contentStyle: { backgroundColor: color.canvas },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ title: "Sign in" }} />
          <Stack.Screen name="sign-up" options={{ title: "Join Medyra" }} />
          <Stack.Screen name="step-up" options={{ title: "One more step", headerBackVisible: false }} />
          <Stack.Screen name="onboarding" options={{ title: "Finish setting up" }} />
          <Stack.Screen name="feed" options={{ title: `Medyra${projectRef ? " · dev" : ""}` }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

/** Shown instead of the app when configuration is missing or refused. Failing visibly beats signing in against the wrong project. */
function ConfigurationProblem({ reason }: { reason: string }) {
  return (
    <SafeAreaProvider>
      <ScrollView contentContainerStyle={styles.screen}>
        <Text style={text.title}>Not configured</Text>
        <View style={styles.box}>
          <Text style={text.body}>{reason}</Text>
        </View>
        <Text style={text.small}>
          See mobile/README.md and docs/MOBILE_IOS.md. This build is for development only and
          will not run against a production project.
        </Text>
      </ScrollView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.xl, gap: space.lg, backgroundColor: color.canvas, flexGrow: 1 },
  box: {
    backgroundColor: color.sand,
    borderColor: color.maroon200,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
  },
});
