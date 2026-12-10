import { db } from "../../lib/supabase";
import { fetchPostsByIds, type FeedPost } from "../feed/api";

/**
 * The list of a member's saved posts.
 *
 * Saving and unsaving already live in `feed/api.ts` (`setSaved`, `savedPostIds`), because the
 * feed and a post's own screen are where a member taps the bookmark. This file adds only the
 * read in the other direction -- "what have I saved" -- and deliberately does not re-implement
 * the write.
 *
 * `saved_items` is private to its owner: the policies key on `user_id = auth.uid()` for select,
 * insert and delete, there is no update grant, and the insert grant covers only
 * `(user_id, item_type, item_id)`. A save is visible to nobody else and there is no count of
 * "times saved" anywhere, which is the point -- saving is not a signal.
 *
 * `saved_items_type_valid` allows `post`, `forum_question` and `forum_answer`. Only posts have a
 * screen in the app, so a saved forum item is reported as a count with a pointer to the website:
 * not dropped silently, and not faked into the list.
 */
export const SAVED_PAGE_SIZE = 20;

export type SavedList = {
  posts: FeedPost[];
  /** Saved items of a type with no screen here (forum questions and answers). */
  elsewhere: number;
  /** Saved posts no longer visible to the viewer: deleted, or in a community they left. */
  missing: number;
  hasMore: boolean;
};

/**
 * Newest save first.
 *
 * Two reads, not an embed: `saved_items` is generic over item types and has no foreign key to
 * `posts`, so the ids come first and the posts then go through the feed's own read -- which means
 * the same row level security decides what comes back, with no second copy of those rules here.
 */
export async function fetchSaved(viewerId: string, page = 0): Promise<SavedList> {
  const { data, error } = await db()
    .from("saved_items")
    .select("item_id, item_type")
    .eq("user_id", viewerId)
    .order("created_at", { ascending: false })
    .range(page * SAVED_PAGE_SIZE, page * SAVED_PAGE_SIZE + SAVED_PAGE_SIZE - 1);
  if (error || !data) return { posts: [], elsewhere: 0, missing: 0, hasMore: false };

  const rows = data as unknown as { item_id: string; item_type: string }[];
  const postIds = rows.filter((r) => r.item_type === "post").map((r) => r.item_id);
  const elsewhere = rows.length - postIds.length;
  const hasMore = rows.length === SAVED_PAGE_SIZE;

  const posts = await fetchPostsByIds(postIds, viewerId);
  const order = new Map(postIds.map((id, i) => [id, i]));
  posts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return { posts, elsewhere, missing: postIds.length - posts.length, hasMore };
}
