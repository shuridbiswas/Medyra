import "server-only";
import { Resend } from "resend";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";
import type { EmailMessage } from "@/lib/email/templates";
import {
  fromAddress,
  isTransientError,
  replyToAddress,
  respectsPreference,
  type EmailCategory,
} from "@/lib/email/config";

/**
 * Server-side email service (Resend). Rules:
 *  - The API key lives only in RESEND_API_KEY on the server; nothing here is importable by the
 *    browser (server-only).
 *  - Authorization: the public entry point, `sendToMember`, only ever emails the address of the
 *    VERIFIED signed-in member passed in. No caller can choose an arbitrary recipient, so server
 *    actions cannot be abused to send mail to other people.
 *  - Categories: "transactional", "security" and "verification" always send. "activity" (comments,
 *    connections) respects notification_preferences. Senders and reply-to live in config.ts.
 *  - "sent" means Resend accepted the message, not that it was delivered. Delivery, bounces and
 *    suppression are visible in the Resend dashboard (EMAIL_ARCHITECTURE.md).
 *  - One retry, only when Resend says it was busy, or for any failure when the caller gave an
 *    idempotency key (so a retry can never send twice). Never retries more than once.
 *  - Never throws. A failed or unconfigured email must not break sign-up, onboarding or a post.
 *  - Authentication emails (confirm, recover) are sent by Supabase Auth, not by this service.
 */

export type { EmailCategory };

export type SendOptions = {
  /**
   * Makes a repeat of the same request (a retry, or a double submit within 24 hours) a no-op at
   * Resend. Use it only for a message that must go out once, such as a welcome email.
   */
  idempotencyKey?: string;
};

export type SendResult =
  | { status: "sent"; id: string | null }
  | { status: "skipped"; reason: "not_configured" | "preference_off" | "rate_limited" | "no_email" }
  | { status: "failed"; retryable: boolean };

const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 400;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const recipientSchema = z.email().max(254);
const messageSchema = z.object({
  subject: z.string().min(1).max(200),
  html: z.string().min(1).max(100_000),
  text: z.string().min(1).max(50_000),
});

let client: Resend | null | undefined;
function getResend(): Resend | null {
  if (client !== undefined) return client;
  const key = process.env.RESEND_API_KEY;
  client = key ? new Resend(key) : null;
  return client;
}

export function resetEmailClientForTests() {
  client = undefined;
}

/** Reads the member's own preference row (row level security makes it owner-only). Default: on. */
async function activityEmailsEnabled(userId: string): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("notification_preferences")
      .select("notify_activity")
      .eq("user_id", userId)
      .maybeSingle();
    return data?.notify_activity ?? true;
  } catch (error) {
    reportError("notification_preferences.read", error);
    return true;
  }
}

export async function sendToMember(
  member: Pick<User, "id" | "email">,
  message: EmailMessage,
  category: EmailCategory,
  options: SendOptions = {},
): Promise<SendResult> {
  if (respectsPreference(category) && !(await activityEmailsEnabled(member.id)))
    return { status: "skipped", reason: "preference_off" };
  return sendToAddress(member.email, message, member.id, category, options);
}

/**
 * Lower-level send used by sendToMember and by student verification only. The caller must have
 * obtained `address` from a trusted place: the signed-in member's own session, a school domain the
 * database confirmed for the institution, or the database function that returns a request owner's
 * address to an administrator. Never pass an address that arrived unchecked from a form. Rate
 * limited per `rateKey` (a member id).
 */
export async function sendToAddress(
  address: string | null | undefined,
  message: EmailMessage,
  rateKey: string,
  category: EmailCategory,
  options: SendOptions = {},
): Promise<SendResult> {
  const resend = getResend();
  const from = fromAddress(category);
  if (!resend || !from) return { status: "skipped", reason: "not_configured" };

  const to = recipientSchema.safeParse(address);
  if (!to.success) return { status: "skipped", reason: "no_email" };
  const body = messageSchema.safeParse(message);
  if (!body.success) {
    reportError("email.invalid-message", new Error("Invalid email payload"));
    return { status: "failed", retryable: false };
  }

  const limited = await checkRateLimit("email", rateKey);
  if (!limited.ok) return { status: "skipped", reason: "rate_limited" };

  const replyTo = replyToAddress();
  const payload = {
    from,
    to: [to.data],
    subject: body.data.subject,
    html: body.data.html,
    text: body.data.text,
    ...(replyTo ? { replyTo } : {}),
  };
  const key = options.idempotencyKey;

  let lastError: unknown = null;
  let retryable = false;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { data, error } = key
        ? await resend.emails.send(payload, { idempotencyKey: key })
        : await resend.emails.send(payload);
      if (!error) return { status: "sent", id: data?.id ?? null };
      lastError = error;
      retryable = isTransientError(error.name);
    } catch (error) {
      // A network failure may or may not have reached Resend, so repeating is safe only with a key.
      lastError = error;
      retryable = Boolean(key);
    }
    if (!retryable || attempt === MAX_ATTEMPTS) break;
    await wait(RETRY_DELAY_MS);
  }
  const name = (lastError as { name?: unknown } | null)?.name;
  reportError("email.send", lastError, { category, ...(typeof name === "string" ? { code: name } : {}) });
  return { status: "failed", retryable };
}
