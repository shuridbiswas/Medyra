import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useSession, signOut } from "../src/lib/session";
import { color, radius, space, text } from "../src/theme";

/**
 * Onboarding is not built in the app yet. Rather than let a member sit on an empty feed with no
 * explanation, send them to the website to finish, and say plainly why. The web onboarding
 * writes to `onboarding_preferences` and must stay the single implementation until this app
 * reproduces its validation exactly.
 */
export default function Onboarding() {
  const session = useSession();
  if (session.state === "signed-out") return <Redirect href="/sign-in" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "member") return <Redirect href="/feed" />;

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={text.title}>One step left</Text>
      <Text style={text.body}>
        Your account exists, but your profile is not set up yet. Onboarding is not available in
        the app at the moment, so please finish it on the Medyra website. Once you have, sign in
        here again and your feed will be waiting.
      </Text>
      <View style={styles.box}>
        <Text style={text.small}>
          Nothing is lost by waiting, and nothing is removed from your account in the meantime.
        </Text>
      </View>
      <Pressable
        onPress={signOut}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.xl, gap: space.lg, flexGrow: 1, backgroundColor: color.canvas },
  box: {
    backgroundColor: color.sand,
    borderColor: color.maroon200,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
  },
  button: {
    borderColor: color.maroon700,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.md,
    alignItems: "center",
  },
  buttonPressed: { backgroundColor: color.maroon50 },
  buttonText: { color: color.maroon700, fontWeight: "700", fontSize: 15 },
});
