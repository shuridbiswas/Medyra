import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Alert, Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import {
  Button,
  Loading,
  Panel,
  Screen,
  SettingsGroup,
  SettingsRow,
  SETTINGS_ICONS,
  Text,
} from "../../src/components/ui";
import { useSession, signOut } from "../../src/lib/session";
import { projectRef } from "../../src/lib/supabase";
import { POLICY_URL } from "../../src/lib/legal";

/**
 * Settings: what the account is, where the security and privacy controls actually live, and the
 * way out.
 *
 * Grouped rows rather than cards of buttons, because that is what an iOS settings screen is, and
 * because the shape carries meaning: a chevron says "this opens a screen", the outward arrow says
 * "this leaves for the website", and the footer under a group is where iOS has always put the
 * caveat. Those footers are not decoration here -- they carry the statements the product requires
 * about what verification covers and what the policy pages are. Moving a row without its footer
 * would quietly delete a promise.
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
      <SettingsGroup
        title="Account"
        footer="Your email address is never shown on your profile or to other members."
      >
        <SettingsRow leading={SETTINGS_ICONS.email} label="Email" value={user.email ?? "Not available"} />
        {profile.username ? (
          <SettingsRow leading={SETTINGS_ICONS.username} label="Username" value={`@${profile.username}`} />
        ) : null}
      </SettingsGroup>

      <SettingsGroup
        title="Verification"
        footer={
          "Optional. A reviewer can confirm that you are a current student at a Quebec university, " +
          "CEGEP or college. It confirms student status only — never a licence or a right to " +
          "practise — and nothing on Medyra requires it."
        }
      >
        <SettingsRow
          leading={SETTINGS_ICONS.verification}
          label="Student verification"
          navigates
          onPress={() => router.push("/verification")}
        />
      </SettingsGroup>

      <SettingsGroup
        title="Security"
        footer={
          "Medyra asks for a code from your email after your password. There is no \"remember this " +
          "device\" option in the app yet, so you are asked each time you sign in here. Changing a " +
          "password and linking an authenticator app both need checks the app does not do, so they " +
          "are done on the website."
        }
      >
        <SettingsRow
          leading={SETTINGS_ICONS.password}
          label="Change password"
          external
          onPress={() => open("/settings")}
        />
        <SettingsRow
          leading={SETTINGS_ICONS.authenticator}
          label="Set up an authenticator app"
          external
          onPress={() => open("/settings/authenticator")}
        />
      </SettingsGroup>

      <SettingsGroup
        title="Privacy"
        footer={
          "Your profile, posts and comments are visible to signed-in Medyra members. Your email " +
          "address, your onboarding answers and anything you save are private to you. Reports you " +
          "have sent, notices from Medyra, downloading your data and deleting your account are all " +
          "there. Deleting an account is a request, then a 30-day wait, then an administrator " +
          "carries it out: not immediate, and not reversible once carried out."
        }
      >
        <SettingsRow
          leading={SETTINGS_ICONS.privacy}
          label="Privacy and safety"
          navigates
          onPress={() => router.push("/settings/privacy")}
        />
      </SettingsGroup>

      <SettingsGroup
        title="About Medyra"
        footer="The terms, privacy policy and community guidelines are drafts and have not been reviewed by a lawyer."
      >
        <SettingsRow
          leading={SETTINGS_ICONS.guidelines}
          label="Community guidelines"
          external
          onPress={() => void Linking.openURL(POLICY_URL.guidelines)}
        />
        <SettingsRow
          leading={SETTINGS_ICONS.policy}
          label="Privacy policy"
          external
          onPress={() => void Linking.openURL(POLICY_URL.privacy)}
        />
        <SettingsRow
          leading={SETTINGS_ICONS.policy}
          label="Terms"
          external
          onPress={() => void Linking.openURL(POLICY_URL.terms)}
        />
      </SettingsGroup>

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

const styles = StyleSheet.create({
  out: { paddingTop: space.lg },
});
