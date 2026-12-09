# Supabase Auth email through Resend

Supabase sends sign-up confirmation and password-reset mail. The app does not. Supabase's built-in mailer is limited to 2 messages an hour (per its docs), so custom SMTP is required for real members. No Supabase token was provided, so none of this has been applied.

## 1. Custom SMTP (Authentication > Notifications > Email > SMTP Settings, per Resend's Supabase guide)

| Field | Value |
| --- | --- |
| Sender email | `no-reply@medyra.ca` |
| Sender name | `Medyra` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | a Resend API key (the second, separate key) |

Do it in the **production** project for production and in `medyra-dev` only if you want real mail there. Per Supabase's docs, enabling custom SMTP in the dashboard raises the email limit to 30 an hour; raise it further under Authentication > Rate Limits.

## 2. Templates (Authentication > Email Templates)

Paste the file as the body and use the subject in the table. They are bilingual (English, then French) and use `{{ .SiteURL }}` and `{{ .TokenHash }}` with `token_hash` and `type`, the pattern `/auth/callback` already verifies.

| Supabase template | File | Subject |
| --- | --- | --- |
| Confirm sign up | `supabase/templates/confirmation.html` | `Confirm your Medyra email / Confirmez votre courriel Medyra` |
| Reset password | `supabase/templates/recovery.html` | `Reset your Medyra password / Réinitialisez votre mot de passe Medyra` |

Not used by the app, so not rewritten: Invite user, Magic link, Change email address (the app never changes an email address; if added, `ALLOWED_TYPES` in `src/app/auth/callback/route.ts` must gain `email_change` and a safe destination), Reauthentication (the app uses its own emailed code).

## 3. URL Configuration

| Setting | Production project | Dev project |
| --- | --- | --- |
| Site URL | `https://medyra.ca` | keep `http://localhost:3000` (do not point dev at production) |
| Redirect URLs | `https://medyra.ca/auth/callback` (exact path, no wildcard) | `http://localhost:3000/**` and, only if previews use dev, `https://**--<netlify-team>.netlify.app/**` |

`{{ .SiteURL }}` in the templates is the Site URL, so a production email can never contain `localhost`, provided the production Site URL is set. Check by requesting a reset on production and reading the link host.

## 4. Known risk: link scanners

Some school and hospital mail systems open links to scan them. `/auth/callback` verifies a token on GET, so a scanner can use up a link before the member clicks (Supabase documents this). If members at institutions report "link invalid", change the confirmation link to open a page that asks for one click before calling `verifyOtp`. Not built; it needs a decision.

## Status

AWAITING_CONFIGURATION (owner, dashboard). Templates and callback route are IMPLEMENTED and unit tested; delivery is not tested live.
