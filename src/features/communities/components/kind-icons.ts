import { CareerIcon, InstitutionIcon, InterestIcon, RegionIcon, ResearchIcon, type IconType } from "@/components/icons";
import type { CommunityKind } from "@/lib/supabase/database.types";

/** One icon per community kind. Decorative: the kind is always written beside it. */
export const KIND_ICONS: Record<CommunityKind, IconType> = {
  profession: CareerIcon,
  institution: InstitutionIcon,
  research: ResearchIcon,
  regional: RegionIcon,
  interest: InterestIcon,
};
