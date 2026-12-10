import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Alert, Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import { Button, Card, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession, signOut } from "../../src/lib/session";
import { projectRef } from "../../src/lib/supabase";
import { POLICY_URL } from "../../src/lib/legal";

/**
 * Settings: what the account is, where the security and privacy controls actually live, and the
 * way out.
 *
 * Several things deliberately link to the website rather than being rebuilt here. Changing a
 * password, linking an authenticator app and requesting an export or a deletion all have server
 * rules behind them -- recent-authentication checks, `aal2` requirements, a 30-day deletion
 * window needing an administrator -- and a second implementation of those is a second thing that
 * can be wrong about who is allowed to do what.
 */
const WEB = "https://medyra.ca";

export default function Settings() {
  const session = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;

  const { user, profile } = session;
  const open = (path: string) => void Linking.openURL(`${WEB}${path}`);

  return (
    <Screen>
      <Card>
        <Text variant="heading" tone="heading">
          Account
        </Text>
        <Row label="Email" value={user.email ?? "Not available"} />
        {profile.username ? <Row label="Username" value={`@${profile.username}`} /> : null}
        <Text variant="tiny" tone="muted">
          Your email address is never shown on your profile or to other members.
        </Text>
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Verification
        </Text>
        <Text variant="small" tone="muted">
          Optional. A reviewer can confirm that you are a current student at a Quebec university,
          CEGEP or college. It confirms student status only -- never a licence or a right to
          practise -- and nothing on Medyra requires it.
        </Text>
        <Button
          label="Student verification"
          variant="secondary"
          onPress={() => router.push("/verification")}
        />
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Security
        </Text>
        <Text variant="small" tone="muted">
          Medyra asks for a code from your email after your password. There is no "remember this
          device" option in the app yet, so you are asked each time you sign in here.
        </Text>
        <Button label="Change password on the website" variant="secondary" onPress={() => open("/settings")} />
        <Button label="Set up an authenticator app" variant="secondary" onPress={() => open("/settings/authenticator")} />
        <Text variant="tiny" tone="muted">
          Both of these need checks the app does not do, so they are done on the website.
        </Text>
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          Privacy
        </Text>
        <Text variant="small" tone="muted">
          Your profile, posts and comments are visible to signed-in Medyra members. Your email
          address, your onboarding answers and anything you save are private to you.
        </Text>
        <Button
          label="Privacy and safety"
          variant="secondary"
          onPress={() => router.push("/settings/privacy")}
        />
        <Text variant="tiny" tone="muted">
          Reports you have sent, notices from Medyra, downloading your data and deleting your
          account are all there. Deleting an account is a request, then a 30-day wait, then an
          administrator carries it out: not immediate, and not reversible once carried out.
        </Text>
      </Card>

      <Card>
        <Text variant="heading" tone="heading">
          About Medyra
        </Text>
        <Button label="Community guidelines" variant="quiet" haptic={false} onPress={() => void Linking.openURL(POLICY_URL.guidelines)} />
        <Button label="Privacy policy" variant="quiet" haptic={false} onPress={() => void Linking.openURL(POLICY_URL.privacy)} />
        <Button label="Terms" variant="quiet" haptic={false} onPress={() => void Linking.openURL(POLICY_URL.terms)} />
        <Text variant="tiny" tone="muted">
          The terms, privacy policy and community guidelines are drafts and have not been reviewed
          by a lawyer.
        </Text>
      </Card>

      <Panel>
        <Text variant="label" tone="heading">
          Honest limits
        </Text>
        <Text variant="tiny" tone="muted">
          Automated moderation is not active. Verification covers student status at a Quebec
          institution only, reviewed by a person; no professional licence is verified. Posts here
          are peer perspectives, not medical, clinical or legal advice. Peer support is not
          therapy or crisis intervention. Messages are not end-to-end encrypted.
        </Text>
      </Panel>

      {projectRef ? (
        <Panel tone="tint">
          <Text variant="tiny" tone="onTint">
            Development build, connected to project {projectRef}.
          </Text>
        </Panel>
      ) : null}

      <View style={styles.out}>
        <Button
          label="Sign out"
          variant="danger"
          block
          busy={busy}
          onPress={() => {
            Alert.alert("Sign out of Medyra?", "You will need your password and a code to sign back in.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Sign out",
                style: "destructive",
                onPress: () => {
                  setBusy(true);
                  void signOut().then(() => router.replace("/welcome"));
                },
              },
            ]);
          }}
        />
      </View>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant="small" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.lg },
  value: { flexShrink: 1, textAlign: "right" },
  out: { paddingTop: space.lg },
});
