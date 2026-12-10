import { Redirect } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import { Button, Card, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";

/**
 * Communities and forums exist on the website (Phase 6) but have no screens in the app yet. This
 * is an honest signpost, not a teaser: it says what is there, says it is not here, and links out.
 *
 * Do not dress this up as a feature or add a disabled list of fake communities. If it is not
 * built, the screen says so.
 */
const WEB = "https://medyra.ca";

export default function Communities() {
  const session = useSession();
  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;

  return (
    <Screen>
      <Text variant="title" tone="heading">
        Communities and forums
      </Text>
      <Text variant="body" tone="muted">
        Medyra has public and private communities, and a question-and-answer forum with an
        anonymous option. Neither has a screen in this app yet.
      </Text>

      <Card>
        <Text variant="subheading" tone="heading">
          Communities
        </Text>
        <Text variant="small" tone="muted">
          Join a public community instantly, or ask to join a private one. Posts inside a private
          community are visible only to its members.
        </Text>
      </Card>

      <Card>
        <Text variant="subheading" tone="heading">
          Forums
        </Text>
        <Text variant="small" tone="muted">
          Ask, answer, discover. Questions and answers can be posted anonymously, and the forum is
          for education -- not clinical consultation, diagnosis, or advice about a specific patient.
        </Text>
      </Card>

      <View style={styles.actions}>
        <Button
          label="Open Medyra on the web"
          variant="secondary"
          block
          onPress={() => void Linking.openURL(WEB)}
        />
      </View>

      <Panel>
        <Text variant="tiny" tone="muted">
          Member verification and automated moderation are not active on Medyra. Community advice
          does not replace professional care, and peer support is not therapy or crisis
          intervention.
        </Text>
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: space.md },
});
