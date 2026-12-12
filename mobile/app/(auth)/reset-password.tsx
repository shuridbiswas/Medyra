import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { Button, Loading, Screen, Text, TextField } from "../../src/components/ui";
import { MIN_PASSWORD, consumeAuthLink, setNewPassword } from "../../src/features/auth/api";

/**
 * Where a recovery link lands. The link carries the tokens for a short-lived session in its
 * fragment; `consumeAuthLink` hands them to Supabase, because a native app has no browser URL
 * for the client to read them from itself.
 *
 * NOT YET EXERCISED. This needs the app's redirect URL in the Supabase project's allow-list and
 * a real recovery email; see docs/MOBILE_AUTHENTICATION.md. Until that has been done once, treat
 * this screen as written but unproven.
 */
export default function ResetPassword() {
  const router = useRouter();
  const url = Linking.useLinkingURL();
  const [state, setState] = useState<"reading" | "ready" | "failed" | "done">("reading");
  const [message, setMessage] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const initial = url ?? (await Linking.getInitialURL());
      if (!active) return;
      if (!initial) {
        setState("failed");
        setMessage("Open the link from your email on this phone to set a new password.");
        return;
      }
      const result = await consumeAuthLink(initial);
      if (!active) return;
      if (result.ok) setState("ready");
      else {
        setState("failed");
        setMessage(result.message);
      }
    })();
    return () => {
      active = false;
    };
  }, [url]);

  if (state === "reading") return <Loading label="Checking your link" />;

  if (state === "done") {
    return (
      <Screen>
        <Text variant="title" tone="heading">
          Password changed
        </Text>
        <Text variant="body">
          You are signed in on this device. Other devices stay signed in; sign them out from
          Settings if you want to.
        </Text>
        <Button label="Continue" block onPress={() => router.replace("/")} />
      </Screen>
    );
  }

  if (state === "failed") {
    return (
      <Screen>
        <Text variant="title" tone="heading">
          That link didn't work
        </Text>
        <Text variant="body">{message}</Text>
        <Button
          label="Ask for a new link"
          variant="secondary"
          block
          onPress={() => router.replace("/forgot-password")}
        />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Text variant="body" tone="muted">
        Choose a new password for your Medyra account.
      </Text>
      <TextField
        label="New password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        hint={`At least ${MIN_PASSWORD} characters.`}
      />
      {message ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      <Button
        label="Set password"
        block
        busy={busy}
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          setMessage(null);
          const result = await setNewPassword(password);
          setBusy(false);
          if (result.ok) setState("done");
          else setMessage(result.message);
        }}
      />
    </Screen>
  );
}
