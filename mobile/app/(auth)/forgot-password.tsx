import { useState } from "react";
import { useRouter } from "expo-router";
import { Button, Screen, Text, TextField } from "../../src/components/ui";
import { requestPasswordReset } from "../../src/features/auth/api";

/**
 * Asks Supabase to email a recovery link. The answer is the same whether or not the address has
 * an account: anything else would turn this screen into a way of finding out who is a member.
 */
export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy || email.trim().length === 0) return;
    setBusy(true);
    await requestPasswordReset(email);
    setBusy(false);
    setSent(true);
  }

  if (sent) {
    return (
      <Screen>
        <Text variant="title" tone="heading">
          Check your email
        </Text>
        <Text variant="body">
          If {email.trim()} has a Medyra account, a link to set a new password is on its way. Open
          it on this phone to come back here.
        </Text>
        <Button label="Back to sign in" variant="secondary" block onPress={() => router.replace("/sign-in")} />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Text variant="body" tone="muted">
        Enter the email address on your account and we will send a link to set a new password.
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
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button label="Send the link" block busy={busy} onPress={submit} />
    </Screen>
  );
}
