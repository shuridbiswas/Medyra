import { Link, useRouter } from "expo-router";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { MIN_TAP, radius, space, useTheme } from "../../theme";
import { Avatar, Card, Chip, Icon, Text } from "../../components/ui";
import { RelativeTime } from "../../components/relative-time";
import { VerificationChip } from "../../components/verification-chip";
import type { MemberBadge } from "../verification/api";
import { categoryLabel, type FeedPost } from "./api";

export type PostCardPost = FeedPost & { saved?: boolean; badge?: MemberBadge | null };

/**
 * One post. Tapping the body opens the post; tapping the author opens their profile.
 *
 * Counts are the server's. The like button updates optimistically because a round trip on a
 * phone network is long enough to feel broken, and the caller rolls the count back and shows the
 * server's number if the write fails -- the same contract as the web's `FeedList`.
 */
export function PostCard({
  post,
  viewerId,
  onToggleLike,
  onToggleSave,
  onEdit,
  onDelete,
}: {
  post: PostCardPost;
  viewerId: string;
  onToggleLike?: (post: PostCardPost) => void;
  onToggleSave?: (post: PostCardPost) => void;
  onEdit?: (post: PostCardPost) => void;
  onDelete?: (post: PostCardPost) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const name = [post.author.first_name, post.author.last_name].filter(Boolean).join(" ") || "Member";
  const mine = post.author.id === viewerId;

  return (
    <Card padded={false}>
      <View style={styles.header}>
        <Link href={`/member/${post.author.username ?? ""}`} asChild>
          <Pressable
            style={styles.author}
            accessibilityRole="link"
            accessibilityLabel={`${name}, open profile`}
            disabled={!post.author.username}
          >
            <Avatar name={name} path={post.author.avatar_path} />
            <View style={styles.authorText}>
              <View style={styles.nameRow}>
                <Text variant="bodyStrong" tone="heading" numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
                <VerificationChip badge={post.badge} />
              </View>
              {post.author.headline ? (
                <Text variant="tiny" tone="muted" numberOfLines={1}>
                  {post.author.headline}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Link>
        <View style={styles.meta}>
          <RelativeTime iso={post.created_at} />
          {post.edited_at ? (
            <Text variant="tiny" tone="muted">
              edited
            </Text>
          ) : null}
        </View>
      </View>

      <Link href={`/post/${post.id}`} asChild>
        <Pressable
          style={styles.body}
          accessibilityRole="link"
          accessibilityLabel={`Post by ${name}. ${post.body}`}
        >
          <Chip label={categoryLabel(post.category)} tone="brand" />
          <Text variant="body" numberOfLines={12}>
            {post.body}
          </Text>
        </Pressable>
      </Link>

      <View style={[styles.actions, { borderTopColor: theme.color.border }]}>
        <Action
          sf={post.likedByViewer ? "heart.fill" : "heart"}
          md={post.likedByViewer ? "favorite" : "favorite-border"}
          count={post.likeCount}
          label={post.likedByViewer ? "Unlike" : "Like"}
          active={post.likedByViewer}
          onPress={onToggleLike ? () => onToggleLike(post) : undefined}
        />
        <Link href={`/post/${post.id}`} asChild>
          <Pressable style={styles.action} accessibilityRole="link" accessibilityLabel={`${post.commentCount} comments`}>
            <Icon sf="bubble.left" md="chat-bubble-outline" size="sm" color={theme.color.muted} />
            <Text variant="tiny" tone="muted">
              {post.commentCount}
            </Text>
          </Pressable>
        </Link>
        <Action
          sf={post.saved ? "bookmark.fill" : "bookmark"}
          md={post.saved ? "bookmark" : "bookmark-border"}
          label={post.saved ? "Remove from saved" : "Save"}
          active={post.saved}
          onPress={onToggleSave ? () => onToggleSave(post) : undefined}
        />
        <View style={styles.spacer} />
        {mine && onEdit ? (
          <Action sf="pencil" md="edit" label="Edit post" onPress={() => onEdit(post)} />
        ) : null}
        {mine && onDelete ? (
          <Action
            sf="trash"
            md="delete-outline"
            label="Delete post"
            danger
            onPress={() => onDelete(post)}
          />
        ) : null}
        {/*
          Reporting sits on every post that is not the viewer's own. `submit_report` refuses a
          self-report anyway, so hiding it here is about not offering something nonsensical, not
          about enforcement.
        */}
        {mine ? null : (
          <Action
            sf="flag"
            md="flag"
            label="Report post"
            onPress={() =>
              router.push({ pathname: "/report", params: { target: "post", id: post.id } })
            }
          />
        )}
      </View>
    </Card>
  );
}

function Action({
  sf,
  md,
  count,
  label,
  active,
  danger,
  onPress,
}: {
  sf: Parameters<typeof Icon>[0]["sf"];
  md: Parameters<typeof Icon>[0]["md"];
  count?: number;
  label: string;
  active?: boolean;
  danger?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const tint = danger ? theme.color.danger : active ? theme.color.accent : theme.color.muted;
  return (
    <Pressable
      onPress={() => {
        if (Platform.OS === "ios") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.();
      }}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}. ${count}`}
      accessibilityState={{ selected: active }}
      style={styles.action}
    >
      <Icon sf={sf} md={md} size="sm" color={tint} />
      {count === undefined ? null : (
        <Text variant="tiny" style={{ color: tint }}>
          {count}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.sm,
    padding: space.lg,
    paddingBottom: space.sm,
  },
  author: { flexDirection: "row", alignItems: "center", gap: space.sm, flex: 1 },
  authorText: { flex: 1, gap: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
  name: { flexShrink: 1 },
  meta: { alignItems: "flex-end" },
  body: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.lg,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    minHeight: MIN_TAP,
    paddingRight: space.xs,
    borderRadius: radius.sm,
  },
  spacer: { flex: 1 },
});
