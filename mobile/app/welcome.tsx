import { Redirect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, space, useTheme } from "../src/theme";
import { Button, Icon, Text } from "../src/components/ui";
import { useSession } from "../src/lib/session";

/**
 * The first screen somebody who is not signed in sees. It is the brand, the promise, and two
 * buttons -- not a feature tour. The three lines below are the same claims the website's welcome
 * page makes, and no more: there is nothing here about verification, moderation or safety that
 * the product does not actually do yet.
 */
const PILLARS = [
  {
    sf: "person.2" as const,
    md: "people-outline" as const,
    title: "Connect",
    body: "Students, professionals, educators and researchers across healthcare and social services.",
  },
  {
    sf: "book" as const,
    md: "menu-book" as const,
    title: "Learn",
    body: "Ask questions, share what you know, and follow the fields you care about.",
  },
  {
    sf: "heart" as const,
    md: "favorite-border" as const,
    title: "Belong",
    body: "Nobody should navigate their education, career or personal challenges alone.",
  },
];

export default function Welcome() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const session = useSession();

  // Somebody already signed in has no business here; the gate decides where they go.
  if (session.state !== "signed-out" && session.state !== "loading") return <Redirect href="/" />;

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: theme.color.canvas,
          paddingTop: insets.top + space.xxl,
          paddingBottom: insets.bottom + space.xl,
        },
      ]}
    >
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: theme.color.primary }]}>
          <Text variant="title" tone="onPrimary">
            M
          </Text>
        </View>
        <Text variant="display" tone="heading">
          Medyra
        </Text>
        <Text variant="body" tone="muted">
          Connect. Learn. Grow. Belong.
        </Text>
      </View>

      <View style={styles.pillars}>
        {PILLARS.map((pillar) => (
          <View key={pillar.title} style={styles.pillar}>
            <View style={[styles.pillarIcon, { backgroundColor: theme.color.tint }]}>
              <Icon sf={pillar.sf} md={pillar.md} size="md" color={theme.color.accent} />
            </View>
            <View style={styles.pillarText}>
              <Text variant="subheading" tone="heading">
                {pillar.title}
              </Text>
              <Text variant="small" tone="muted">
                {pillar.body}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <Button label="Create an account" block onPress={() => router.push("/sign-up")} />
        <Button
          label="I already have an account"
          variant="secondary"
          block
          onPress={() => router.push("/sign-in")}
        />
        <Text variant="tiny" tone="muted" center>
          A professional and social network for the healthcare and social services community.
          Medyra is not a medical service and does not provide clinical advice.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.xl, justifyContent: "space-between" },
  brand: { gap: space.sm },
  mark: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.md,
  },
  pillars: { gap: space.xl, paddingVertical: space.xl },
  pillar: { flexDirection: "row", gap: space.lg, alignItems: "flex-start" },
  pillarIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  pillarText: { flex: 1, gap: 2 },
  actions: { gap: space.md },
});
