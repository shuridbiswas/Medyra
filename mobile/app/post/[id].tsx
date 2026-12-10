import { useCallback, useEffect, useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space, useTheme } from "../../src/theme";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Loading,
  Screen,
  Text,
  TextField,
} from "../../src/components/ui";
import { RelativeTime } from "../../src/components/relative-time";
import { SafetyNotice } from "../../src/components/safety-notice";
import { useSession } from "../../src/lib/session";
import { PostCard, type PostCardPost } from "../../src/features/feed/post-card";
import { withBadges } from "../../src/features/verification/api";
import {
  COMMENT_MAX_LENGTH,
  createComment,
  deleteComment,
  fetchComments,
  fetchPost,
  savedPostIds,
  setLiked,
  setSaved,
  type Comment,
} from "../../src/features/feed/api";
import { fullName } from "../../src/features/profile/api";

/** One post with its comments. Comments read oldest first, as a conversation does. */
export default function PostDetail() {
  const session = useSession();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [post, setPost] = useState<PostCardPost | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const found = await fetchPost(id, viewerId);
    if (!found) {
      setStatus("missing");
      return;
    }
    const [saved, badged, list] = await Promise.all([
      savedPostIds([found.id], viewerId),
      withBadges([{ id: found.author.id }]),
      fetchComments(found.id),
    ]);
    setPost({ ...found, saved: saved.has(found.id), badge: badged[0]?.badge ?? null });
    setComments(list);
    setStatus("ready");
  }, [id, viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading" || status === "loading") return <Loading label="Opening the post" />;
  if (session.state !== "member") return <Redirect href="/" />;

  if (status === "missing" || !post) {
    return (
      <Screen>
        <EmptyState
          title="Post not available"
          body="It may have been deleted, or it is not visible to you."
        />
      </Screen>
    );
  }

  const author = session.user.id;

  async function addComment() {
    if (busy || body.trim().length === 0) return;
    setBusy(true);
    setError(null);
    const result = await createComment({ postId: post!.id, body, authorId: author });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setBody("");
    await load();
  }

  return (
    <Screen keyboard onRefresh={() => void load()}>
      <PostCard
        post={post}
        viewerId={author}
        onToggleLike={async (p) => {
          const next = !p.likedByViewer;
          setPost({ ...p, likedByViewer: next, likeCount: p.likeCount + (next ? 1 : -1) });
          const result = await setLiked(p.id, next, author);
          if (!result.ok) {
            setPost(p);
            setError(result.message);
          }
        }}
        onToggleSave={async (p) => {
          const next = !p.saved;
          setPost({ ...p, saved: next });
          const result = await setSaved(p.id, next, author);
          if (!result.ok) {
            setPost(p);
            setError(result.message);
          }
        }}
      />

      <Text variant="heading" tone="heading">
        {comments.length === 0
          ? "No comments yet"
          : `${comments.length} ${comments.length === 1 ? "comment" : "comments"}`}
      </Text>

      {comments.map((comment) => (
        <CommentRow
          key={comment.id}
          comment={comment}
          viewerId={author}
          onDelete={async () => {
            const result = await deleteComment(comment.id, author);
            if (result.ok) await load();
            else setError(result.message);
          }}
          onReport={() =>
            router.push({ pathname: "/report", params: { target: "comment", id: comment.id } })
          }
        />
      ))}

      <View style={styles.composer}>
        <TextField
          label="Add a comment"
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={COMMENT_MAX_LENGTH + 50}
          counter={{ value: body.length, max: COMMENT_MAX_LENGTH }}
          placeholder="Share your perspective"
        />
        <SafetyNotice compact />
        {error ? (
          <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button
          label="Comment"
          block
          busy={busy}
          disabled={body.trim().length === 0 || body.length > COMMENT_MAX_LENGTH}
          onPress={addComment}
        />
      </View>
    </Screen>
  );
}

/** A comment cannot be edited -- there is no update grant on `post_comments` -- only deleted. */
function CommentRow({
  comment,
  viewerId,
  onDelete,
  onReport,
}: {
  comment: Comment;
  viewerId: string;
  onDelete: () => void;
  onReport: () => void;
}) {
  const theme = useTheme();
  const name = fullName(comment.author);
  return (
    <Card>
      <View style={styles.commentHeader}>
        <Avatar name={name} path={comment.author.avatar_path} size="sm" />
        <View style={styles.commentWho}>
          <Text variant="label" tone="heading" numberOfLines={1}>
            {name}
          </Text>
          <RelativeTime iso={comment.created_at} />
        </View>
        {comment.author.id === viewerId ? (
          <Button label="Delete" variant="quiet" haptic={false} onPress={onDelete} />
        ) : (
          <Button label="Report" variant="quiet" haptic={false} onPress={onReport} />
        )}
      </View>
      <Text variant="body" style={{ color: theme.color.ink }}>
        {comment.body}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  composer: { gap: space.md, paddingTop: space.lg },
  commentHeader: { flexDirection: "row", alignItems: "center", gap: space.sm },
  commentWho: { flex: 1 },
});
