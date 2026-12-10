import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, space, text } from "../../theme";
import { categoryLabel, setLiked, type FeedPost } from "./api";

/**
 * One post. No verification chip is shown here: the badge may only come from
 * `verified_badges()` and must be rendered through a single component, which this app does not
 * have yet (`docs/MOBILE_IOS.md` §4, step 4). Showing nothing is correct; inventing a chip, or
 * labelling everyone "Unverified" including verified students, would not be.
 */
export function PostCard({ post, viewerId }: { post: FeedPost; viewerId: string }) {
  const [liked, setLikedState] = useState(post.likedByViewer);
  const [count, setCount] = useState(post.likeCount);
  const [busy, setBusy] = useState(false);

  const displayName =
    [post.author.first_name, post.author.last_name].filter(Boolean).join(" ") ||
    post.author.username ||
    "Member";

  async function toggle() {
    if (busy) return;
    setBusy(true);
    const next = !liked;
    // Optimistic, and rolled back on failure, as the web client does.
    setLikedState(next);
    setCount((n) => n + (next ? 1 : -1));
    const result = await setLiked(post.id, next, viewerId);
    if (!result.ok) {
      setLikedState(!next);
      setCount((n) => n + (next ? -1 : 1));
    }
    setBusy(false);
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          {post.author.headline ? (
            <Text style={text.small} numberOfLines={1}>
              {post.author.headline}
            </Text>
          ) : null}
        </View>
        <Text style={text.tiny}>{relativeTime(post.created_at)}</Text>
      </View>

      <View style={styles.pill}>
        <Text style={styles.pillText}>{categoryLabel(post.category)}</Text>
      </View>

      <Text style={text.body}>{post.body}</Text>
      {post.edited_at ? <Text style={text.tiny}>Edited</Text> : null}

      <View style={styles.actions}>
        <Pressable
          onPress={toggle}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={liked ? "Remove your like" : "Like this post"}
          accessibilityState={{ selected: liked, disabled: busy }}
          style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
        >
          <Text style={[styles.actionText, liked && styles.actionTextOn]}>
            {liked ? "Liked" : "Like"}
            {count > 0 ? ` · ${count}` : ""}
          </Text>
        </Pressable>
        <Text style={text.small}>
          {post.commentCount === 1 ? "1 comment" : `${post.commentCount} comments`}
        </Text>
      </View>
    </View>
  );
}

/** Coarse and local; the web uses a shared `RelativeTime` component. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${weeks}w`;
  return new Date(then).toLocaleDateString();
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.md },
  headerText: { flex: 1 },
  name: { ...text.heading, fontSize: 15 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: color.maroon100,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: color.maroon700, fontWeight: "700", fontSize: 16 },
  pill: {
    alignSelf: "flex-start",
    backgroundColor: color.maroon50,
    borderColor: color.maroon200,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  pillText: { ...text.tiny, color: color.maroon700, fontWeight: "600" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopColor: color.border,
    borderTopWidth: 1,
    paddingTop: space.md,
  },
  action: { paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: radius.sm },
  actionPressed: { backgroundColor: color.maroon50 },
  actionText: { ...text.small, fontWeight: "600", color: color.maroon700 },
  actionTextOn: { color: color.maroon500 },
});
