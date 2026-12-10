import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Stack } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../../src/theme";
import { Avatar, ChipChoice, Icon, Loading, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { FeedList } from "../../src/features/feed/feed-list";
import { POST_CATEGORIES, type PostCategory } from "../../src/features/feed/api";
import { fullName } from "../../src/features/profile/api";

/**
 * The home feed. The greeting, the composer entry and the category filter are the list's header,
 * so they scroll away with it rather than taking up a third of a phone screen permanently.
 */
export default function Home() {
  const session = useSession();
  const theme = useTheme();
  const router = useRouter();
  const [category, setCategory] = useState<PostCategory | null>(null);

  if (session.state === "loading") return <Loading label="Loading your feed" />;
  if (session.state !== "member") return <Redirect href="/" />;

  const { profile, user } = session;
  const name = profile.first_name ?? fullName(profile);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <FeedList
        viewerId={user.id}
        category={category}
        header={
          <View style={styles.header}>
            <View style={styles.greeting}>
              <View style={styles.greetingText}>
                <Text variant="title" tone="heading">
                  {name ? `Hello, ${name}` : "Hello"}
                </Text>
                <Text variant="small" tone="muted">
                  Connect. Learn. Grow. Belong.
                </Text>
              </View>
              <Avatar name={fullName(profile)} path={profile.avatar_path} />
            </View>

            <Pressable
              onPress={() => router.push("/compose")}
              accessibilityRole="button"
              accessibilityLabel="Write a post"
              style={[
                styles.composer,
                { backgroundColor: theme.color.surface, borderColor: theme.color.border },
                theme.shadow.card,
              ]}
            >
              <Icon sf="square.and.pencil" md="edit" size="md" color={theme.color.accent} />
              <Text variant="body" tone="muted">
                Share something with the community
              </Text>
            </Pressable>

            <View style={styles.filterRow}>
              <ChipChoice
                options={[{ value: "", label: "All" }, ...POST_CATEGORIES]}
                selected={[category ?? ""]}
                onSelect={(value) => setCategory(value === "" ? null : (value as PostCategory))}
                scroll
                label="Filter by category"
              />
            </View>
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.lg, paddingTop: space.sm },
  greeting: { flexDirection: "row", alignItems: "center", gap: space.md },
  greetingText: { flex: 1, gap: 2 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  // The chip row is scrolled edge to edge, so it undoes the list's padding.
  filterRow: { marginHorizontal: -space.lg },
});
