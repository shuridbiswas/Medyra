import {
  AcceptedIcon,
  CheckCircleIcon,
  CommentIcon,
  DiscussionIcon,
  EducationIcon,
  EventIcon,
  JoinRequestIcon,
  MentionIcon,
  MentorshipIcon,
  MessagesIcon,
  ReplyIcon,
  RequestIcon,
  WarningIcon,
  type IconType,
} from "@/components/icons";
import type { NotificationType } from "@/lib/supabase/database.types";

/**
 * What kind of thing happened, shown on the member's avatar. Decorative: the sentence says it.
 * An accepted answer gets a plain tick, not the seal, which means "Verified" elsewhere.
 */
export const NOTIFICATION_ICONS: Record<NotificationType, IconType> = {
  connection_request: RequestIcon,
  connection_accepted: AcceptedIcon,
  post_comment: CommentIcon,
  comment_reply: ReplyIcon,
  mention: MentionIcon,
  community_event: EventIcon,
  mentorship_event: MentorshipIcon,
  community_join_request: JoinRequestIcon,
  community_request_approved: CheckCircleIcon,
  community_post_removed: WarningIcon,
  forum_answer: DiscussionIcon,
  forum_reply: ReplyIcon,
  forum_answer_accepted: CheckCircleIcon,
  message_request: MessagesIcon,
  verification_update: EducationIcon,
};
