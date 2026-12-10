import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { radius, useTheme } from "../../theme";
import { avatarUrl } from "../../lib/storage-url";
import { Text } from "./text";

const SIZES = { sm: 32, md: 44, lg: 64, xl: 96 } as const;

/**
 * A member's photo, falling back to their initial. Decorative on purpose: the member's name is
 * always rendered next to it, so VoiceOver would otherwise read the same person twice.
 */
export function Avatar({
  name,
  path,
  size = "md",
}: {
  name: string;
  path: string | null;
  size?: keyof typeof SIZES;
}) {
  const theme = useTheme();
  const px = SIZES[size];
  const url = avatarUrl(path);
  const initial = (name.trim().slice(0, 1) || "?").toUpperCase();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.wrap,
        {
          width: px,
          height: px,
          borderRadius: radius.pill,
          backgroundColor: theme.color.tint,
          borderColor: theme.color.border,
        },
      ]}
    >
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: px, height: px }}
          contentFit="cover"
          // A short fade covers a cache miss without making a loaded image feel slow.
          transition={120}
          cachePolicy="memory-disk"
        />
      ) : (
        <Text variant={size === "xl" ? "title" : size === "lg" ? "heading" : "label"} tone="accent">
          {initial}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
});
