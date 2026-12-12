import {
  AcademicIcon,
  AchievementIcon,
  AdviceIcon,
  CareerIcon,
  DiscussionIcon,
  QuestionIcon,
  ResearchIcon,
  type IconType,
} from "@/components/icons";
import type { PostCategory } from "@/features/feed/options";

/** One icon per post category. Decorative: the category name is always written beside it. */
export const CATEGORY_ICONS: Record<PostCategory, IconType> = {
  general_discussion: DiscussionIcon,
  academic_life: AcademicIcon,
  career_journey: CareerIcon,
  professional_advice: AdviceIcon,
  research_knowledge: ResearchIcon,
  personal_achievement: AchievementIcon,
  questions: QuestionIcon,
};
