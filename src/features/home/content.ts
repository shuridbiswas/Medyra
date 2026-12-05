import type { PostCategory } from "@/features/feed/options";

/** Informational pages for modules that are not built. */
export const FUTURE_MODULES = {
  careers: {
    title: "Careers",
    summary:
      "Jobs, internships and employer profiles are planned for a later release.",
    bullets: [
      "Roles and placements from employers and organizations.",
      "Employer verification before listings go live.",
      "Nothing is listed yet.",
    ],
  },
} as const;

export type FutureModuleKey = keyof typeof FUTURE_MODULES;

/**
 * Modules that genuinely are not built, listed in the right rail under "Planned. Not available
 * yet." Each entry names the placeholder route it belongs to, so `upcoming-features.test.ts` can
 * fail the moment one of those routes stops being a placeholder — that is, once the module ships.
 * Never list a built module here, and never leave a built module's copy in `FUTURE_MODULES`.
 */
export const UPCOMING_FEATURES = [
  {
    module: "careers",
    title: "Careers and internships",
    detail: "Roles from verified employers.",
  },
] as const satisfies readonly {
  module: FutureModuleKey;
  title: string;
  detail: string;
}[];

/** Short helper copy for the categories shown on the home page. */
export const CATEGORY_NOTE: Partial<Record<PostCategory, string>> = {
  professional_advice:
    "Peer perspectives only. Not a substitute for clinical or legal advice.",
  questions: "Never include details that could identify a patient or client.",
};
