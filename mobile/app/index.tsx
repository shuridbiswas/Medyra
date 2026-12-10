import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSession } from "../src/lib/session";
import { color } from "../src/theme";

/**
 * The entry gate, matching the web's routing: a signed-in, onboarded member who has passed the
 * second step lands on the feed; a session that still owes the step goes to the code screen;
 * someone mid-onboarding is sent to finish it; everyone else signs in.
 */
export default function Index() {
  const session = useSession();

  if (session.state === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={color.maroon600} />
      </View>
    );
  }
  if (session.state === "signed-out") return <Redirect href="/sign-in" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;
  return <Redirect href="/feed" />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.canvas },
});
