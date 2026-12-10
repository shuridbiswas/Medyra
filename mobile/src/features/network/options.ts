/**
 * Directory filter groups. A copy of `src/features/network/options.ts` on the web -- the member
 * types inside each group must match `src/features/onboarding/options.ts`, which the onboarding
 * parity test already pins against the web source.
 *
 * The page sizes differ from the web's deliberately: a phone list is scrolled, not paged, so it
 * fetches more per request and appends.
 */
export const MEMBER_GROUPS = [
  {
    value: "student",
    label: "Students",
    types: ["undergraduate_student", "graduate_student", "recent_graduate"],
  },
  {
    value: "professional",
    label: "Professionals",
    types: ["healthcare_professional", "social_services_professional", "educator"],
  },
  { value: "researcher", label: "Researchers", types: ["researcher"] },
] as const;

export type MemberGroup = (typeof MEMBER_GROUPS)[number]["value"];

export const MENTORSHIP_FILTERS = [
  { value: "offering", label: "Open to mentoring" },
  { value: "seeking", label: "Looking for a mentor" },
] as const;

export type MentorshipFilter = (typeof MENTORSHIP_FILTERS)[number]["value"];

/** The member types in a group, for the `in` filter. */
export function typesInGroup(group: MemberGroup | null): readonly string[] | null {
  if (!group) return null;
  return MEMBER_GROUPS.find((g) => g.value === group)?.types ?? null;
}
