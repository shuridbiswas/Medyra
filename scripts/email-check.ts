/**
 * Sends ONE test email through Resend with the same sender settings the app uses, to an address
 * you type on the command line. It is how you prove the verified domain works (docs/EMAIL_TESTING.md).
 *
 *   npm run email:test -- you@example.com             account sender (EMAIL_FROM)
 *   npm run email:test -- you@example.com --notify    notifications sender
 *
 * Use only an inbox you own. It prints the Resend message id or the error name, never a key.
 * Accepted by Resend is not the same as delivered: check the message in the Resend dashboard.
 */
import { existsSync } from "node:fs";
import { Resend } from "resend";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const to = process.argv[2];
const notify = process.argv.includes("--notify");
if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
  console.error("Usage: npm run email:test -- you@example.com [--notify]");
  process.exit(2);
}

const key = process.env.RESEND_API_KEY?.trim();
const from = (notify ? process.env.EMAIL_FROM_NOTIFICATIONS?.trim() : undefined) || process.env.EMAIL_FROM?.trim();
if (!key || !from) {
  console.error("RESEND_API_KEY and EMAIL_FROM must be set in .env.local.");
  process.exit(2);
}
const replyTo = process.env.EMAIL_REPLY_TO?.trim() || undefined;

console.log(`Sending from: ${from}${replyTo ? `  (reply-to: ${replyTo})` : ""}`);
const resend = new Resend(key);
const { data, error } = await resend.emails.send({
  from,
  to: [to],
  ...(replyTo ? { replyTo } : {}),
  subject: "Medyra email test / Test de courriel Medyra",
  text: "This is a test message from Medyra. If you can read it, sending from this address works.\n\nCeci est un message de test de Medyra. Si vous pouvez le lire, l'envoi depuis cette adresse fonctionne.",
});
if (error) {
  console.error(`FAILED: ${error.name}: ${error.message}`);
  process.exit(1);
}
console.log(`Accepted by Resend (id ${data?.id}). Now check the inbox and the Resend dashboard for Delivered.`);
