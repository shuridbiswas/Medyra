import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, ScrollView, StyleSheet, View, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider } from "../src/lib/session";
import { configError } from "../src/lib/supabase";
import { ThemeProvider, paletteFor, space, useTheme } from "../src/theme";
import { useBrandFonts } from "../src/theme/fonts";
import { Loading, Panel, Text } from "../src/components/ui";

/**
 * Every pushed screen must have somewhere to go back to.
 *
 * A native stack draws a back chevron when there is something behind the screen -- and a
 * notification, a universal link or a cold start straight into `/settings` leaves nothing
 * behind it. A pushed screen has no tab bar either, so the member would be looking at a page
 * with no way out at all.
 *
 * `anchor` is the router's own answer: it seeds the tabs underneath a deep-linked screen, so
 * the real back button is there and leads where it should. An earlier attempt put a "Home"
 * button in `headerLeft` instead, which was worse twice over -- `screenOptions`' `navigation`
 * is the navigator's, not the screen's, so `canGoBack()` was false everywhere and it replaced
 * every native back button in the app with one that threw away the stack.
 */
export const unstable_settings = { anchor: "(tabs)" };

/**
 * The root. Order matters: configuration is checked before anything else, then the brand fonts
 * load, then the session is read. A build pointed at the wrong Supabase project must never get
 * as far as a sign-in form.
 */
export default function RootLayout() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";

  if (configError) {
    return (
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaProvider>
          <ThemeProvider>
            <StatusBar style="auto" />
            <ConfigurationProblem reason={configError} />
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    // Gesture Handler needs this above every screen that uses a gesture, and it must be the
    // outermost view or touches land on the wrong handler. It renders nothing itself.
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <ThemeProvider>
          <StatusBar style="auto" />
          <Gate scheme={scheme} />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Gate({ scheme }: { scheme: "light" | "dark" }) {
  const fontsReady = useBrandFonts();
  const palette = paletteFor(scheme);

  if (!fontsReady) {
    return (
      <View style={[styles.fill, { backgroundColor: palette.canvas }]}>
        <Loading label="Starting Medyra" />
      </View>
    );
  }

  return (
    <SessionProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.accent,
          headerTitleStyle: { color: palette.heading },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.canvas },
          // The native back gesture, which iOS members reach for without thinking.
          gestureEnabled: true,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="step-up"
          options={{ title: "One more step", headerBackVisible: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="onboarding"
          options={{ title: "Set up your profile", headerBackVisible: false, gestureEnabled: false }}
        />
        {/* The composer is a sheet, not a page: it sits over the feed as iOS expects. */}
        <Stack.Screen
          name="compose"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.65, 1],
            sheetGrabberVisible: true,
            title: "Edit post",
            // A sheet is dismissed by a swipe, which is not a control and is not announced.
            headerLeft: () => <HeaderClose />,
          }}
        />
        <Stack.Screen name="post/[id]" options={{ title: "Post" }} />
        <Stack.Screen name="member/[username]" options={{ title: "" }} />
        <Stack.Screen name="profile/edit" options={{ title: "Edit profile" }} />
        <Stack.Screen name="settings/index" options={{ title: "Settings" }} />
        <Stack.Screen name="settings/privacy" options={{ title: "Privacy and safety" }} />
        <Stack.Screen name="saved/index" options={{ title: "Saved" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        {/*
          Reporting is a sheet, like composing: it is a short task done from somewhere else, and
          it should dismiss back to whatever the member was looking at.
        */}
        <Stack.Screen
          name="report"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.75, 1],
            sheetGrabberVisible: true,
            title: "Report",
            headerLeft: () => <HeaderClose />,
          }}
        />
        <Stack.Screen name="verification" options={{ headerShown: false }} />
        <Stack.Screen name="communities" options={{ headerShown: false }} />
      </Stack>
    </SessionProvider>
  );
}

/** Dismisses a sheet. Swiping does the same, but only for members who know it is there. */
function HeaderClose() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={12}
      style={styles.headerButton}
    >
      <Text tone="accent">Close</Text>
    </Pressable>
  );
}

/**
 * Shown instead of the app when configuration is missing or refused. Failing visibly beats
 * signing in against the wrong project.
 */
function ConfigurationProblem({ reason }: { reason: string }) {
  const theme = useTheme();
  return (
    <ScrollView
      contentContainerStyle={[styles.screen, { backgroundColor: theme.color.canvas }]}
    >
      <Text variant="title" tone="heading">
        Not configured
      </Text>
      <Panel tone="tint">
        <Text variant="body" tone="onTint">
          {reason}
        </Text>
      </Panel>
      <Text variant="small" tone="muted">
        See mobile/README.md and docs/MOBILE_IOS.md. This build is for development only and will
        not run against a production project.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerButton: { flexDirection: "row", alignItems: "center", gap: 2 },
  fill: { flex: 1 },
  screen: { padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: "center" },
});
