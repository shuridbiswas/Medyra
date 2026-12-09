# Authenticator app

Any member can set up a code from a phone app (TOTP, handled by Supabase Auth) at **Settings, Account security,
Authenticator app** (`/settings/authenticator`). Medyra shows a reminder at the top of every page and a highlighted menu
entry until it is done. It does two things:

1. **Sign-in:** once the app is linked, sign-in asks for its code instead of the emailed code.
2. **Student verification (administrators only):** optionally, the database itself requires the app for reviews.

Administrators have the same screen plus the review requirement at **Admin, Sign-in security** (`/admin/security`).

**For members, know this before relying on it:** once an app exists, Supabase refuses a password change or reset,
adding another app and removing an app unless the sign-in has passed the app. A member who loses every phone can still
sign in with an emailed code, but is stuck until the project owner removes the lost factor (the same
`delete from auth.mfa_factors` as under *Lost phone*). The screen tells members to add a spare app.

## At sign-in

An app is linked when its code is entered in a sign-in that already passed the second step: finishing setup,
entering a code under **Admin, Sign-in security**, or the **Use the app when you sign in** box there. An app that
was set up before this existed has to be linked that way once.

- **Email me a code instead** stays on the sign-in screen, so a missing phone does not lock you out of sign-in.
  It also means someone with your password and your email can still get past sign-in, as before.
- An app added straight through Supabase (not this screen) is not linked: whoever knows only the password cannot
  add an app and use it to skip the emailed code. The link is signed with `TWO_FACTOR_SECRET`; if that secret
  changes, link the app again.
- Wrong app codes share the emailed codes' limit: 5 in 15 minutes.

## Skipping the code for 30 days

Both code screens have an unticked box, **Don't ask again on this device for 30 days**, for members (never
administrators). It saves a signed cookie on that browser; the password is still needed at every sign-in. It ends when:
30 days pass; the member changes their password; or the member signs out other devices or everywhere (a new row in
`trusted_device_resets`, which a member can add but never change). Signing out normally keeps it. It needs migration
`20261115000001`; before that the box is not shown. This is what keeps the number of emails down.

**Status:** setting up an app and entering its code worked on the development project (2026-12-08). Asking for the
app at sign-in is covered by tests and has not been tried there yet. Turning the
requirement on failed there until `20261114000003`, and has not been confirmed since. The lost phone steps are untested.

## What reviews protect once required

The database refuses these unless the sign-in has passed the app (`aal2`) **and** the app's server recorded that this session passed its second step (migration `20261116000001`; the record lasts 12 hours, then sign in again):

- every reviewer action (start review, inspect, validate, approve, reject, ask for more, revoke, expiry, purge, provider results);
- opening or deleting another member's evidence file;
- reading evidence item details, the review checklist and document analysis results;
- changing verification settings (policy, institutions, methods, programs, provider and sign-in connections).

## What it does not protect

- Reports, member suspension, account deletion and other administrator work.
- An administrator can still read request, credential, event, attempt and audit rows without the app.
- An administrator account with no app yet: whoever knows its password could add their own app and reach `aal2`, but now the database also needs the server's record of the emailed or app code, which a password holder cannot create (it needs the server-only `VERIFICATION_WRITER_KEY`). Set an app up anyway.
- **Needs `VERIFICATION_WRITER_KEY` on the server.** Without it no record is made, so with the requirement on every reviewer function stays closed, and the requirement cannot be switched on. Recovery is still the SQL line above.
- After applying `20261116000001` while the requirement is already on, reviewers must sign out and in once so a record exists for their session.
- It is asked once per sign-in, not again before each decision. Sign out when you finish.

## Turning it on

1. Apply the database changes (development project):

   ```powershell
   npm run db:migrate
   ```

   Nothing is required after this step.
2. Sign in as the administrator and open **Admin, Sign-in security** (`/admin/security`).
3. Choose **Set up an authenticator app**, scan the square with your phone and enter the code. Supabase signs your other devices out.
4. Recommended: **Add a backup app** on a second device.
5. Check that **Student verification** still works.
6. Tick the box and choose **Require the app for reviews**.

If setup fails at step 3, check that TOTP is enabled under Authentication in the Supabase dashboard (it is on by default).

## Changing your password

Once an app is set up, Supabase refuses a password change or reset until the app is confirmed in that sign-in.
Confirm a code under Admin, Sign-in security, then change the password.

## Lost phone

There are no recovery codes. With a backup app: sign in, enter its code, remove the lost app.

Without one, the owner of the Supabase project runs these in the dashboard's SQL editor. **These two statements have
not been tried against a real project.** Replace the address with the administrator's.

```sql
-- 1. Reviews work again without the app.
update private.reviewer_security set mfa_required = false where id;

-- 2. Remove the lost app so a new one can be set up.
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'admin@example.com');
```

Then set up a new app and turn the requirement back on. Because step 2 reopens setup to anyone with the password,
change the password if the phone may have been stolen.

## Where it lives

| Part | File |
| --- | --- |
| Database check and switch | `supabase/migrations/20261114000002_reviewer_authenticator.sql`, `20261114000003_reviewer_switch_where.sql` |
| Trusted device | `src/lib/auth/trusted-device.ts`, `supabase/migrations/20261115000001_trusted_devices.sql` |
| Reminders and menu | `src/features/setup/` |
| Sign-in step | `src/lib/auth/sign-in-app.ts`, `verifyAppCode` in `src/features/security/actions.ts`, `/mfa/verify` |
| Screens | `src/app/settings/authenticator/page.tsx`, `src/app/admin/security/page.tsx`, `src/features/security/components/authenticator-panel.tsx` |
| Actions | `src/features/security/authenticator-actions.ts` |
| Page gate | `requireReviewer()` in `src/lib/auth/session.ts` |
| Tests | `supabase/tests/reviewer-authenticator.test.ts`, `src/features/security/authenticator-actions.test.ts` |
