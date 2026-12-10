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
  const nextCursor =
    data.length === PAGE_SIZE && posts.length > 0 ? cursorOf(posts[posts.length - 1]) : null;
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
