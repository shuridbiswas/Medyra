import { emailHost } from "@/features/registry/hostname";

/**
 * Which addresses can never be a work address. This mirrors `private.work_email_problem` in migration
 * 20261130000001 so a member gets a clear answer before a code is requested; the database applies the same
 * rules again, and `supabase/tests/work-email.test.ts` runs one table of cases through both so they cannot
 * drift apart. These checks are a courtesy. What actually lets an address through is the registry: the host
 * must be confirmed for this exact organization.
 */
export type WorkEmailProblem = "malformed" | "consumer" | "plus" | "role";

/** Personal and consumer mail providers. A work address is never one of these. */
export const CONSUMER_MAIL_HOSTS: readonly string[] = [
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.ca", "yahoo.fr", "yahoo.co.uk", "ymail.com", "rocketmail.com",
  "outlook.com", "outlook.fr", "hotmail.com", "hotmail.ca", "hotmail.fr", "live.com", "live.ca", "live.fr", "msn.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "gmx.com", "gmx.net",
  "zoho.com", "mail.com", "yandex.com", "qq.com", "163.com", "126.com", "fastmail.com", "tutanota.com", "tuta.com",
  "hushmail.com", "sympatico.ca", "videotron.ca", "bell.net", "rogers.com", "telus.net", "cogeco.ca", "shaw.ca",
];

/** Mailboxes that belong to a function, not a person. */
export const ROLE_MAILBOXES: readonly string[] = [
  "hr", "rh", "info", "admin", "administrator", "support", "help", "contact", "careers", "career", "jobs", "recruiting",
  "recruitment", "recrutement", "payroll", "paie", "sales", "office", "reception", "accounts", "accounting", "billing",
  "team", "hello", "bonjour", "webmaster", "postmaster", "abuse", "security", "mail", "mailer-daemon", "press",
  "media", "legal", "privacy", "compliance", "staff", "employees", "all", "everyone", "general", "service", "services",
];
const NO_REPLY = /^(no-?reply|do-?not-?reply|donotreply)/;

/** The one spelling the app and the database both use: trimmed and lower-case. */
export const normalizeWorkAddress = (input: string) => input.trim().toLowerCase();

/** Why this address cannot be a work address, or null when nothing rules it out. */
export function workEmailProblem(address: string): WorkEmailProblem | null {
  const host = emailHost(address);
  if (!host) return "malformed";
  const local = address.split("@")[0];
  if (CONSUMER_MAIL_HOSTS.includes(host)) return "consumer";
  if (local.includes("+")) return "plus";
  const lower = local.toLowerCase();
  if (ROLE_MAILBOXES.includes(lower) || NO_REPLY.test(lower)) return "role";
  return null;
}
