# Testing Medyra locally (two accounts, real database)

This guide walks through manual testing against the **development** Supabase project (`medyra-dev`). Everything you do writes real rows to that database. Never point this at a production project, and never use real patient information.

## 0. One-time setup

1. `npm install`
2. `.env.local` must contain the development project's values (already created for you on this machine; it is git-ignored):

   ```
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
   ```

   Only the **publishable** key is ever used by the app. Never put the secret or `service_role` key here.

3. **Dashboard settings (Supabase > your dev project > Authentication).** These are the settings the app needs. They are dashboard-only changes:

   | Where | Setting | Value |
   | --- | --- | --- |
   | URL Configuration | Site URL | `http://localhost:3000` |
   | URL Configuration | Redirect URLs | add `http://localhost:3000/**` |
   | Sign In / Providers > Email | Minimum password length | `10` |
   | Sign In / Providers > Email | **Confirm email** | **OFF for development only** (see below) |
   | Email Templates | Confirm sign up / Reset password | paste `supabase/templates/confirmation.html` and `recovery.html` (needed only when confirmation is on). Not available on the free plan with Supabase's default mailer; configure custom SMTP first. |

The URL, redirect, password-length and confirmation settings above are already applied to `medyra-dev`.

   **Why turn "Confirm email" off in development?** Supabase's built-in mailer allows only 2 emails per hour and only sends to your own team's addresses, so creating two test accounts with confirmation on is slow and unreliable. With it off, signing up logs you in immediately and Medyra continues straight to onboarding. **Turn it back ON before real users sign up** (and set up your own SMTP provider).

   With confirmation ON you can still test: sign up, open the email, and click the link (it goes through `/auth/callback`). Use two real inboxes you control (for example `you+a@gmail.com` and `you+b@gmail.com`).

4. Start the app:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000.

Useful URLs: `/signup`, `/login`, `/forgot-password`, `/` (home), `/welcome`, `/onboarding`, `/profile/edit`, `/profile/<username>`, `/settings`, `/search`.

## 0b. Fill the dev project with fictional test data (optional)

Instead of creating accounts by hand, a development-only tool creates 50 fictional Quebec members (French and English) with profiles, images, 250 posts (70 questions), 400 comments, 600 likes, connections and follows. Everything about it (safety rules, commands, what the plan contains) is in [SEEDING.md](SEEDING.md); the personas to log in as are in [TEST_ACCOUNTS.md](TEST_ACCOUNTS.md).

Quick start (needs Node 22.18+, `SEED_ALLOWED_PROJECT_REF` in `.env.local`, email confirmation OFF in the dev project, and a project-scoped `SUPABASE_ACCESS_TOKEN` passed for the command only):

```bash
npm run seed:dev -- --dry-run   # validate and print the plan, writes nothing
npm run seed:dev                # create the data (idempotent)
npm run seed:verify             # counts, permissions, pagination, search
npm run seed:login -- camille_lavoie   # copy a password to the clipboard without printing it
npm run seed:clean              # remove only the seeded accounts and their data
```

## 1. Create Test Account A

1. Go to http://localhost:3000/signup.
2. Use a clearly fictional name (for example "Alex Testa") and an inbox you control, for example `you+a@gmail.com`, with a password of 10+ characters including a letter and a number.
3. Accept the terms and submit.
   - Confirmation OFF: you land on `/onboarding`.
   - Confirmation ON: open the email and click the link, then you land on `/onboarding`.

## 2. Complete onboarding (Account A)

Walk through the five steps (who you are, your field, your stage, why you are here, your photo and username). Pick a username such as `alex_testa`. Finish. You should arrive at `/home`.

Check: reloading `/` keeps you signed in; visiting `/onboarding` again sends you back to `/`.

## 3. Edit Account A's profile

1. Open http://localhost:3000/profile/edit.
2. Upload a profile photo (JPEG, PNG or WebP, up to 2 MB) and a cover image (up to 5 MB). A file renamed to `.jpg` that is not really an image is rejected.
3. Set a headline, a general location ("Montreal, QC"), About text, and mentorship preferences.
4. Add one education entry and one experience entry, and a few skills.
5. Save each card. You should see a success message each time.
6. Open `/profile/<username>`: everything you saved appears, and nothing shows a verification badge.

## 4. Publish a post (Account A)

1. On `/` (home), write a post, choose a category, and click **Post**. It appears at the top immediately.
2. Reload the page: it is still there (it is stored in PostgreSQL).
3. Edit the post (shows "Edited"), then publish a second one.
4. Open your profile and the **Activity** tab: both posts are listed.

## 5. Create Test Account B

1. Open a **private/incognito window** (or another browser) so Account A stays signed in.
2. Sign up as `you+b@gmail.com` (for example "Blake Testb"), complete onboarding with username `blake_testb`.

## 6. Account B views Account A

1. On `/` (home), Account A's posts appear in the feed with A's name, headline and photo.
2. Click A's name. You land on `/profile/alex_testa` with A's real profile, and A's posts under **Activity**.
3. You can also find A through the header search (`/search?q=alex`).

## 7. Like and comment as Account B

1. Like one of A's posts. The count goes to 1; the heart is filled. Unlike it: back to 0. Like it again.
2. Open the comments, write a comment, and submit. The count updates to 1.
3. Write a second comment and delete it. Only your own comments show a Delete button.

## 8. Switch back to Account A

1. In A's window, reload `/`.
2. A's post shows 1 like and 1 comment. Open the comments and read B's comment. A has no Delete button on B's comment.

## 9. Confirm everything persists

- Reload both windows: likes, comments and posts are unchanged.
- Sign out of both and sign in again: same data.
- Restart `npm run dev`: same data (it is in the database, not in memory).

## 10. Inspect the records in Supabase Studio

Dashboard > your dev project > **Table Editor** (or **SQL Editor**):

```sql
select id, username, first_name, onboarding_completed from public.profiles;
select id, author_id, category, left(body, 40) as body, edited_at from public.posts order by created_at desc;
select * from public.post_likes;
select id, post_id, author_id, left(body, 40) from public.post_comments;
```

Authentication > **Users** lists the two accounts. Storage > `avatars` / `covers` hold the images under a folder named with each user's id. Email addresses appear only in Authentication > Users, never in `public.profiles`.

## 11. Confirm Account B cannot change Account A's content

**In the app:** on A's posts, B sees no Edit or Delete controls.

**At the database level** (this is the real protection). In the SQL Editor, replace the ids with real ones from step 10. Everything runs inside a transaction that is rolled back, so nothing changes:

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '<ACCOUNT B USER ID>', true);

-- Try to edit and delete A's post as B: expect 0 rows each.
update public.posts set body = 'hijacked' where id = '<A POST ID>' returning id;
delete from public.posts where id = '<A POST ID>' returning id;

-- Try to publish a post in A's name: expect "violates row-level security policy".
insert into public.posts (author_id, category, body)
values ('<ACCOUNT A USER ID>', 'questions', 'spoofed');

-- Try to delete A's comment or like: expect 0 rows.
delete from public.post_likes where user_id = '<ACCOUNT A USER ID>' returning post_id;
rollback;
```

## 11b. Network, saved posts and notifications (two accounts)

With Account A and Account B (private windows) signed in:

1. As A, open `/network`, find B (try the filters) and press **Connect**. The card shows "Request sent". Nothing else changes for B except a bell badge.
2. As B: the bell shows 1 and **Network** shows a badge. Open `/notifications` ("A sent you a connection request"; no post text anywhere) and `/network/requests`, then **Accept**. A's bell now shows "B accepted your connection request".
3. Both profiles show 1 connection. Try **Follow** from A: a follow is separate from the connection and appears in the Following count. B's home page "Following" tab shows nothing until B follows someone.
4. Have B comment on A's post: A gets "B commented on your post" and clicking it opens `/post/<id>`. Have A comment later on a post B commented on: B gets "also commented on a post you commented on".
5. Bookmark a post (the ribbon icon). It appears in `/saved`; removing it there takes it off the list. The other account's `/saved` stays empty.
6. In Settings, switch off "Comments and replies on posts", then comment again: no new notification.
7. On B's profile as A press **Block this member** and confirm: the connection and follows disappear, B can no longer send A a request or follow (B just sees "You can't do that with this member"), and B is not told. Unblock in Settings.
8. Try sending a request to the same person twice, or to yourself: it is refused.

## 12. Other things worth trying

- Sign in with a wrong password: you get one generic error (no hint whether the email exists).
- Visit `/` signed out: you land on `/welcome`. Visit `/settings` signed out: redirected to `/login`. Visit the old `/home`: redirected to `/`.
- Click the Medyra logo on any page: signed in goes to `/` (home), signed out goes to `/welcome`.
- Password reset: `/forgot-password` (needs a working email; the same success screen is shown for unknown addresses).
- Post 21 times within an hour: the database refuses ("posting too quickly").
- Try a 3,001-character post, an empty post, or a file that is not an image: all are refused.

## 13. Infrastructure checks (optional services)

Every service below is optional. With none configured, everything above still works.

**Health check.** `GET http://localhost:3000/api/health` returns `{"status":"ok","services":{...}}`. Each flag is `true` only when that service's variables are set. It never shows a value.

**Sentry (deliberate test exception).**
1. Put your DSN in `.env.local` as `NEXT_PUBLIC_SENTRY_DSN`, and a long random string as `SENTRY_TEST_TOKEN`. Restart `npm run dev`.
2. Run (replace the token):
   ```bash
   curl -i -H "x-sentry-test-token: <your SENTRY_TEST_TOKEN>" http://localhost:3000/api/sentry-test
   ```
   Expect HTTP 500. Without the header, or with a wrong one, you get 404 (the route stays invisible).
3. In Sentry > Issues, within a minute, find "Medyra Sentry test: deliberate server exception" with environment `development`. Open it and check the event has **no** cookies, request body, query string, email or IP.
4. For a browser error, open any page, press F12 > Console and run `setTimeout(() => { throw new Error("browser test") })` then look for it in Sentry. (Errors thrown directly in the console are sandboxed and are not captured; the timeout form works.)
5. Remove `SENTRY_TEST_TOKEN` afterwards.

**Redis rate limiting (Upstash).**
1. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in `.env.local`, restart, confirm `/api/health` shows `"upstashRedis": true`.
2. Publish 11 posts quickly with one account. The 11th shows "You're posting quickly. Please wait a few minutes." (limit 10 per 10 minutes). Comments stop at 21 in 10 minutes; searches at 31 per minute.
3. In the Upstash console > Data Browser, keys start with `medyra:development:rl:` and expire on their own.
4. Failure drill: put a wrong token in `.env.local`. Posting still works (rate limiting fails open) and a `rate-limit` error is reported to Sentry if configured.

**Email (Resend).** See EMAIL_SETUP.md section 6. With `RESEND_API_KEY` and `EMAIL_FROM` set, finishing onboarding sends a welcome email, and changing your password in Settings sends a security notice. Settings > Email notifications saves your preference (stored in `notification_preferences`).

**Feedback (ProductBridge).** Set `NEXT_PUBLIC_PRODUCTBRIDGE_ORG_ID`, restart, open the account menu > **Feedback**. The three cards open your ProductBridge portal tabs in a new browser tab. Without the id the page shows a contact fallback.

**Pinecone.** Not used by any feature yet. `npm test -- src/lib/pinecone` runs its unit tests (mocked, no credentials needed).

## Cleaning up

Delete test users in Authentication > Users (their profiles, posts, likes, comments, connections, follows, blocks, saved items, notifications and images' rows cascade). Remove stored images in Storage if you want a clean slate.

## Automated checks

```bash
npm run lint
npm run typecheck
npm test            # includes the Row Level Security tests (supabase/tests/*.test.ts, run in PGlite)
npm run build
```

The RLS tests apply the real migrations to an in-memory Postgres and check cross-user access. They do not need Supabase credentials.

## 14. Security, safety and privacy (Phase 4A)

Needs the two Phase 4A migrations applied, email delivery set up, and two accounts (A, B). Set `MFA_ENFORCEMENT=required` (or unset) to see enforcement; `off` skips it.

**Two-step sign-in by email code** (needs `TWO_FACTOR_SECRET` and Resend configured; check `/api/health` shows `"twoFactorEmail":true`)
1. Sign in as A with the password. You land on `/mfa/verify`: "We emailed a 6-digit code to a•••n@…". Every other page sends you back there until you confirm.
2. Open the email (subject "Your Medyra sign-in code: 123456"), enter the code, press Confirm. You continue to where you were going.
3. A wrong code is refused. After five wrong codes in 15 minutes even the right code is refused until the window passes. "Send a new code" works once a minute and five times an hour.
4. Wait 10 minutes after a code was sent: it has expired ("Ask for a new one").
5. Sign out and in again: a new code is required (the confirmation belongs to one sign-in session).
6. In Account security try "Sign out other devices" in a second browser window and confirm that window is signed out.
7. Unset `TWO_FACTOR_SECRET` (or `MFA_ENFORCEMENT=off`) locally: no code is asked for, and `/admin` (for an administrator) shows the "email codes are not set up" notice instead of opening.

**Authenticator app and "don't ask again" (needs migration `20261115000001`)**
1. Signed in as A, every page shows "Sign in faster with an authenticator app" at the top and the sidebar has a highlighted "To do" group with the other entries greyed (still clickable).
2. Open Settings, Account security, Authenticator app. Set one up (scan, enter the code). The reminder disappears.
3. Sign out and in again: the code screen asks for the app code, nothing is emailed. "Email me a code instead" still works.
4. Tick "Don't ask again on this device for 30 days" and confirm. Sign out and in: no code is asked for. Changing the password, or "Sign out other devices", makes it ask again.
5. As an administrator the box is not shown, and the code is always asked for.

**Reporting, muting, blocking**
1. As B, press Report on one of A's posts, a comment, and A's profile. Pick a reason; send. Reporting the same item again is accepted silently; reporting your own content is refused.
2. As A, Mute B on their profile: B's posts and comments disappear from A's feed and comment threads; B gets no hint. Unmute in Settings.
3. As A, Block B. B can no longer like or comment on A's posts, connect, or follow (B sees only "You can't do that with this member").

**Admin** (first make an administrator, see `DEPLOYMENT.md`, who confirms the emailed code)
1. Open `/admin` as a non-admin: 404. As the administrator: overview, audit log, retention, deletion requests.
2. `/admin/reports`: Start review on B's report, then Warn, Remove content (post or comment) or Suspend with a message. As the reported member the message appears under Notifications; the internal note never does. A suspended member is held at `/suspended` and can appeal there.
3. Decide the appeal (uphold or overturn). Overturning restores the account. Every step appears in the audit log, which has no edit or delete.
4. `/admin/users`: search a member, suspend or restore them. You cannot suspend yourself or another administrator.

**Privacy**
1. `/settings/privacy`: set "Only my connections" on A. As B (not connected) A's profile shows only the identity card; connect, and the details return. Unlist A from the directory: A disappears from search and suggestions.
2. Download my data: a JSON file with your own data only. Deleting requests need a recent sign-in.
3. Request account deletion: the page shows the date (30 days) and lets you cancel. An administrator carries it out after that date.
4. Read `/privacy`, `/terms`, `/community-guidelines`: each starts with the "draft, not legal advice" notice.

## 15. Communities, forums and anonymity (Phase 6)

Needs the Phase 6 migration applied and three accounts (A, B, C). Make C an administrator (see `DEPLOYMENT.md`).

**Private community**
1. As A open `/communities/create`, make a *Private* community. You become the owner; the page shows the rules and "You are the owner".
2. As B open `/communities`: A's community is listed. Open it: you see the description and rules, "This community is private", and no posts, announcements or members. `/communities/<slug>/members` says the member list is private.
3. B presses "Ask to join". A gets a notification and sees the request under Members. A approves; B is told, can now read and post. Repeat with a decline and with B withdrawing.
4. As A make B a moderator. As B remove a member (with a reason), then as A allow them back. The moderator log lists each step and cannot be edited. C (administrator) can read it; a plain member cannot.
5. Post in the community as A. Sign in as C (not a member): `/post/<id>` for that post is a 404, and C cannot like or comment.
6. As B (moderator) remove A's post with a reason: A is notified and the log records the reason only.

**Public community and reports**
1. Make a *Public* community: B joins with one press and can post. Report the community as C: as the administrator close it from `/admin/reports`; it disappears from the directory and its creator is told.

**Forums**
1. As A open `/forums/ask`. Post without ticking the confirmation: refused. Tick it and post a question under your name; it appears in `/forums`, its topic page and search.
2. As B answer it, reply, mark A's other answer helpful (you cannot mark your own), follow and save the question. A accepts B's answer; B is notified.
3. **Anonymous:** as A ask a question ticking "Post anonymously" (read "What anonymous means"). As B it shows "Anonymous member" with no name, photo, role or link; it is absent from A's profile Activity tab and from A's public lists. As A it appears under "My questions" with a note that it is yours, and A can delete it or accept an answer. B's answer notifies A; open A's notifications and confirm they do not name an anonymous answerer.
4. As B report the anonymous question (reason "Identifiable patient information"). As C (administrator) open `/admin/reports`: the report says "Anonymous member (identity protected)". Warn, then suspend: A receives the notice and is held at `/suspended`. C was never shown who A is.
5. As A block B (and then B block A): each stops seeing the other's questions, answers and replies, including anonymous ones, and answering looks the same as answering something deleted.
6. Download my data as A: the JSON includes A's anonymous question under "forums", and nothing from others.
7. Read the notice on every forum page: it says the forums are not a clinical consultation, diagnosis or patient-specific second opinion.

## 16. Messaging and mentorship (Phase 7)

Needs the Phase 7 migration applied and three accounts (A, B, C). Connect A and B in the Network first. Turn Realtime on for the project to see live updates; otherwise they appear within 15 seconds.

**Messages**
1. As A open B's profile and press Message; send a note. Because A and B are connected it opens straight away; B sees it in `/messages` with an unread count. As C (not part of it) `/messages/<id>` is a 404.
2. As A message C (not connected). C sees it under *Requests* with a notification and can read it, but cannot reply. A can send one more message and then is told C hasn't accepted. C accepts; both can write. Repeat with Decline: A is told nothing, cannot send more, and "Message" to C says "You can't message this member."
3. As B block A: neither can send; unblock restores it. Report one of A's messages as B; as an administrator open `/admin/reports`, see the excerpt (not the conversation) and remove the message.
4. Make a group from your connections; add one more; leave; try to add a non-connection (refused). Search the inbox for a word from a message.
5. Keep the thread open in two windows: a message sent in one appears in the other without reloading. Read the notice: messages are private but not end-to-end encrypted.

**Mentorship**
1. As an educator/professional (A) open `/mentorship/become-a-mentor`: the form refuses without the self-declaration tick. Save; add two availability windows. As a student account the page says listings are for graduates, and the database refuses a forced attempt.
2. As B open `/mentorship/find`, filter by profession/topic/language/experience/format, open A's page (every claim is labelled self-declared, chip says Unverified) and send a request with goals. A is notified; `/mentorship/requests` shows it; a duplicate is refused.
3. A accepts: `/mentorship/my-mentorships` shows it active and a conversation exists. With capacity 1, a second request cannot be accepted. A pauses and resumes (B cannot). Either finishes; both leave feedback; C cannot see any of it.
4. Decline another request with a note: the mentee sees the note. Report A's listing as C; an administrator removes it.
