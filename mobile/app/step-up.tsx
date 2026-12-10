import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSession, signOut } from "../src/lib/session";
import { requestCode, submitCode } from "../src/features/step-up/api";
import { color, radius, space, text } from "../src/theme";

/**
 * The second sign-in step. The code is emailed by the Medyra web app and checked by it; this
 * screen only collects six digits and forwards them. Nothing about the code is stored here.
 */
export default function StepUp() {
  const session = useSession();
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(true);
  const [checking, setChecking] = useState(false);

  const needed = session.state === "step-up-required";

  // Ask for the first code as soon as the screen opens, so the member is not left wondering
  // where it is. Resending is theirs to choose, and the server limits it either way.
  useEffect(() => {
    if (!needed) return;
    let active = true;
    void requestCode().then((result) => {
      if (!active) return;
      if (result.ok) setSentTo(result.sentTo);
      else setError(result.error);
      setSending(false);
    });
    return () => {
      active = false;
    };
  }, [needed]);

  if (session.state === "signed-out") return <Redirect href="/sign-in" />;
  if (session.state === "loading") {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={color.maroon600} />
      </View>
    );
  }
  if (!needed) return <Redirect href="/" />;

  async function resend() {
    if (sending) return;
    setSending(true);
    setError(null);
    const result = await requestCode();
    if (result.ok) setSentTo(result.sentTo);
    else setError(result.error);
    setSending(false);
  }

  async function check() {
    if (checking) return;
    setChecking(true);
    setError(null);
    const result = await submitCode(code);
    if (result.ok) {
      // The database now holds the record for this session; re-read and the app opens.
      setCode("");
      session.reload();
    } else {
      setError(result.error);
    }
    setChecking(false);
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Text style={text.title}>Check your email</Text>
        <Text style={text.body}>
          {sentTo
            ? `We sent a 6-digit code to ${sentTo}. Enter it to finish signing in.`
            : "We are sending a 6-digit code to your email address."}
        </Text>

        <View style={styles.field}>
          <Text style={styles.label}>6-digit code</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={(value) => setCode(value.replace(/[^\d]/g, "").slice(0, 6))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            accessibilityLabel="6-digit code"
          />
        </View>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Pressable
          onPress={check}
          disabled={checking || code.length !== 6}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            (pressed || checking || code.length !== 6) && styles.buttonPressed,
          ]}
        >
          {checking ? (
            <ActivityIndicator color={color.surface} />
          ) : (
            <Text style={styles.buttonText}>Finish signing in</Text>
          )}
        </Pressable>

        <Pressable onPress={resend} disabled={sending} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>{sending ? "Sending…" : "Send another code"}</Text>
        </Pressable>

        <Text style={text.tiny}>
          One code a minute, five an hour. Five wrong guesses and you will have to wait 15 minutes.
        </Text>

        <Pressable onPress={signOut} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>Sign out instead</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.canvas },
  screen: { padding: space.xl, gap: space.lg, flexGrow: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.canvas },
  field: { gap: space.xs },
  label: { ...text.small, fontWeight: "600", color: color.maroon900 },
  input: {
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: "center",
    color: color.ink,
  },
  button: {
    backgroundColor: color.maroon700,
    borderRadius: radius.md,
    paddingVertical: space.lg,
    alignItems: "center",
  },
  buttonPressed: { backgroundColor: color.maroon800 },
  buttonText: { color: color.surface, fontWeight: "700", fontSize: 16 },
  error: { ...text.small, color: color.destructive, fontWeight: "600" },
  link: { alignSelf: "center", paddingVertical: space.sm },
  linkText: { ...text.small, color: color.maroon700, fontWeight: "600" },
});
