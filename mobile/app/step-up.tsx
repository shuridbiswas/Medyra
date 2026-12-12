import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../src/theme";
import { Button, Loading, Panel, Screen, Text, TextField } from "../src/components/ui";
import { useSession, signOut } from "../src/lib/session";
import { requestCode, submitCode } from "../src/features/step-up/api";

/**
 * The second sign-in step. The code is emailed by the Medyra web app and checked by it; this
 * screen only collects six digits and forwards them, with the member's own access token as the
 * whole authorisation. Nothing about the code is stored on the device.
 *
 * The limits (one code a minute, five an hour, five wrong guesses in fifteen minutes) are
 * enforced in SQL against the same `two_factor_events` rows the website uses, so this screen
 * shares one budget with the browser and cannot be used to get around it.
 */
export default function StepUp() {
  const session = useSession();
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(true);
  const [checking, setChecking] = useState(false);

  const needed = session.state === "step-up-required";

  // Ask for the first code as soon as the screen opens, so the member is not left wondering where
  // it is. Resending is theirs to choose, and the server limits it either way.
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

  if (session.state === "signed-out") return <Redirect href="/welcome" />;
  if (session.state === "loading") return <Loading label="Checking your sign-in" />;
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
    <Screen keyboard>
      <Text variant="title" tone="heading">
        Check your email
      </Text>
      <Text variant="body">
        {sentTo
          ? `We sent a 6-digit code to ${sentTo}. Enter it to finish signing in.`
          : "We are sending a 6-digit code to your email address."}
      </Text>

      <TextField
        label="6-digit code"
        value={code}
        onChangeText={(next) => setCode(next.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        autoFocus
        maxLength={6}
        placeholder="123456"
        returnKeyType="go"
        onSubmitEditing={check}
      />

      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Button label="Finish signing in" block busy={checking} disabled={code.length !== 6} onPress={check} />

      <View style={styles.row}>
        <Button label="Send a new code" variant="quiet" busy={sending} haptic={false} onPress={resend} />
        <Button label="Sign out" variant="quiet" haptic={false} onPress={signOut} />
      </View>

      <Panel>
        <Text variant="tiny" tone="muted">
          Medyra asks for this code to be sure it is you, not just somebody with your password.
          There is no "remember this device" option in the app yet, so you will be asked each time
          you sign in here.
        </Text>
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
});
