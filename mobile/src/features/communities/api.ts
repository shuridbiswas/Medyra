import { db } from "../../lib/supabase";
import { withBadges } from "../verification/api";
import { fetchPostsByIds, type FeedPost } from "../feed/api";
import type { DirectoryMember } from "../network/api";
import { COMMUNITY_PAGE_SIZE, MEMBERS_PAGE_SIZE, type CommunityKind } from "./options";

/**
 * Communities, read and joined from the app.
 *
 * **What a private community gives away, and what it does not.** Every member can read the
 * `communities` row itself -- name, description, rules, kind -- so that a private community can
 * be found and asked about. Nothing inside it is readable without a membership row:
 * `community_members`, `community_announcements`, and the posts, comments and likes attached to
 * it are all behind `private.can_read_community`, which answers true only for a public community
 * or one the caller belongs to. The app does not try to read inside, and where a count is not
 * visible it is `null` and the screen says "members only" rather than "0".
 *
 * **Joining.** A public community is a plain insert into `community_members`; the policy checks
 * the community really is public and not archived, and that the caller is not banned. A private
 * one is an insert into `community_requests`, and a moderator decides. Neither of those is a
 * decision this app makes, and `42501` from either never says which condition failed -- a ban is
 * not something to announce.
 *
 * **Moderation is absent on purpose.** Deciding requests, setting roles, banning and removing
 * posts are `security definer` functions that check the caller's role and write an append-only
 * audit row. They have no screen here; a moderator uses the website, and the community screen
 * says so instead of showing controls that would need a second copy of those rules.
 */
export type Community = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: string;
  visibility: string;
  institution: string | null;
  region_label: string | null;
  country: string | null;
  created_at: string;
  rules?: string | null;
  created_by?: string;
  /** Null when the member list is not visible: a private community the viewer is not in. */
  memberCount: number | null;
  role: string | null;
  requestPending: boolean;
};

type ListRow = Omit<Community, "memberCount" | "role" | "requestPending"> & {
  members: { count: number }[];
};

const LIST_COLUMNS: string =
  "id, slug, name, description, kind, visibility, institution, region_label, country, created_at, members:community_members(count)";

export type Result = { ok: true } | { ok: false; message: string };

/**
 * One sentence for every refusal a join can give.
 *
 * It does not distinguish a ban, a closed community, a private one or a race with a moderator,
 * because telling someone they are banned from a community they cannot see is itself a leak.
 */
const JOIN_REFUSED = "You can't join this community right now.";

/** The viewer's own role and pending request for a set of communities. Two small keyed reads. */
async function viewerState(
  viewerId: string,
  ids: string[],
): Promise<{ roles: Map<string, string>; pending: Set<string> }> {
  const roles = new Map<string, string>();
  const pending = new Set<string>();
  if (ids.length === 0) return { roles, pending };
  const [members, requests] = await Promise.all([
    db()
      .from("community_members")
      .select("community_id, role")
      .eq("user_id", viewerId)
      .in("community_id", ids),
    db()
      .from("community_requests")
      .select("community_id")
      .eq("user_id", viewerId)
      .eq("status", "pending")
      .in("community_id", ids),
  ]);
  for (const m of (members.data ?? []) as { community_id: string; role: string }[]) {
    roles.set(m.community_id, m.role);
  }
  for (const r of (requests.data ?? []) as { community_id: string }[]) pending.add(r.community_id);
  return { roles, pending };
}

function toCommunity(
  row: ListRow,
  roles: Map<string, string>,
  pending: Set<string>,
): Community {
  const { members, ...rest } = row;
  const role = roles.get(row.id) ?? null;
  // The embedded count comes back as 0 for a private community the viewer is not in, because row
  // level security hides the member rows. Reporting that as zero members would be a lie, so it
  // becomes null and the screen phrases it as hidden.
  const visible = row.visibility === "public" || role !== null;
  return {
    ...rest,
    memberCount: visible ? (members[0]?.count ?? 0) : null,
    role,
    requestPending: pending.has(row.id),
  };
}

export async function listCommunities(options: {
  viewerId: string;
  q?: string;
  kind?: CommunityKind | null;
  /** "mine" lists only the communities the viewer belongs to. */
  scope?: "all" | "mine";
  page?: number;
}): Promise<{ items: Community[]; total: number }> {
  const { viewerId, q, kind, scope = "all", page = 0 } = options;

  let mineIds: string[] | null = null;
  if (scope === "mine") {
    const { data, error } = await db()
      .from("community_members")
      .select("community_id")
      .eq("user_id", viewerId)
      .limit(500);
    if (error) return { items: [], total: 0 };
    mineIds = ((data ?? []) as { community_id: string }[]).map((m) => m.community_id);
    if (mineIds.length === 0) return { items: [], total: 0 };
  }

  const base = db()
    .from("communities")
    .select(LIST_COLUMNS, { count: "exact" })
    .is("archived_at", null);
  type Query = typeof base;
  let query: Query = base;

  if (mineIds) query = query.in("id", mineIds) as Query;
  if (kind) query = query.eq("kind", kind) as Query;
  if (q) {
    // Characters that would change how PostgREST parses the filter are stripped, never escaped.
    const safe = q.trim().replace(/[%,().*]/g, "");
    if (safe.length > 0) {
      query = query.or(
        `name.ilike.%${safe}%,description.ilike.%${safe}%,institution.ilike.%${safe}%`,
      ) as Query;
    }
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * COMMUNITY_PAGE_SIZE, page * COMMUNITY_PAGE_SIZE + COMMUNITY_PAGE_SIZE - 1);
  if (error || !data) return { items: [], total: 0 };

  const rows = data as unknown as ListRow[];
  const { roles, pending } = await viewerState(
    viewerId,
    rows.map((r) => r.id),
  );
  return {
    items: rows.map((r) => toCommunity(r, roles, pending)),
    total: count ?? rows.length,
  };
}

export async function fetchCommunity(viewerId: string, slug: string): Promise<Community | null> {
  const { data } = await db()
    .from("communities")
    .select(`${LIST_COLUMNS}, rules, created_by`)
    .eq("slug", slug)
    .is("archived_at", null)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as ListRow;
  const { roles, pending } = await viewerState(viewerId, [row.id]);
  return toCommunity(row, roles, pending);
}

/** Join a public community. Already a member (23505) is the state asked for, so it succeeds. */
export async function joinCommunity(viewerId: string, communityId: string): Promise<Result> {
  const { error } = await db()
    .from("community_members")
    .insert({ community_id: communityId, user_id: viewerId });
  if (error && error.code !== "23505") return { ok: false, message: JOIN_REFUSED };
  return { ok: true };
}

/**
 * Ask to join a private community. The message is optional and is read by its moderators; it is
 * not content anyone else sees, and it is never put in a notification.
 */
export async function requestToJoin(
  viewerId: string,
  communityId: string,
  message: string,
): Promise<Result> {
  const trimmed = message.trim();
  const { error } = await db()
    .from("community_requests")
    .insert({
      community_id: communityId,
      user_id: viewerId,
      message: trimmed.length > 0 ? trimmed.slice(0, 500) : null,
    });
  if (error && error.code !== "23505") return { ok: false, message: JOIN_REFUSED };
  return { ok: true };
}

/** Take back a pending request. Only a pending one of the viewer's own can be deleted. */
export async function withdrawRequest(viewerId: string, communityId: string): Promise<Result> {
  const { error } = await db()
    .from("community_requests")
    .delete()
    .eq("community_id", communityId)
    .eq("user_id", viewerId)
    .eq("status", "pending");
  return error ? { ok: false, message: "That could not be withdrawn." } : { ok: true };
}

/**
 * Leave a community. The owner cannot (the policy excludes `role = 'owner'`), so the screen does
 * not offer it to them -- and if it somehow did, the delete would affect no rows and this reports
 * a failure rather than pretending.
 */
export async function leaveCommunity(viewerId: string, communityId: string): Promise<Result> {
  const { error, count } = await db()
    .from("community_members")
    .delete({ count: "exact" })
    .eq("community_id", communityId)
    .eq("user_id", viewerId)
    .neq("role", "owner");
  if (error || count === 0) return { ok: false, message: "You could not be removed." };
  return { ok: true };
}

export type CommunityMemberEntry = {
  role: string;
  joined_at: string;
  member: DirectoryMember;
};

/**
 * The member list. Returns nothing at all for a private community the viewer is not in -- not an
 * error, because an error would confirm the community has members. The caller distinguishes the
 * two cases from `community.memberCount === null`, which it already knows.
 */
export async function fetchCommunityMembers(
  communityId: string,
  page = 0,
): Promise<CommunityMemberEntry[]> {
  const { data, error } = await db()
    .from("community_members")
    .select(
      "role, joined_at, member:profiles!community_members_user_id_fkey(id, username, first_name, last_name, headline, avatar_path, member_type, fields, institution, open_to_mentor, looking_for_mentorship)",
    )
    .eq("community_id", communityId)
    .order("role")
    .order("joined_at")
    .range(page * MEMBERS_PAGE_SIZE, page * MEMBERS_PAGE_SIZE + MEMBERS_PAGE_SIZE - 1);
  if (error || !data) return [];

  const rows = (
    data as unknown as { role: string; joined_at: string; member: DirectoryMember | null }[]
  ).filter((r) => r.member !== null);
  const badged = await withBadges(rows.map((r) => r.member as DirectoryMember));
  return rows.flatMap((r, i) => {
    const member = badged[i];
    return member ? [{ role: r.role, joined_at: r.joined_at, member }] : [];
  });
}

export type Announcement = {
  id: string;
  title: string;
  body: string;
  created_at: string;
};

/** Announcements, members-only by policy. Empty for an outsider, which is correct. */
export async function fetchAnnouncements(communityId: string, limit = 5): Promise<Announcement[]> {
  const { data } = await db()
    .from("community_announcements")
    .select("id, title, body, created_at")
    .eq("community_id", communityId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as Announcement[];
}

export const COMMUNITY_FEED_SIZE = 10;

/**
 * A community's posts.
 *
 * `posts` carries `community_id`, and its read policy calls `private.can_read_community`, so this
 * returns nothing for a private community the viewer is not in -- the same shape as an empty one.
 * The screen already knows which case it is in and says "members only" rather than "no posts yet".
 *
 * Keyset paginated on `(created_at desc, id desc)` like the home feed, with the same opaque
 * cursor, so the two lists cannot disagree about ordering.
 */
export async function fetchCommunityPosts(options: {
  communityId: string;
  viewerId: string;
  cursor?: string | null;
}): Promise<{ posts: FeedPost[]; nextCursor: string | null }> {
  const base = db()
    .from("posts")
    .select("id, created_at")
    .eq("community_id", options.communityId);
  type Query = typeof base;
  let query: Query = base;

  if (options.cursor) {
    const [createdAt, id] = options.cursor.split("|");
    query = query.or(
      `created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`,
    ) as Query;
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(COMMUNITY_FEED_SIZE);
  if (error || !data) return { posts: [], nextCursor: null };

  const ids = (data as { id: string; created_at: string }[]).map((r) => r.id);
  const posts = await fetchPostsByIds(ids, options.viewerId);
  const order = new Map(ids.map((id, i) => [id, i]));
  posts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  const last = posts[posts.length - 1];
  const nextCursor =
    ids.length === COMMUNITY_FEED_SIZE && last ? `${last.created_at}|${last.id}` : null;
  return { posts, nextCursor };
}

/**
 * Post into a community.
 *
 * The author id comes from the verified session, never an argument, and `community_id` is one of
 * the two columns the insert grant covers. `private.can_post_in_community` decides whether it is
 * allowed: a member of the community, not banned, not suspended. A refusal is one sentence.
 */
export async function createCommunityPost(input: {
  viewerId: string;
  communityId: string;
  body: string;
  category: string;
}): Promise<Result> {
  const body = input.body.trim();
  if (body.length === 0) return { ok: false, message: "Write something first." };
  const { error } = await db().from("posts").insert({
    author_id: input.viewerId,
    community_id: input.communityId,
    body,
    category: input.category,
  });
  if (error) {
    if (/rate|limit/i.test(error.message)) {
      return { ok: false, message: "You have posted a lot in the last hour. Try again later." };
    }
    return { ok: false, message: "Your post could not be published." };
  }
  return { ok: true };
}
