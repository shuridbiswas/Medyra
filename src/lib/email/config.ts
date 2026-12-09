import { z } from "zod";

/**
 * Who an email comes from. One place, so changing an address never means editing a template.
 *
 *   EMAIL_FROM                 Medyra <no-reply@medyra.ca>. Sign-in codes, security notices, welcome.
 *   EMAIL_FROM_NOTIFICATIONS   Medyra Notifications <notifications@medyra.ca>. Verification updates and
 *                              activity. Falls back to EMAIL_FROM when not set.
 *   EMAIL_REPLY_TO             support@medyra.ca. Where a reply goes (Cloudflare forwards it to a person).
 *
 * All three are plain addresses, not secrets. The sending domain must be verified in Resend.
 */

/** "security" and "transactional" use the account sender, the others the notifications sender. */
export type EmailCategory = "transactional" | "security" | "verification" | "activity";

type Env = Record<string, string | undefined>;

const NOTIFICATION_CATEGORIES: ReadonlySet<EmailCategory> = new Set(["verification", "activity"]);

/** Only optional activity email can be turned off; security and service messages always send. */
export const respectsPreference = (category: EmailCategory) => category === "activity";

const clean = (value: string | undefined) => value?.trim() || undefined;

export function fromAddress(category: EmailCategory, env: Env = process.env): string | undefined {
  const account = clean(env.EMAIL_FROM);
  if (!NOTIFICATION_CATEGORIES.has(category)) return account;
  return clean(env.EMAIL_FROM_NOTIFICATIONS) ?? account;
}

/** The reply-to address, only if it is a valid plain address. */
export function replyToAddress(env: Env = process.env): string | undefined {
  const value = clean(env.EMAIL_REPLY_TO);
  return value && z.email().safeParse(value).success ? value : undefined;
}

/**
 * Resend error names that are worth one more try: the service was busy or unavailable, nothing was
 * accepted. Everything else (validation, unverified domain, quota, key problems) needs a person.
 */
const TRANSIENT_ERRORS: ReadonlySet<string> = new Set([
  "rate_limit_exceeded",
  "application_error",
  "service_unavailable",
  "dns_lookup_failed",
  "resource_locked",
  "concurrent_idempotent_requests",
]);

export const isTransientError = (name: string | undefined) => Boolean(name && TRANSIENT_ERRORS.has(name));
