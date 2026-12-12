import { supabase } from "../../lib/supabase";
import { withBadges, type MemberBadge } from "../verification/api";
import { typesInGroup, type MemberGroup, type MentorshipFilter } from "./options";

/**
 * The member directory, connections and follows.
 *
 * One row per pair in `connections`, in either direction, with a unique index on
 * `least/greatest` so there can never be two. Accepting is the only update and only the addressee
 * may do it; declining, withdrawing and removing are all deletes. Follows are separate and
 * one-way. Every count comes from rows.
 *
 * Blocks are private to the blocker: the directory hides members the viewer has blocked, and the
 * other direction is enforced on writes by row level security. No message here ever says a block
 * was the reason something failed.
 */
export type DirectoryMember = {
  id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  headline: string | null;
  avatar_path: string | null;
  member_type: string | null;
  fields: string[] | null;
  institution: string | null;
  open_to_mentor: boolean | null;
  looking_for_mentorship: boolean | null;
  badge?: MemberBadge | null;
};

/**
 * Widened to `string` on purpose. PostgREST's types parse a literal select string to infer the
 * row shape, and eleven columns plus a chain of filters exceeds TypeScript's recursion limit
 * (TS2589) -- this project has no generated database types for it to lean on. The rows are given
 * their shape by the explicit `DirectoryMember` casts below, so nothing is inferred loosely twice.
 */
const MEMBER_COLUMNS: string =
  "id, username, first_name, last_name, headline, avatar_path, member_type, fields, institution, open_to_mentor, looking_for_mentorship";

export const DIRECTORY_PAGE_SIZE = 20;

/** Members who chose to be listed. Each search term must match the name or the username. */
export async function searchMembers(options: {
  q?: string;
  field?: string | null;
  /** Students, professionals or researchers; the group's member types are matched with `in`. */
  group?: MemberGroup | null;
  /** Offering mentorship or looking for it. These are self-reported flags, never verified. */
  mentorship?: MentorshipFilter | null;
  viewerId: string;
  page?: number;
}): Promise<{ members: DirectoryMember[]; total: number }> {
  if (!supabase) return { members: [], total: 0 };

  const base = supabase
    .from("profiles")
    .select(MEMBER_COLUMNS, { count: "exact" })
    .eq("onboarding_completed", true)
    .eq("directory_listed", true)
    .not("username", "is", null)
    .neq("id", options.viewerId);

  // Each added filter widens the builder's type, and PostgREST's types grow fast enough that a
  // loop of them exceeds TypeScript's recursion limit. Pinning the type to the builder's own
  // shape keeps the chain flat; it narrows nothing away, because every call returns the builder.
  type Query = typeof base;
  let query: Query = base;

  const blocked = await blockedIds(options.viewerId);
  if (blocked.length > 0) query = query.not("id", "in", `(${blocked.join(",")})`) as Query;

  for (const term of (options.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 4)) {
    // Each term is ANDed; the three columns inside one term are ORed, as on the web. Characters
    // that would change how PostgREST parses the filter are stripped, never escaped.
    const safe = term.replace(/[%,().*]/g, "");
    if (safe.length === 0) continue;
    query = query.or(
      `username.ilike.%${safe}%,first_name.ilike.%${safe}%,last_name.ilike.%${safe}%`,
    ) as Query;
  }
  if (options.field) query = query.contains("fields", [options.field]) as Query;

  const types = typesInGroup(options.group ?? null);
  if (types) query = query.in("member_type", [...types]) as Query;

  // Both mentorship flags are self-reported: a member ticks them in onboarding or on their
  // profile. Nothing verifies them, and the UI that uses this filter has to say so.
  if (options.mentorship === "offering") query = query.eq("open_to_mentor", true) as Query;
  if (options.mentorship === "seeking") query = query.eq("looking_for_mentorship", true) as Query;

  const page = options.page ?? 0;
  const { data, error, count } = await query
    .order("first_name", { ascending: true })
    .range(page * DIRECTORY_PAGE_SIZE, page * DIRECTORY_PAGE_SIZE + DIRECTORY_PAGE_SIZE - 1);

  if (error || !data) return { members: [], total: 0 };
  const members = await withBadges(data as unknown as DirectoryMember[]);
  return { members, total: count ?? members.length };
}

/** Ids the viewer has blocked. Private to them; used to hide, never to explain a refusal. */
async function blockedIds(viewerId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data } = await supabase.from("member_blocks").select("blocked_id").eq("blocker_id", viewerId);
  return ((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id);
}

export type ConnectionState =
  | { kind: "none" }
  | { kind: "pending-sent" }
  | { kind: "pending-received"; id: string }
  | { kind: "connected" };

/** How the viewer stands with one other member. Pending rows are visible only to the two people. */
export async function connectionWith(
  viewerId: string,
  otherId: string,
): Promise<ConnectionState> {
  if (!supabase) return { kind: "none" };
  const { data } = await supabase
    .from("connections")
    .select("id, requester_id, addressee_id, status")
    .or(
      `and(requester_id.eq.${viewerId},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${viewerId})`,
    )
    .maybeSingle();

  const row = data as { id: string; requester_id: string; status: string } | null;
  if (!row) return { kind: "none" };
  if (row.status === "accepted") return { kind: "connected" };
  return row.requester_id === viewerId
    ? { kind: "pending-sent" }
    : { kind: "pending-received", id: row.id };
}

type Result = { ok: true } | { ok: false; message: string };

/**
 * Every refusal gives the same sentence. A block, a suspended account and a member who has gone
 * all look identical from here, which is the point: a distinct message would disclose something
 * the other member did not choose to share.
 */
const REFUSED = "That request could not be sent.";

export async function requestConnection(viewerId: string, otherId: string): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { error } = await supabase
    .from("connections")
    .insert({ requester_id: viewerId, addressee_id: otherId });
  if (error) return { ok: false, message: error.code === "23505" ? "You have already connected." : REFUSED };
  return { ok: true };
}

/** Accept is the only update, and only the addressee's row allows it. */
export async function acceptConnection(id: string, viewerId: string): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { data, error } = await supabase
    .from("connections")
    .update({ status: "accepted" })
    .eq("id", id)
    .eq("addressee_id", viewerId)
    .select("id");
  if (error || !data || data.length === 0) return { ok: false, message: REFUSED };
  return { ok: true };
}

/** Decline, withdraw and remove are all the same delete; RLS allows it only for the two people. */
export async function removeConnection(viewerId: string, otherId: string): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { error } = await supabase
    .from("connections")
    .delete()
    .or(
      `and(requester_id.eq.${viewerId},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${viewerId})`,
    );
  return error ? { ok: false, message: REFUSED } : { ok: true };
}

export type PendingRequest = { id: string; member: DirectoryMember; created_at: string };

/** Requests waiting for the viewer's answer. */
export async function incomingRequests(viewerId: string): Promise<PendingRequest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("connections")
    .select(`id, created_at, member:profiles!connections_requester_id_fkey(${MEMBER_COLUMNS})`)
    .eq("addressee_id", viewerId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  const rows = (data as unknown as { id: string; created_at: string; member: DirectoryMember | null }[])
    .filter((r) => r.member !== null);
  const withBadge = await withBadges(rows.map((r) => r.member as DirectoryMember));
  return rows.flatMap((r, i) => {
    const member = withBadge[i];
    return member ? [{ id: r.id, created_at: r.created_at, member }] : [];
  });
}

/** The viewer's accepted connections. */
export async function myConnections(viewerId: string): Promise<DirectoryMember[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("connections")
    .select(
      `requester:profiles!connections_requester_id_fkey(${MEMBER_COLUMNS}), addressee:profiles!connections_addressee_id_fkey(${MEMBER_COLUMNS})`,
    )
    .eq("status", "accepted")
    .or(`requester_id.eq.${viewerId},addressee_id.eq.${viewerId}`);
  if (error || !data) return [];

  const rows = data as unknown as {
    requester: DirectoryMember | null;
    addressee: DirectoryMember | null;
  }[];
  const others = rows
    .map((r) => (r.requester?.id === viewerId ? r.addressee : r.requester))
    .filter((m): m is DirectoryMember => m !== null && m.id !== viewerId);
  return withBadges(others);
}

export async function isFollowing(viewerId: string, otherId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase
    .from("follows")
    .select("follower_id")
    .eq("follower_id", viewerId)
    .eq("followee_id", otherId)
    .maybeSingle();
  return data !== null;
}

export async function setFollowing(
  viewerId: string,
  otherId: string,
  following: boolean,
): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  if (following) {
    const { error } = await supabase
      .from("follows")
      .insert({ follower_id: viewerId, followee_id: otherId });
    if (error && error.code !== "23505") return { ok: false, message: REFUSED };
    return { ok: true };
  }
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", viewerId)
    .eq("followee_id", otherId);
  return error ? { ok: false, message: REFUSED } : { ok: true };
}

/**
 * Requests the viewer sent that are still waiting. Shown so a member can see what is outstanding
 * and take it back; the other person is never told a request was withdrawn.
 */
export async function sentRequests(viewerId: string): Promise<PendingRequest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("connections")
    .select(`id, created_at, member:profiles!connections_addressee_id_fkey(${MEMBER_COLUMNS})`)
    .eq("requester_id", viewerId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  const rows = (data as unknown as { id: string; created_at: string; member: DirectoryMember | null }[])
    .filter((r) => r.member !== null);
  const withBadge = await withBadges(rows.map((r) => r.member as DirectoryMember));
  return rows.flatMap((r, i) => {
    const member = withBadge[i];
    return member ? [{ id: r.id, created_at: r.created_at, member }] : [];
  });
}

/**
 * Declining a request, or taking back one you sent. Both are deletes of the same row, and both
 * are scoped to the viewer's own side of it -- row level security allows a delete only for the
 * two people in the pair, and the extra filter here means a wrong id deletes nothing rather than
 * someone else's row.
 */
export async function dropRequest(
  id: string,
  viewerId: string,
  side: "incoming" | "sent",
): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { error, count } = await supabase
    .from("connections")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("status", "pending")
    .eq(side === "incoming" ? "addressee_id" : "requester_id", viewerId);
  if (error || count === 0) return { ok: false, message: REFUSED };
  return { ok: true };
}

/** Blocking from the app, matching the web's profile and Settings actions. */
export async function blockMember(viewerId: string, otherId: string): Promise<Result> {
  if (!supabase) return { ok: false, message: "Not configured." };
  const { error } = await supabase
    .from("member_blocks")
    .insert({ blocker_id: viewerId, blocked_id: otherId });
  if (error && error.code !== "23505") return { ok: false, message: "That could not be done." };
  return { ok: true };
}

/**
 * Members worth suggesting to someone who has not searched for anything yet.
 *
 * Deliberately a thin one: members who share a field with the viewer, minus everyone they are
 * already connected to or have a request open with, in the order the directory returns. There is
 * no ranking, no "people you may know" inference from who else looked at whom, and nothing is
 * read that the viewer could not have found by setting the field filter themselves -- it is the
 * same query with the same row level security, run for them.
 *
 * An empty result is the honest answer when the viewer has no field set or knows everyone.
 *
 * The viewer's own field is read here rather than taken from the session: the session profile is
 * fetched on every cold start and is deliberately small, and this runs only when somebody opens
 * the tab without searching.
 */
export async function suggestedMembers(options: {
  viewerId: string;
  limit?: number;
}): Promise<DirectoryMember[]> {
  const { viewerId, limit = 5 } = options;
  if (!supabase) return [];

  const { data } = await supabase
    .from("profiles")
    .select("fields")
    .eq("id", viewerId)
    .maybeSingle();
  const field = (data as { fields: string[] | null } | null)?.fields?.[0] ?? null;
  if (!field) return [];

  const [{ members }, connections, incoming, outgoing] = await Promise.all([
    searchMembers({ field, viewerId }),
    myConnections(viewerId),
    incomingRequests(viewerId),
    sentRequests(viewerId),
  ]);

  const known = new Set<string>([
    ...connections.map((m) => m.id),
    ...incoming.map((r) => r.member.id),
    ...outgoing.map((r) => r.member.id),
  ]);
  return members.filter((m) => !known.has(m.id)).slice(0, limit);
}
