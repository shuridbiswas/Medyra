import { useEffect, useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../src/theme";
import { Button, ChipChoice, Loading, Screen, Text, TextField } from "../src/components/ui";
import { SafetyNotice } from "../src/components/safety-notice";
import { useSession } from "../src/lib/session";
import { createCommunityPost } from "../src/features/communities/api";
import {
  POST_CATEGORIES,
  POST_MAX_LENGTH,
  createPost,
  fetchPost,
  updatePost,
  type PostCategory,
} from "../src/features/feed/api";

/**
 * Writing or editing a post. Presented as a form sheet by the root stack, which is what iOS does
 * for a short compose task -- it keeps the feed visible underneath and dismisses with a swipe.
 *
 * The fields are controlled. React 19 resets an uncontrolled form after submit, so a failed post
 * would silently lose everything the member wrote; the web composer is controlled for exactly
 * this reason.
 */
export default function Compose() {
  const session = useSession();
  const router = useRouter();
  const { id, community } = useLocalSearchParams<{ id?: string; community?: string }>();
  const editing = typeof id === "string" && id.length > 0;
  // Set when the sheet was opened from a community. A new post then goes into that community
  // instead of the home feed; editing never moves a post between the two.
  const communityId = !editing && typeof community === "string" && community.length > 0
    ? community
    : null;

  const [body, setBody] = useState("");
  const [category, setCategory] = useState<PostCategory>("general_discussion");
  const [loading, setLoading] = useState(editing);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const viewerId = session.state === "member" ? session.user.id : null;

  useEffect(() => {
    if (!editing || !viewerId) return;
    let active = true;
    void fetchPost(id, viewerId).then((post) => {
      if (!active) return;
      if (post) {
        setBody(post.body);
        setCategory(post.category as PostCategory);
      } else {
        setError("That post is no longer available.");
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [editing, id, viewerId]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  if (loading) return <Loading label="Opening your post" />;

  const author = session.user.id;
  const over = body.length > POST_MAX_LENGTH;

  async function submit() {
    if (busy || over || body.trim().length === 0) return;
    setBusy(true);
    setError(null);
    const result = editing
      ? await updatePost({ id, body, category, authorId: author })
      : communityId
        ? await createCommunityPost({ viewerId: author, communityId, body, category })
        : await createPost({ body, category, authorId: author });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    // Back to wherever the sheet was opened from. The feed reloads on focus.
    router.back();
  }

  return (
    <Screen keyboard>
      <View style={styles.block}>
        <Text variant="label" tone="heading">
          Category
        </Text>
        <ChipChoice
          options={POST_CATEGORIES}
          selected={[category]}
          onSelect={(value) => setCategory(value as PostCategory)}
          label="Category"
        />
      </View>

      <TextField
        label="Your post"
        value={body}
        onChangeText={setBody}
        multiline
        autoFocus={!editing}
        maxLength={POST_MAX_LENGTH + 100}
        counter={{ value: body.length, max: POST_MAX_LENGTH }}
        placeholder="What would you like to share?"
      />

      <SafetyNotice />

      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button label="Cancel" variant="quiet" haptic={false} onPress={() => router.back()} />
        <Button
          label={editing ? "Save changes" : "Post"}
          busy={busy}
          disabled={over || body.trim().length === 0}
          onPress={submit}
          style={styles.grow}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  actions: { flexDirection: "row", gap: space.md, alignItems: "center" },
  grow: { flex: 1 },
});
