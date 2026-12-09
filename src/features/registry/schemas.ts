import { z } from "zod";
import { DECLINE_REASONS, ORGANIZATION_KINDS } from "@/features/registry/content";

/**
 * Input checks for the registry actions. They give a clear message early. The database repeats the rules that
 * protect the registry (name length and characters, https addresses, kinds, statuses, invisible characters) in its
 * constraints and is the authority; form handling such as trimming is not repeated there.
 */
/** Zero-width, direction-changing and similar invisible characters: a reviewer reads names, so none may hide in them. */
const INVISIBLE = /[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/;
export const hasInvisible = (v: string) => INVISIBLE.test(v);
const text = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((v) => !hasInvisible(v), "Leave out invisible or direction-changing characters.");
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).refine((v) => !hasInvisible(v), "Leave out invisible or direction-changing characters.").optional());

/** A public https address, no credentials, no fragment, no token-looking query. */
export const publicUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => /^https:\/\/[^\s\u0000-\u001f\u007f#@]+$/.test(v) && !/(token|secret|signature|password|passwd|apikey|api_key|access_key|sig)=/i.test(v), "Use a public https address.");
const optionalUrl = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), publicUrl.optional());

export const uuid = z.string().uuid();

/** A member's suggestion: a name, a kind and an optional public website. Nothing else is accepted. */
export const organizationRequestSchema = z.object({
  name: text(3, 200).refine((v) => !/[@<>]/.test(v) && !/https?:\/\//i.test(v), "Leave out addresses and links."),
  kind: z.enum(ORGANIZATION_KINDS),
  website: optionalUrl,
});

export const resolveRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), requestId: uuid, applyToSameName: z.boolean() }),
  z.object({ action: z.literal("merge"), requestId: uuid, organizationId: uuid, applyToSameName: z.boolean() }),
  z.object({ action: z.literal("decline"), requestId: uuid, reason: z.enum(DECLINE_REASONS), applyToSameName: z.boolean() }),
]);

export const addSourceSchema = z.object({
  publisher: text(2, 200),
  url: publicUrl,
  fact: text(5, 300),
  readiness: z.enum([
    "DISCOVERED", "SOURCE_REVIEWED", "CONFIGURED", "CONTRACT_TESTED", "LIVE_VALIDATED",
    "MANUAL_ONLY", "PERMISSION_REQUIRED", "UNAVAILABLE", "RETIRED",
  ]),
  retrievedOn: z.preprocess((v) => (typeof v === "string" && v === "" ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
});

export const addOrganizationSchema = z.object({
  kind: z.enum(ORGANIZATION_KINDS),
  name: text(2, 200),
  nameEn: optionalText(200),
  nameFr: optionalText(200),
  aliases: z.array(text(1, 200)).max(20),
  parentId: z.preprocess((v) => (v === "" ? undefined : v), uuid.optional()),
  municipality: optionalText(100),
  officialUrl: optionalUrl,
  note: optionalText(1000),
});

export const addDomainSchema = z.object({
  organizationId: uuid,
  hostname: text(3, 253),
  purpose: z.enum(["school_email", "work_email"]),
  populations: z
    .array(z.enum(["student", "faculty", "staff", "employee", "trainee", "researcher", "alumni", "affiliate", "contractor", "volunteer"]))
    .max(10),
  note: optionalText(500),
});

export const reviewSchema = z.object({
  entity: z.enum(["source", "organization", "site", "domain"]),
  id: uuid,
  outcome: z.enum(["confirm", "renew", "deactivate"]),
  sourceId: z.preprocess((v) => (v === "" ? undefined : v), uuid.optional()),
  days: z.coerce.number().int().min(30).max(365),
});
