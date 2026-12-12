import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { space } from "../../src/theme";
import { Button, Panel, Screen, Text, TextField } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { MIN_PASSWORD, signUp } from "../../src/features/auth/api";

/**
 * Creating an account. The tick box is the same consent the website records at sign-up: which
 * version of the terms, privacy policy and guidelines somebody accepted. The row itself is
 * written during onboarding (`consent_records`), so a member who stops here has agreed to
 * nothing and has nothing recorded.
 */
export default function SignUp() {
  const session = useSession();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session.state !== "signed-out" && session.state !== "loading") return <Redirect href="/" />;

  async function submit() {
    if (busy) return;
    if (!accepted) {
      setError("Please accept the terms and privacy policy to continue.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signUp(email, password);
    if (!result.ok) setError(result.message);
    else if (result.needsConfirmation) setSentTo(email.trim());
    setBusy(false);
  }

  if (sentTo) {
    return (
      <Screen>
        <Text variant="title" tone="heading">
          Check your email
        </Text>
        <Text variant="body">
          We sent a confirmation link to {sentTo}. Open it on this phone and you will come straight
          back here.
        </Text>
        <Text variant="small" tone="muted">
          No link? It can take a minute, and it may be in your spam folder.
        </Text>
        <Button label="Back to sign in" variant="secondary" block onPress={() => router.replace("/sign-in")} />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Text variant="body" tone="muted">
        A professional community for healthcare and social services. One account works on the
        website and in this app.
      </Text>

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        hint={`At least ${MIN_PASSWORD} characters.`}
      />

      <Panel>
        <Button
          label={accepted ? "Accepted" : "I accept the terms and privacy policy"}
          variant={accepted ? "primary" : "secondary"}
          onPress={() => setAccepted((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          style={styles.consent}
        />
        <Text variant="tiny" tone="muted">
          Medyra's terms, privacy policy and community guidelines are drafts and have not been
          reviewed by a lawyer. Read them on the website before you rely on them.
        </Text>
      </Panel>

      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Button label="Create account" block busy={busy} onPress={submit} />
      <Button
        label="Already have an account? Sign in"
        variant="quiet"
        haptic={false}
        onPress={() => router.replace("/sign-in")}
      />
    </Screen>
  );
}

const styles = { consent: { alignSelf: "stretch" as const, marginBottom: space.xs } };
