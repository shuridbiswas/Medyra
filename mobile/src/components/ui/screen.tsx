import { type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useTheme } from "../../theme";

/**
 * The frame every screen sits in: the canvas colour, the bottom safe-area inset, and -- when
 * asked -- a scroll view that gets out of the keyboard's way and can be pulled to refresh.
 *
 * The top inset is left to the navigator, which draws the header; adding it here too would push
 * every screen down by the status bar twice.
 */
export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  keyboard = false,
  contentStyle,
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Lifts the content above the keyboard. On for any screen with a text field. */
  keyboard?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const background = { backgroundColor: theme.color.canvas };

  const padding = [
    padded && styles.padded,
    { paddingBottom: insets.bottom + space.xl },
    contentStyle,
  ];

  const body = scroll ? (
    <ScrollView
      style={[styles.fill, background]}
      contentContainerStyle={[styles.grow, padding]}
      keyboardShouldPersistTaps="handled"
      // iOS momentum scrolling with a bounce is what a native list feels like.
      alwaysBounceVertical
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.color.accent}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fill, background, ...padding]}>{children}</View>
  );

  if (!keyboard) return body;
  return (
    <KeyboardAvoidingView
      style={[styles.fill, background]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {body}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  padded: { padding: space.lg, gap: space.lg },
});
