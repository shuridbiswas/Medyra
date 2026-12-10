import { useState } from "react";
import { Link, Redirect } from "expo-router";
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
import { supabase } from "../src/lib/supabase";
import { useSession } from "../src/lib/session";
import { color, radius, space, text } from "../src/theme";

/** Mirrors the web's minimum. The database and Supabase enforce the real rules; this is only a courtesy check. */
const MIN_PASSWORD = 8;

export default function SignUp() {
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (session.state === "member") return <Redirect href="/feed" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;

  async function submit() {
    if (busy || !supabase) return;
    if (password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (signUpError) {
      setError("That did not work. Check the address and try again.");
    } else if (!data.session) {
      // Email confirmation is on: there is no session yet, so say what happens next.
      setSent(true);
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <ScrollView contentContainerStyle={styles.screen}>
        <Text style={text.title}>Check your email</Text>
        <Text style={text.body}>
          We sent a confirmation link to {email.trim()}. Open it, then come back and sign in.
        </Text>
        <Link href="/sign-in" style={styles.link}>
          <Text style={styles.linkText}>Back to sign in</Text>
        </Link>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Text style={text.title}>Join Medyra</Text>
        <Text style={text.small}>
          A professional community for healthcare and social services.
        </Text>

        <View style={styles.field}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="you@example.com"
            placeholderTextColor={color.mutedForeground}
            accessibilityLabel="Email"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            textContentType="newPassword"
            accessibilityLabel="Password"
          />
          <Text style={text.tiny}>At least {MIN_PASSWORD} characters.</Text>
        </View>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Pressable
          onPress={submit}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, (pressed || busy) && styles.buttonPressed]}
        >
          {busy ? (
            <ActivityIndicator color={color.surface} />
          ) : (
            <Text style={styles.buttonText}>Create account</Text>
          )}
        </Pressable>

        <Text style={text.tiny}>
          After signing up you will be asked to finish your profile on the Medyra website; the
          app cannot do that step yet.
        </Text>

        <Link href="/sign-in" style={styles.link}>
          <Text style={styles.linkText}>Already a member? Sign in</Text>
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.canvas },
  screen: { padding: space.xl, gap: space.lg, flexGrow: 1, backgroundColor: color.canvas },
  field: { gap: space.xs },
  label: { ...text.small, fontWeight: "600", color: color.maroon900 },
  input: {
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 16,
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
