import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { Button, Loading, Screen, Text } from "../../src/components/ui";
import { consumeAuthLink } from "../../src/features/auth/api";

/**
 * Where a sign-up confirmation link lands. On success the session is live and the gate sends the
 * member on to the second step or to onboarding, so this screen only has to report the outcome.
 *
 * NOT YET EXERCISED, for the same reason as the reset screen: it needs the redirect URL in the
 * Supabase project's allow-list and a real confirmation email.
 */
export default function Confirm() {
  const router = useRouter();
  const url = Linking.useLinkingURL();
  const [state, setState] = useState<"reading" | "ok" | "failed">("reading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const initial = url ?? (await Linking.getInitialURL());
      if (!active) return;
      if (!initial) {
        setState("failed");
        setMessage("Open the confirmation link from your email on this phone.");
        return;
      }
      const result = await consumeAuthLink(initial);
      if (!active) return;
      if (result.ok) setState("ok");
      else {
        setState("failed");
        setMessage(result.message);
      }
    })();
    return () => {
      active = false;
    };
  }, [url]);

  if (state === "reading") return <Loading label="Confirming your email" />;

  if (state === "ok") {
    return (
      <Screen>
        <Text variant="title" tone="heading">
          Email confirmed
        </Text>
        <Text variant="body">Your account is ready. Next, set up your profile.</Text>
        <Button label="Continue" block onPress={() => router.replace("/")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" tone="heading">
        That link didn't work
      </Text>
      <Text variant="body">{message}</Text>
      <Button label="Back to sign in" variant="secondary" block onPress={() => router.replace("/sign-in")} />
    </Screen>
  );
}
