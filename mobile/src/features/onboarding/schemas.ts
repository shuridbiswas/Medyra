import { z } from "zod";
import { optionalText as optional, requiredText as required } from "../../lib/validation";
import { CAREER_STAGES, FIELDS, MEMBER_TYPES, PURPOSES, RESERVED_USERNAMES, values } from "./options";

/**
 * The same five steps, the same rules and the same messages as
 * `src/features/onboarding/schemas.ts` on the web. Validating on the device is a convenience, not
 * a control: the database's CHECK constraints and row level security are what actually hold, and
 * every write goes through them.
 */
export const whoSchema = z.object({
  memberType: z.enum(values(MEMBER_TYPES), { error: "Choose the option that fits you best." }),
});

export const fieldSchema = z.object({
  fields: z
    .array(z.enum(values(FIELDS)))
    .min(1, "Choose at least one field.")
    .max(5, "Choose up to 5 fields."),
});

export const educationSchema = z.object({
  institution: required("institution or organization", 120),
  qualification: required("current education or qualification", 120),
  specialty: optional(120),
  careerStage: z.enum(values(CAREER_STAGES), { error: "Choose your career stage." }),
});

export const purposeSchema = z.object({
  purposes: z.array(z.enum(values(PURPOSES))).min(1, "Choose at least one reason.").max(7),
});

export const profileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 characters.")
    .max(30, "Use 30 characters or fewer.")
    .regex(/^[a-z0-9_]+$/, "Use only letters, numbers and underscores.")
    .refine(
      (v) => !(RESERVED_USERNAMES as readonly string[]).includes(v),
      "That username isn't available.",
    ),
  headline: required("headline", 120).pipe(z.string().min(3, "Use at least 3 characters.")),
  bio: optional(1000),
});

export const onboardingSchema = z.object({
  ...whoSchema.shape,
  ...fieldSchema.shape,
  ...educationSchema.shape,
  ...purposeSchema.shape,
  ...profileSchema.shape,
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

/** One schema per wizard step, in the order the steps appear. */
export const STEP_SCHEMAS = [
  whoSchema,
  fieldSchema,
  educationSchema,
  purposeSchema,
  profileSchema,
] as const;

export const STEP_TITLES = [
  "Who are you?",
  "Your field",
  "Where you are",
  "Why you're here",
  "Your profile",
] as const;

/** Enforced by the `avatars` bucket as well (2 MB, three image types). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** What the wizard holds while it is being filled in: every field a string or a list. */
export type OnboardingDraft = {
  memberType: string | null;
  fields: string[];
  institution: string;
  qualification: string;
  specialty: string;
  careerStage: string | null;
  purposes: string[];
  username: string;
  headline: string;
  bio: string;
  /** A local file URI from the image picker, not uploaded until the last step. */
  avatarUri: string | null;
};

export const emptyDraft = (): OnboardingDraft => ({
  memberType: null,
  fields: [],
  institution: "",
  qualification: "",
  specialty: "",
  careerStage: null,
  purposes: [],
  username: "",
  headline: "",
  bio: "",
  avatarUri: null,
});

export type FieldErrors = Record<string, string | undefined>;

/** Validates one step and returns a message per field, in the order zod reported them. */
export function validateStep(step: number, draft: OnboardingDraft): FieldErrors | null {
  const schema = STEP_SCHEMAS[step];
  if (!schema) return null;
  const result = schema.safeParse({
    memberType: draft.memberType ?? "",
    fields: draft.fields,
    institution: draft.institution,
    qualification: draft.qualification,
    specialty: draft.specialty,
    careerStage: draft.careerStage ?? "",
    purposes: draft.purposes,
    username: draft.username,
    headline: draft.headline,
    bio: draft.bio,
  });
  if (result.success) return null;
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return errors;
}
