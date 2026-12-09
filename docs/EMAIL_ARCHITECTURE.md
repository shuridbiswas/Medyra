# Email architecture

Audit date: 2026-12-09. Everything marked "observed" was read from public DNS or the repository. Nothing was read from Resend, Cloudflare, Supabase or Netlify dashboards, because no tokens for them were provided.

## Who sends what

| Mail | Sent by | Through | From | Code |
| --- | --- | --- | --- | --- |
| Sign-up confirmation, password reset | Supabase Auth | custom SMTP to Resend | the SMTP sender set in the Supabase dashboard | `supabase/templates/*.html` (docs/SUPABASE_SMTP_SETUP.md) |
| Emailed sign-in code, password-changed notice, welcome | Medyra server | Resend API | `EMAIL_FROM` (`Medyra <no-reply@medyra.ca>`) | `src/lib/email/send.ts`, `templates.ts` |
| Student verification updates, school-address code | Medyra server | Resend API | `EMAIL_FROM_NOTIFICATIONS` (falls back to `EMAIL_FROM`) | same |
| Comment / connection emails | not sent yet | | | templates exist, no caller |
| Messages to `contact@`, `support@`, `privacy@medyra.ca` | Cloudflare Email Routing | forwards to a mailbox | | docs/CLOUDFLARE_EMAIL_ROUTING.md |

Cloudflare Email Routing only **receives and forwards**. It does not send. Outgoing mail is Resend only.

## Sender rules (`src/lib/email/config.ts`)

| Category | Sender | Respects the member's email preference |
| --- | --- | --- |
| `security` (sign-in codes, security notices) | `EMAIL_FROM` | no, always sent |
| `transactional` (welcome) | `EMAIL_FROM` | no |
| `verification` (student verification updates) | `EMAIL_FROM_NOTIFICATIONS`, else `EMAIL_FROM` | no, it is part of a request the member made |
| `activity` (comments, connections) | `EMAIL_FROM_NOTIFICATIONS`, else `EMAIL_FROM` | yes (`notification_preferences.notify_activity`) |

`EMAIL_REPLY_TO` (`support@medyra.ca`) is added to every message when it is a valid address.

## Reliability

- `sendToMember` / `sendToAddress` never throw and never block sign-up, onboarding or sign-in. The caller gets `sent`, `skipped` or `failed`.
- **`sent` means Resend accepted the message, not that it was delivered.** Delivered, bounced and suppressed are visible in the Resend dashboard (Emails). The app does not claim delivery anywhere.
- One retry, after 400 ms, only when Resend answered `rate_limit_exceeded`, `application_error`, `service_unavailable`, `dns_lookup_failed`, `resource_locked` or `concurrent_idempotent_requests`. A network error with no answer is retried only when the caller gave an idempotency key, so a retry can never send twice.
- Permanent errors (`validation_error`, unverified domain, quota, key problems) are not retried. They go to Sentry as operation `email.send` with the category and Resend's error name, never the message.
- The welcome email passes `idempotencyKey: welcome-<member id>` (Resend keeps keys 24 hours), so a double submit cannot send two.
- Per-member rate limit (5 per hour through Upstash) and database limits on code requests are unchanged.
- **Resend webhooks (bounces, complaints) are not built.** They need a table and a signed route, and nothing reads the data yet. Recommended later: `email.bounced`, `email.complained`, `email.failed`, `email.suppressed`, verified with `resend.webhooks.verify` and the raw body, deduplicated on the `svix-id` header.

## Live DNS, observed 2026-12-09 (public resolver)

| Name | Type | Observed | Verdict |
| --- | --- | --- | --- |
| `medyra.ca` | MX | `route1/2/3.mx.cloudflare.net` (priorities 16, 2, 7) | Cloudflare Email Routing is on. Keep. |
| `medyra.ca` | TXT | one SPF: `v=spf1 include:_spf.mx.cloudflare.net ~all` | One SPF record, correct. **Do not add a second one.** Resend sends from `send.`/`rsend.` return-path subdomains with their own SPF, so the apex SPF does not need Resend. |
| `cf2024-1._domainkey` | TXT | Cloudflare DKIM key | Cloudflare Email Routing. Keep. |
| `resend._domainkey` | TXT | `p=MIGf...` public key present | Resend DKIM present. Keep. |
| `send.medyra.ca` | CNAME | `send.forge.rmta.net` (resolves to MX `feedback.forge.rmta.net`, an SPF TXT) | Present. I could not confirm which Resend domain entry owns it: the dashboard is the authority. Keep. |
| `rsend.medyra.ca` | CNAME | `rsend.forge.rmta.net` (resolves to MX `feedback-smtp.us-east-1.amazonses.com`, SPF `include:amazonses.com`) | Present. Keep. |
| `_dmarc.medyra.ca` | TXT | `v=DMARC1; p=none;` | Exists, so nothing was added. It has no `rua`, so no reports arrive. Optional later: `v=DMARC1; p=none; rua=mailto:<a mailbox you read>`. Tighten only after reports show SPF and DKIM passing. |
| `www.medyra.ca` | CNAME | `medyraapp.netlify.app` | Netlify. Keep. |
| `medyra.ca` | A/CNAME (Netlify) | not queried | The apex-to-Netlify record was not checked. |

I changed no DNS. Two sending subdomains (`send` and `rsend`) is unusual: confirm in Resend > Domains that `medyra.ca` shows Verified, and that both records belong to it.

## Why email "was not working"

`.env.local` had `EMAIL_FROM` on the shared `resend.dev` sender. Resend delivers that sender only to the account owner's own address, so every other recipient (for example a school address) failed with a "could not send" message. `EMAIL_FROM` now points at the verified domain in `.env.local`. **Netlify and the Supabase dashboard still need the same change by the account owner** (see the status table in `docs/RESEND_CONFIGURATION.md`).
