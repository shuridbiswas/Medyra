import { supabase } from "../../lib/supabase";

/**
 * The notification inbox.
 *
 * Rows are inserted only by database triggers -- members have no insert grant -- and they carry a
 * type, an actor and an entity id but **never any text from the content**. That is why the
 * sentences below are built here from the type, exactly as `notifications/format.ts` does on the
 * web: there is nothing to quote, by design.
 *
 * `read_at` is the only column a member may update.
 */
export type NotificationRow = {
  id: string;
  type: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
  read_at: string | null;
  actor: {
    id: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
    avatar_path: string | null;
  } | null;
};

const SELECT: string =
  "id, type, entity_type, entity_id, created_at, read_at, actor:profiles!notifications_actor_id_fkey(id, username, first_name, last_name, avatar_path)";

export async function fetchNotifications(viewerId: string, limit = 50): Promise<NotificationRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("notifications")
    .select(SELECT)
    .eq("recipient_id", viewerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as unknown as NotificationRow[];
}

export async function unreadCount(viewerId: string): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("recipient_id", viewerId)
    .is("read_at", null);
  return count ?? 0;
}

/** Marks everything read. The `recipient_id` filter is required: there is no "update all" here. */
export async function markAllRead(viewerId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", viewerId)
    .is("read_at", null);
}

const actorName = (row: NotificationRow): string =>
  [row.actor?.first_name, row.actor?.last_name].filter(Boolean).join(" ") || "Someone";

/**
 * The sentence for one notification. An anonymous forum writer has no actor, and the wording
 * never implies one -- the anonymity rules mean `actor_id` is null for those rows on purpose.
 */
export function describe(row: NotificationRow): string {
  const who = actorName(row);
  switch (row.type) {
    case "connection_request":
      return `${who} wants to connect with you.`;
    case "connection_accepted":
      return `${who} accepted your connection request.`;
    case "post_comment":
      return `${who} commented on your post.`;
    case "comment_reply":
      return `${who} also commented on a post you commented on.`;
    case "mention":
      return `${who} mentioned you.`;
    case "community_event":
      return "There is an update in one of your communities.";
    case "community_join_request":
      return `${who} asked to join a community you moderate.`;
    case "community_request_approved":
      return "Your request to join a community was approved.";
    case "community_post_removed":
      return "A moderator removed one of your community posts.";
    case "mentorship_event":
      return "There is an update to one of your mentorships.";
    case "forum_answer":
      return "Someone answered your question.";
    case "forum_reply":
      return "Someone replied on a question you follow.";
    case "forum_answer_accepted":
      return "Your answer was accepted.";
    default:
      return "You have a new notification.";
  }
}

/** Where tapping a notification goes, or null when the app has no screen for it yet. */
export function targetOf(row: NotificationRow): string | null {
  if (row.entity_type === "post" && row.entity_id) return `/post/${row.entity_id}`;
  if (row.type === "connection_request") return "/network";
  if (row.type === "connection_accepted" && row.actor?.username) {
    return `/member/${row.actor.username}`;
  }
  return null;
}
