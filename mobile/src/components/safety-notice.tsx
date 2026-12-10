import { StyleSheet, Text, View } from "react-native";
import { color, radius, space, text } from "../theme";

/**
 * The web app's `SafetyNotice`, carried over deliberately. These three statements are honesty
 * requirements, not decoration: do not shorten or remove them because the screen is small, and
 * update them only when the behaviour they describe actually changes.
 */
export function SafetyNotice() {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.heading}>Before you post</Text>
      <Text style={styles.line}>
        Never include details that could identify a patient or client.
      </Text>
      <Text style={styles.line}>
        Posts here are peer perspectives, not medical, clinical or legal advice.
      </Text>
      <Text style={styles.line}>
        Member verification and automated moderation are not active on Medyra.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: color.sand,
    borderColor: color.maroon200,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.xs,
  },
  heading: { ...text.small, fontWeight: "700", color: color.maroon800 },
  line: { ...text.small, color: color.maroon900 },
});
