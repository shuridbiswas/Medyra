/**
 * Community kinds, visibilities and labels. A copy of `src/features/communities/options.ts` on
 * the web; the kind values must match the `communities_kind_valid` CHECK constraint.
 *
 * The visibility hints are the honest description of what each one means, and they are what a
 * member reads before joining. Keep them accurate: "private" promises that posts, announcements
 * and the member list are members-only, and that promise is kept by row level security, not by
 * this text.
 */
export const COMMUNITY_KINDS = [
  { value: "profession", label: "Profession" },
  { value: "institution", label: "Institution" },
  { value: "research", label: "Research" },
  { value: "regional", label: "Regional" },
  { value: "interest", label: "Interest" },
] as const;

export type CommunityKind = (typeof COMMUNITY_KINDS)[number]["value"];
export const kindLabel = (value: string): string =>
  COMMUNITY_KINDS.find((k) => k.value === value)?.label ?? "Community";

export const VISIBILITY_HINT: Record<string, string> = {
  public:
    "Any Medyra member can read posts and the member list, and join straight away.",
  private:
    "The name, description and rules are listed so people can find it, but posts, announcements and the member list are visible to members only. A moderator approves each request to join.",
};

export const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  moderator: "Moderator",
  member: "Member",
};

export const COMMUNITY_PAGE_SIZE = 20;
export const MEMBERS_PAGE_SIZE = 30;
