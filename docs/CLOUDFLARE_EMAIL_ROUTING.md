# Cloudflare Email Routing (incoming mail)

Routing receives mail for `@medyra.ca` and forwards it to a mailbox you own. It cannot send. Replies from that mailbox come from that mailbox, not from `@medyra.ca`, unless you add "send as" in the mailbox (Resend can serve as that SMTP, not set up here).

## Observed 2026-12-09

MX records and the Cloudflare SPF and DKIM records exist, so routing is **enabled**. The routing **rules** and **destination addresses** are only visible in the Cloudflare dashboard, and no token was provided: rule status is UNVERIFIED.

## Rules to create or check (Cloudflare > Email > Email Routing)

1. Destinations tab: add the mailbox that should receive mail and click the verification link sent to it. An unverified destination silently cannot be used.
2. Routing rules > Create address, action **Send to an email**:

| Custom address | Destination |
| --- | --- |
| `contact@medyra.ca` | your verified mailbox |
| `support@medyra.ca` | your verified mailbox (this is the Reply-To) |
| `privacy@medyra.ca` | your verified mailbox (Law 25 contact; also set `PRIVACY_CONTACT_EMAIL`) |

3. Catch-all: **Drop** unless you want everything (it attracts spam).
4. Do not edit the MX, `_spf.mx.cloudflare.net` or `cf2024-1._domainkey` records Cloudflare created.

## Test

Send from a different mailbox to each address; it should arrive within a minute. A bounce means the rule or destination is missing. Until `support@` works, replies to Medyra mail go nowhere: leave `EMAIL_REPLY_TO` unset until it does.
