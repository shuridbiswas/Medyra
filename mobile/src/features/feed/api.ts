import { supabase } from "../../lib/supabase";

/**
 * Feed reads and the like toggle, against the same tables and the same keyset cursor as
 * `src/features/feed/queries.ts` on the web. Row level security decides what comes back;
 * nothing here widens it.
 *
 * Kept in step with the web by hand. `POST_CATEGORIES` must match `POST_CATEGORIES` there and
 * the `posts_category_valid` CHECK constraint in SQL; a value this app sends that the database
 * does not know is rejected, which is the right failure but an ugly one.
 */
export const POST_CATEGORIES = [
  { value: "general_discussion", label: "General Discussion" },
  { value: "academic_life", label: "Academic Life" },
  { value: "career_journey", label: "Career Journey" },
  { value: "professional_advice", label: "Professional Advice" },
  { value: "research_knowledge", label: "Research and Knowledge" },
  { value: "personal_achievement", label: "Personal Achievement" },
  { value: "questions", label: "Questions" },
] as const;

export type PostCategory = (typeof POST_CATEGORIES)[number]["value"];

export const categoryLabel = (value: string): string =>
  POST_CATEGORIES.find((c) => c.value === value)?.label ?? value;

export type FeedAuthor = {
  id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  headline: string | null;
  avatar_path: string | null;
};

export type FeedPost = {
  id: string;
  category: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: FeedAuthor;
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
};

const AUTHOR =
  "author:profiles!posts_author_id_fkey(id, username, first_name, last_name, headline, avatar_path)";
const POST_SELECT = `id, category, body, created_at, edited_at, ${AUTHOR}, likes:post_likes(count), comments:post_comments(count)`;

/** This app's own page size; it does not have to match the web's. */
export const PAGE_SIZE = 10;

type RawPost = {
  id: string;
  category: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: FeedAuthor | null;
  likes: { count: number }[];
  comments: { count: number }[];
};

export type FeedPage = { posts: FeedPost[]; nextCursor: string | null };

/**
 * Posts by id, shaped exactly like a page of the feed.
 *
 * Used by the saved list, which has ids from `saved_items` and no foreign key to follow. It goes
 * through the same select and the same row level security as the feed, so a post the viewer can
 * no longer see (deleted, or in a community they left) simply does not come back -- the caller
 * counts the difference rather than rendering a blank.
 *
 * The order of `ids` is not preserved; the caller re-sorts.
 */
export async function fetchPostsByIds(ids: string[], viewerId: string): Promise<FeedPost[]> {
  if (!supabase || ids.length === 0) return [];
  const { data, error } = await supabase.from("posts").select(POST_SELECT).in("id", ids);
  if (error || !data) return [];

  const rows = (data as unknown as RawPost[]).filter((r) => r.author !== null);
  const liked = await likedPostIds(rows.map((r) => r.id), viewerId);
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    body: r.body,
    created_at: r.created_at,
    edited_at: r.edited_at,
    author: r.author as FeedAuthor,
    likeCount: r.likes[0]?.count ?? 0,
    commentCount: r.comments[0]?.count ?? 0,
    likedByViewer: liked.has(r.id),
  }));
}

/** `"<created_at>|<id>"`, the same opaque cursor the web uses. */
export const cursorOf = (post: FeedPost): string => `${post.created_at}|${post.id}`;

export async function fetchFeed(
  options: { cursor?: string | null; category?: PostCategory | null; viewerId: string },
): Promise<FeedPage> {
  if (!supabase) return { posts: [], nextCursor: null };
  const { cursor, category, viewerId } = options;

  let query = supabase.from("posts").select(POST_SELECT);
  // The home feed carries no community posts; each community has its own list, as on the web.
  query = query.is("community_id", null);
  if (category) query = query.eq("category", category);
  if (cursor) {
    const [createdAt, id] = cursor.split("|");
    query = query.or(
      `created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`,
    );
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);

  if (error || !data) return { posts: [], nextCursor: null };

  // A null author means the row is not visible to this viewer (blocked, or the profile is gone).
  const rows = (data as unknown as RawPost[]).filter((r) => r.author !== null);
  const liked = await likedPostIds(rows.map((r) => r.id), viewerId);

  const posts: FeedPost[] = rows.map((r) => ({
    id: r.id,
    category: r.category,
    body: r.body,
    created_at: r.created_at,
    edited_at: r.edited_at,
    author: r.author as FeedAuthor,
    likeCount: r.likes[0]?.count ?? 0,
    commentCount: r.comments[0]?.count ?? 0,
    likedByViewer: liked.has(r.id),
  }));

  // A short page means the end; a full one may or may not have more, and asking is cheap.
  const last = posts[posts.length - 1];
  const nextCursor = data.length === PAGE_SIZE && last ? cursorOf(last) : null;
  return { posts, nextCursor };
}

async function likedPostIds(postIds: string[], viewerId: string): Promise<Set<string>> {
  if (!supabase || postIds.length === 0) return new Set();
  const { data } = await supabase
    .from("post_likes")
    .select("post_id")
    .eq("user_id", viewerId)
    .in("post_id", postIds);
  return new Set(((data ?? []) as { post_id: string }[]).map((r) => r.post_id));
}

/**
 * Idempotent, like the web action: liking twice is not an error (23505 means it was already
 * there), and 23503 / 42501 mean the post is gone or no longer visible to this member.
 * `user_id` comes from the signed-in session, never from the caller, and row level security
 * checks it again.
 */
export async function setLiked(
  postId: string,
  liked: boolean,
  viewerId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: "Not configured." };

  if (liked) {
    const { error } = await supabase
      .from("post_likes")
      .insert({ post_id: postId, user_id: viewerId });
    if (error && error.code !== "23505") {
      const gone = error.code === "23503" || error.code === "42501";
      return { ok: false, message: gone ? "That post is no longer available." : "Something went wrong." };
    }
    return { ok: true };
  }

  const { error } = await supabase
    .from("post_likes")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", viewerId);
  return error ? { ok: false, message: "Something went wrong." } : { ok: true };
}

/** Length limits, matching `POST_MAX_LENGTH` / `COMMENT_MAX_LENGTH` and the CHECK constraints. */
export const POST_MAX_LENGTH = 3000;
export const COMMENT_MAX_LENGTH = 1000;

type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (message: string): Result<never> => ({ ok: false, message });

/**
 * Turns a PostgREST error into one sentence for the member.
 *
 * `42501` is row level security refusing the write. It covers several different situations --
 * suspended account, a block, a post that is no longer visible, the second sign-in step not
 * recorded -- and the app deliberately does not try to tell them apart: saying "you are blocked"
 * would confirm something the other member did not choose to share. `P0001` is a trigger, which
 * today means the hourly rate limit.
 */
export function writeError(code: string | undefined, what: string): string {
  if (code === "P0001") return `You have posted a lot in the last hour. Try again later.`;
  if (code === "42501" || code === "23503") return `That ${what} is no longer available to you.`;
  return "Something went wrong. Please try again.";
}

/**
 * Creates a post. `author_id` comes from the signed-in session, never from an argument, and the
 * insert grant on `posts` covers only `author_id, category, body` -- so timestamps and ids cannot
 * be forged from here even if this code tried.
 */
export async function createPost(input: {
  body: string;
  category: PostCategory;
  authorId: string;
}): Promise<Result<FeedPost["id"]>> {
  if (!supabase) return fail("Not configured.");
  const body = input.body.trim();
  if (body.length === 0) return fail("Write something first.");
  if (body.length > POST_MAX_LENGTH) return fail(`Use ${POST_MAX_LENGTH} characters or fewer.`);

  const { data, error } = await supabase
    .from("posts")
    .insert({ author_id: input.authorId, category: input.category, body })
    .select("id")
    .single();

  if (error || !data) return fail(writeError(error?.code, "post"));
  return ok((data as { id: string }).id);
}

/**
 * Edits one of your own posts. The `author_id` filter is belt and braces -- RLS allows updating
 * only your own rows -- and zero affected rows is reported as a failure, never as success.
 */
export async function updatePost(input: {
  id: string;
  body: string;
  category: PostCategory;
  authorId: string;
}): Promise<Result> {
  if (!supabase) return fail("Not configured.");
  const body = input.body.trim();
  if (body.length === 0) return fail("Write something first.");
  if (body.length > POST_MAX_LENGTH) return fail(`Use ${POST_MAX_LENGTH} characters or fewer.`);

  const { data, error } = await supabase
    .from("posts")
    .update({ body, category: input.category })
    .eq("id", input.id)
    .eq("author_id", input.authorId)
    .select("id");

  if (error) return fail(writeError(error.code, "post"));
  if (!data || data.length === 0) return fail("That post could not be updated.");
  return ok(undefined);
}

export async function deletePost(id: string, authorId: string): Promise<Result> {
  if (!supabase) return fail("Not configured.");
  const { data, error } = await supabase
    .from("posts")
    .delete()
    .eq("id", id)
    .eq("author_id", authorId)
    .select("id");
  if (error) return fail(writeError(error.code, "post"));
  if (!data || data.length === 0) return fail("That post could not be deleted.");
  return ok(undefined);
}

/** One post with its author, for the detail screen. Null when it is not visible to the viewer. */
export async function fetchPost(id: string, viewerId: string): Promise<FeedPost | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("posts").select(POST_SELECT).eq("id", id).maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as RawPost;
  if (row.author === null) return null;
  const liked = await likedPostIds([row.id], viewerId);
  return {
    id: row.id,
    category: row.category,
    body: row.body,
    created_at: row.created_at,
    edited_at: row.edited_at,
    author: row.author,
    likeCount: row.likes[0]?.count ?? 0,
    commentCount: row.comments[0]?.count ?? 0,
    likedByViewer: liked.has(row.id),
  };
}

export type Comment = {
  id: string;
  body: string;
  created_at: string;
  author: FeedAuthor;
};

const COMMENT_SELECT = `id, body, created_at, author:profiles!post_comments_author_id_fkey(id, username, first_name, last_name, headline, avatar_path)`;

/** Oldest first, as a conversation reads. The web caps a post's comments at 100; so does this. */
export async function fetchComments(postId: string): Promise<Comment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("post_comments")
    .select(COMMENT_SELECT)
    .eq("post_id", postId)
    .order("created_at", { ascending: true })
    .limit(100);
  if (error || !data) return [];
  return (data as unknown as { id: string; body: string; created_at: string; author: FeedAuthor | null }[])
    .filter((row) => row.author !== null)
    .map((row) => ({ id: row.id, body: row.body, created_at: row.created_at, author: row.author as FeedAuthor }));
}

export async function createComment(input: {
  postId: string;
  body: string;
  authorId: string;
}): Promise<Result> {
  if (!supabase) return fail("Not configured.");
  const body = input.body.trim();
  if (body.length === 0) return fail("Write something first.");
  if (body.length > COMMENT_MAX_LENGTH) return fail(`Use ${COMMENT_MAX_LENGTH} characters or fewer.`);

  const { error } = await supabase
    .from("post_comments")
    .insert({ post_id: input.postId, author_id: input.authorId, body });
  if (error) return fail(writeError(error.code, "post"));
  return ok(undefined);
}

/** There is no update grant on comments, by design: a comment can be deleted but never edited. */
export async function deleteComment(id: string, authorId: string): Promise<Result> {
  if (!supabase) return fail("Not configured.");
  const { data, error } = await supabase
    .from("post_comments")
    .delete()
    .eq("id", id)
    .eq("author_id", authorId)
    .select("id");
  if (error) return fail(writeError(error.code, "comment"));
  if (!data || data.length === 0) return fail("That comment could not be deleted.");
  return ok(undefined);
}

/** Saving a post for later. Private to the member; one row per member and item. */
export async function setSaved(postId: string, saved: boolean, viewerId: string): Promise<Result> {
  if (!supabase) return fail("Not configured.");
  if (saved) {
    const { error } = await supabase
      .from("saved_items")
      .insert({ user_id: viewerId, item_type: "post", item_id: postId });
    // Already saved is not a failure.
    if (error && error.code !== "23505") return fail(writeError(error.code, "post"));
    return ok(undefined);
  }
  const { error } = await supabase
    .from("saved_items")
    .delete()
    .eq("user_id", viewerId)
    .eq("item_type", "post")
    .eq("item_id", postId);
  return error ? fail(writeError(error.code, "post")) : ok(undefined);
}

export async function savedPostIds(postIds: string[], viewerId: string): Promise<Set<string>> {
  if (!supabase || postIds.length === 0) return new Set();
  const { data } = await supabase
    .from("saved_items")
    .select("item_id")
    .eq("user_id", viewerId)
    .eq("item_type", "post")
    .in("item_id", postIds);
  return new Set(((data ?? []) as { item_id: string }[]).map((r) => r.item_id));
}

/** The author's own posts, for the Activity list on a profile. */
export async function fetchPostsByAuthor(
  authorId: string,
  viewerId: string,
  limit = 20,
): Promise<FeedPost[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("posts")
    .select(POST_SELECT)
    .eq("author_id", authorId)
    .is("community_id", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  const rows = (data as unknown as RawPost[]).filter((r) => r.author !== null);
  const liked = await likedPostIds(rows.map((r) => r.id), viewerId);
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    body: r.body,
    created_at: r.created_at,
    edited_at: r.edited_at,
    author: r.author as FeedAuthor,
    likeCount: r.likes[0]?.count ?? 0,
    commentCount: r.comments[0]?.count ?? 0,
    likedByViewer: liked.has(r.id),
  }));
}
