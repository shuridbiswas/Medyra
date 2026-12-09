# Email templates

All templates are bilingual: English first, French in a `lang="fr"` block, both subjects joined with ` / `, plain-text alternative with a `---` divider. Layout, colours and footer are shared (`src/lib/email/templates.ts`), so wording changes in one place. Every dynamic value is HTML-escaped; none contains verification evidence, reviewer notes or a password.

| Template | Function | Category | Sent now |
| --- | --- | --- | --- |
| Welcome | `welcomeEmail` | transactional | yes (onboarding done) |
| Password changed | `securityNotificationEmail` | security | yes |
| Sign-in code | `twoFactorCodeEmail` | security | yes |
| School address code | `institutionalCodeEmail` | security | yes |
| Verification update (received, confirmed, more info, approved, rejected, revoked) | `verificationNoticeEmail` | verification | yes; it only points to `/verification/student/status` |
| Comment / connection | `commentNotificationEmail`, `connectionNotificationEmail` | activity | no caller yet |
| Confirm sign up, reset password | `supabase/templates/*.html` | Supabase | via Supabase SMTP |

Rules: a code is never in a link; email never says someone is verified or trustworthy; mailbox ownership never grants a badge (a school-address code confirms the address only, and the email says so); every email says Medyra is not a substitute for professional care.
