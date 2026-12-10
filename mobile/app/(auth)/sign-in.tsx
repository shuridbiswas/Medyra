import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { View, StyleSheet } from "react-native";
import { space } from "../../src/theme";
import { Button, Panel, Screen, Text, TextField } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { projectRef } from "../../src/lib/supabase";
import { signIn } from "../../src/features/auth/api";

export default function SignIn() {
  const session = useSession();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session.state !== "signed-out" && session.state !== "loading") return <Redirect href="/" />;

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    if (!result.ok) setError(result.message);
    setBusy(false);
    // On success the session listener moves the app on; there is nothing to navigate to here.
  }

  return (
    <Screen keyboard>
      <Text variant="body" tone="muted">
        Welcome back. Sign in with the same email and password you use on the Medyra website.
      </Text>

      {projectRef ? (
        <Panel tone="tint">
          <Text variant="label" tone="onTint">
            Development build
          </Text>
          <Text variant="small" tone="onTint">
            This build talks only to the {projectRef} development project. After your password it
            asks for a code sent to your email, the same second step the website asks for.
          </Text>
        </Panel>
      ) : null}

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
        returnKeyType="next"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Button label="Sign in" block busy={busy} onPress={submit} />

      <View style={styles.links}>
        <Button
          label="Forgot your password?"
          variant="quiet"
          haptic={false}
          onPress={() => router.push("/forgot-password")}
        />
        <Button
          label="No account yet? Join Medyra"
          variant="quiet"
          haptic={false}
          onPress={() => router.replace("/sign-up")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  links: { gap: space.xs, alignItems: "center" },
});
