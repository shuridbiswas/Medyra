import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "../../theme";
import {
  Button,
  ChipChoice,
  Loading,
  SettingsGroup,
  SettingsRow,
  Text,
  TextField,
} from "../../components/ui";
import { SafetyNotice } from "../../components/safety-notice";
import { listCommunities, createCommunityPost, type Community } from "../communities/api";
import {
  POST_CATEGORIES,
  POST_MAX_LENGTH,
  createPost,
  fetchPost,
  updatePost,
  type PostCategory,
} from "./api";
import { markFeedStale } from "./revision";

/**
 * Writing or editing a post.
 *
 * One component for both places a post is written: the Post tab, where a member starts from
 * nothing and chooses where it goes, and the sheet that opens over a post being edited or over
 * a community. They had drifted into two copies of the same form.
 *
 * The fields are controlled. React 19 resets an uncontrolled form after submit, so a post that
 * failed to save would silently lose everything the member wrote; the web composer is controlled
 * for exactly this reason.
 */
export function Composer({
  viewerId,
  editingId,
  fixedCommunityId,
  chooseDestination = false,
  onDone,
  onCancel,
}: {
  viewerId: string;
  /** Set when an existing post is being edited. A post never moves between feeds. */
  editingId?: string;
  /** Set when the composer was opened from inside a community. */
  fixedCommunityId?: string;
  /** The Post tab lets the member pick; the sheet already knows where the post goes. */
  chooseDestination?: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const editing = typeof editingId === "string" && editingId.length > 0;

  const [body, setBody] = useState("");
  const [category, setCategory] = useState<PostCategory>("general_discussion");
  const [destination, setDestination] = useState<string | null>(fixedCommunityId ?? null);
  const [mine, setMine] = useState<Community[] | null>(null);
  const [loading, setLoading] = useState(editing);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    void fetchPost(editingId, viewerId).then((post) => {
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
  }, [editing, editingId, viewerId]);

  // Only the Post tab asks where a post goes, and only the communities the member has actually
  // joined can receive one -- posting into a community needs membership, so offering any other
  // would be offering a refusal.
  useEffect(() => {
    if (!chooseDestination) return;
    let active = true;
    void listCommunities({ viewerId, scope: "mine" }).then(({ items }) => {
      if (active) setMine(items);
    });
    return () => {
      active = false;
    };
  }, [chooseDestination, viewerId]);

  const over = body.length > POST_MAX_LENGTH;
  const empty = body.trim().length === 0;

  const submit = useCallback(async () => {
    if (busy || over || empty) return;
    setBusy(true);
    setError(null);
    const result = editing
      ? await updatePost({ id: editingId, body, category, authorId: viewerId })
      : destination
        ? await createCommunityPost({ viewerId, communityId: destination, body, category })
        : await createPost({ body, category, authorId: viewerId });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setBody("");
    // The home feed is now missing a post it should have, or showing an old version of one.
    markFeedStale();
    onDone();
  }, [busy, over, empty, editing, editingId, body, category, viewerId, destination, onDone]);

  if (loading) return <Loading label="Opening your post" />;

  return (
    <>
      {chooseDestination ? (
        <SettingsGroup
          title="Where"
          choice
          footer={
            mine && mine.length === 0
              ? "You have not joined a community yet, so this post goes to the home feed."
              : "A community post is visible to that community. A private community's posts stay inside it."
          }
        >
          <SettingsRow
            label="Home feed"
            detail="Everyone on Medyra"
            selected={destination === null}
            onPress={() => setDestination(null)}
          />
          {(mine ?? []).map((community) => (
            <SettingsRow
              key={community.id}
              label={community.name}
              detail={community.visibility === "private" ? "Private community" : "Public community"}
              selected={destination === community.id}
              onPress={() => setDestination(community.id)}
            />
          ))}
        </SettingsGroup>
      ) : null}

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
        {onCancel ? (
          <Button label="Cancel" variant="quiet" haptic={false} onPress={onCancel} />
        ) : null}
        <Button
          label={editing ? "Save changes" : "Post"}
          busy={busy}
          disabled={over || empty}
          onPress={() => void submit()}
          style={styles.grow}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  actions: { flexDirection: "row", gap: space.md, alignItems: "center" },
  grow: { flex: 1 },
});
