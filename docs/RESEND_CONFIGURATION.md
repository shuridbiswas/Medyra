# Resend and Netlify configuration

Nothing here contains a secret. Never paste the API key into chat, a commit or a doc.

## Resend (dashboard)

1. Domains > `medyra.ca` must show **Verified** (DKIM, SPF/return path). Region as chosen at creation.
2. API Keys: create one key, permission **Sending access**, domain `medyra.ca`. Use a second key for Supabase SMTP so either can be revoked alone.
3. Plan limits (checked 2026-12-06): free plan 100 emails a day and 3,000 a month; Pro $20 a month for 50,000 with no daily limit. Each recipient counts. Sign-in codes are the biggest consumer, which is why 30-day trusted devices and authenticator apps exist.
4. Turn **link and open tracking off** for this domain (Domains > Configuration). Tracking rewrites links, which breaks sign-in and reset links.

## Netlify (Site configuration > Environment variables)

Set for **Production**; for Deploy previews use the same names, and keep previews on the dev Supabase project.

| Variable | Value | Secret |
| --- | --- | --- |
| `RESEND_API_KEY` | the sending key | yes, server only |
| `EMAIL_FROM` | `Medyra <no-reply@medyra.ca>` | no |
| `EMAIL_FROM_NOTIFICATIONS` | `Medyra Notifications <notifications@medyra.ca>` | no |
| `EMAIL_REPLY_TO` | `support@medyra.ca` | no |
| `TWO_FACTOR_SECRET` | 32+ random characters | yes |
| `NEXT_PUBLIC_SITE_URL` | `https://medyra.ca` | no |

Then redeploy. `GET /api/health` should show `resend: true` and `twoFactorEmail: true` (booleans only).

## Local (`.env.local`, git-ignored)

`EMAIL_FROM`, `EMAIL_FROM_NOTIFICATIONS` and `EMAIL_REPLY_TO` were set to the values above on 2026-12-09. `RESEND_API_KEY` was already present (not read or printed). Prove it with one message to an inbox you own:

```powershell
npm run email:test -- you@example.com
npm run email:test -- you@example.com --notify
```

## Status

| Item | Status |
| --- | --- |
| App sender, Reply-To, retry, idempotency, bilingual templates | IMPLEMENTED_NOT_TESTED live (unit tests pass; no real send was made) |
| Resend domain verified | AWAITING_CONFIGURATION check: DNS records are present, the dashboard status was not visible to me |
| Netlify variables | AWAITING_CONFIGURATION (owner) |
| Local `.env.local` sender | DONE |
