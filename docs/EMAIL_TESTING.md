# Email testing

Only use inboxes you own. Do not use real members' addresses.

| Test | How | Status |
| --- | --- | --- |
| Unit and integration (no network) | `npm test -- src/lib/email src/features/security src/features/student-verification src/app/auth` | PASSING |
| Resend accepts the verified domain | `npm run email:test -- you@example.com` | BLOCKED until the owner runs it (needs the key in `.env.local`, which was set; no real message was sent by the assistant) |
| Notifications sender | `npm run email:test -- you@example.com --notify` | same |
| Inbound `support@` etc. | docs/CLOUDFLARE_EMAIL_ROUTING.md test | BLOCKED (dashboard) |
| Supabase sign-up / reset mail | after SMTP is set: sign up a test account on dev, read the link host | BLOCKED (dashboard) |
| Emailed sign-in code to another address | sign in with a second test account | BLOCKED until the above works |
| Authentication results | open the message > Show original: expect SPF pass, DKIM pass, DMARC pass for `medyra.ca` | after first send |

Failure drill: set `EMAIL_FROM` to an unverified domain, sign in. Expected: the code page says the email could not be sent, nothing crashes, Sentry shows `email.send` with `validation_error`.
