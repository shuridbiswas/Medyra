/**
 * The Medyra icon set. Each icon is the supplied PNG (public/icons) used as a mask, so it takes
 * the text colour of whatever holds it, like the Lucide icons it sits beside. It renders an
 * <svg>, so size utilities and button styles that target `svg` keep working.
 *
 * Decorative by default: give the control or the text next to it the accessible name.
 */
import type { ComponentType, SVGProps } from "react";
import { cn } from "@/lib/utils";

export type IconProps = SVGProps<SVGSVGElement>;
/** Accepts these icons and Lucide ones. */
export type IconType = ComponentType<IconProps>;

/** Every file in public/icons that a component below uses. */
export const ICON_FILES: string[] = [];

function icon(file: string): IconType {
  ICON_FILES.push(file);
  const url = `url("/icons/${file}.png")`;
  return function Icon({ className, style, ...props }: IconProps) {
    return (
      <svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        data-icon={file}
        className={cn("icon-mask shrink-0", className)}
        style={{ "--icon": url, ...style } as React.CSSProperties}
        {...props}
      >
        <rect width="24" height="24" />
      </svg>
    );
  };
}

// Navigation
export const HomeIcon = icon("home");
export const HomeFilledIcon = icon("home-filled");
export const CommunitiesIcon = icon("communities");
export const ComposeIcon = icon("compose");
export const SearchIcon = icon("search");
export const ProfileIcon = icon("profile");
export const ProfileFilledIcon = icon("profile-filled");
export const BackIcon = icon("back");
export const ForwardIcon = icon("forward");
export const CloseIcon = icon("close");
export const ExternalIcon = icon("external");
export const MoreIcon = icon("more");
export const CheckIcon = icon("check");
export const NotificationsIcon = icon("notifications");

// Posts
export const CommentIcon = icon("comment");
export const EditIcon = icon("edit");
export const DeleteIcon = icon("delete");
export const LikeIcon = icon("like");
export const LikedIcon = icon("liked");
export const ReportIcon = icon("report");
export const SaveIcon = icon("save");
export const SavedIcon = icon("saved");

// Feed categories
export const DiscussionIcon = icon("discussion");
export const AcademicIcon = icon("academic");
export const CareerIcon = icon("career");
export const AdviceIcon = icon("advice");
export const ResearchIcon = icon("research");
export const AchievementIcon = icon("achievement");
export const QuestionIcon = icon("question");

// Communities
export const AnnouncementIcon = icon("announcement");
export const InstitutionIcon = icon("institution");
export const InterestIcon = icon("interest");
export const MembersIcon = icon("members");
export const PrivateIcon = icon("private");
export const PublicIcon = icon("public");
export const RegionIcon = icon("region");

// People
export const ConnectionsIcon = icon("connections");
export const DiscoverIcon = icon("discover");
export const RequestIcon = icon("request");
export const AcceptedIcon = icon("accepted");
export const MessagesIcon = icon("messages");
export const MentorshipIcon = icon("mentorship");

// Notification types
export const ReplyIcon = icon("reply");
export const EventIcon = icon("event");
export const JoinRequestIcon = icon("join-request");
export const WarningIcon = icon("warning");
export const CheckCircleIcon = icon("check-circle");
export const MentionIcon = icon("mention");

// Settings
export const AuthenticatorIcon = icon("authenticator");
export const BlockedIcon = icon("blocked");
export const DownloadIcon = icon("download");
export const EmailIcon = icon("email");
export const GuidelinesIcon = icon("guidelines");
export const MutedIcon = icon("muted");
export const PasswordIcon = icon("password");
export const PrivacyIcon = icon("privacy");
export const SettingsIcon = icon("settings");
export const SignOutIcon = icon("sign-out");

// Verification
export const ApprovedIcon = icon("approved");
export const EducationIcon = icon("education");
export const PendingIcon = icon("pending");
export const SafetyIcon = icon("safety");
export const SchoolEmailIcon = icon("school-email");
