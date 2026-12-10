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

export default function SignIn() {
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session.state === "member") return <Redirect href="/feed" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;

  async function submit() {
    if (busy || !supabase) return;
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    // One sentence for every failure, as the web does: a different message for a wrong password
    // than for an unknown address would tell an attacker which addresses have accounts.
    if (signInError) setError("That email and password do not match an account.");
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Text style={text.title}>Welcome back</Text>
        <Text style={text.small}>Connect. Learn. Grow. Belong.</Text>

        <View style={styles.notice}>
          <Text style={styles.noticeHeading}>Development build</Text>
          <Text style={styles.noticeText}>
            This app can now finish the second sign-in step: after your password it asks for a
            code sent to your email, the same step the website asks for. It is still restricted to
            the development project, because none of it has been run on a real iPhone yet.
          </Text>
        </View>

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
            textContentType="password"
            accessibilityLabel="Password"
          />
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
            <Text style={styles.buttonText}>Sign in</Text>
          )}
        </Pressable>

        <Link href="/sign-up" style={styles.link}>
          <Text style={styles.linkText}>No account yet? Join Medyra</Text>
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.canvas },
  screen: { padding: space.xl, gap: space.lg, flexGrow: 1 },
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
  notice: {
    backgroundColor: color.maroon50,
    borderColor: color.maroon200,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.xs,
  },
  noticeHeading: { ...text.small, fontWeight: "700", color: color.maroon800 },
  noticeText: { ...text.small, color: color.maroon900 },
});
