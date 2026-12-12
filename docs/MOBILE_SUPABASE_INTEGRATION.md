# Mobile Supabase integration

Which tables the app touches, through what, and why nothing had to be loosened.

## 1. One project, one set of identities

The app points at the same Supabase project as the website -- `medyra-dev` in development. Not a
copy, not a mirror: the same `auth.users`, so an account made on either platform works on both,
and the same `profiles` row, so an edit on one shows on the other.

`EXPO_PUBLIC_ALLOWED_PROJECT_REF` names the one project a build may talk to.
`src/lib/env.ts` compares it against the ref in `EXPO_PUBLIC_SUPABASE_URL` and refuses to start
if they disagree, so a build cannot be repointed at production by editing a URL.

## 2. The client

`mobile/src/lib/supabase.ts` is the only place a client is created. One client, module scope,
`expo-secure-store` for storage (chunked -- see [MOBILE_AUTHENTICATION.md](MOBILE_AUTHENTICATION.md) §2),
`persistSession`, `autoRefreshToken`, `detectSessionInUrl: false`.

Only the **publishable** key is ever used. `env.ts` rejects a key that looks like a secret or
service_role key rather than letting one ship.

## 3. Every operation the app performs

Each row is a plain PostgREST call. "Scoped by" is the filter the app adds on top of the policy.

### Profiles

| Operation | Call | Scoped by |
|---|---|---|
| Read your own profile | `select` on `profiles` | `id = session.user.id` |
| Read a member by username | `select` the `PUBLIC_COLUMNS` whitelist | `username = ?` |
| Save profile edits | `update` on the granted columns | `id = session.user.id` |
| Finish onboarding | `update` incl. `onboarding_completed` | `id = session.user.id` |
| Save onboarding answers | `update (purposes, city)` on `onboarding_preferences` | `user_id = session.user.id` |
| Record policy consent | `insert (user_id, kind, version)` on `consent_records` | the session id |
| Upload a photo or cover | storage `upload` to `avatars` / `covers` | path `<user id>/<uuid>.<ext>` |

`PUBLIC_COLUMNS` in `src/features/profile/api.ts` is the select-list form of the web's
`PUBLIC_PROFILE_FIELDS` whitelist. A new `profiles` column is invisible to the app until it is
added there -- same property the web relies on.

Education, experience and skills are **read** (`profile_education`, `profile_experience`,
`profile_skills`) and not written. Their visibility is enforced in the database by
`private.can_see_profile_details`, so a limited profile returns no rows rather than the app
having to hide them.

### Feed

| Operation | Call | Notes |
|---|---|---|
| Read a page | `select` on `posts` with `post_likes(count)`, `post_comments(count)` embeds | keyset, `community_id is null` |
| One post | `select` by id | |
| Create | `insert (author_id, category, body)` | `author_id` from the session only |
| Edit | `update (category, body)` | `+ .eq("author_id", user.id)` |
| Delete | `delete` | `+ .eq("author_id", user.id)`, confirmed first |
| Like / unlike | `insert` / `delete` on `post_likes` | idempotent; optimistic with rollback |
| Comments | `select`, `insert (post_id, author_id, body)`, `delete` | **no update grant**, by design |
| Save / unsave | `insert` / `delete` on `saved_items` | `item_type = 'post'` |

Counts are read from rows, never from a stored column, so they cannot drift. Pagination is
keyset on `(created_at desc, id desc)` with an opaque `"<created_at>|<id>"` cursor; the app
builds it with `cursorOf()` and the server validates it against `CURSOR_PATTERN`.

### Network, saved items

| Operation | Call |
|---|---|
| Directory search | `select` on `profiles` where `directory_listed`, terms AND-ed, `member_type in (group)`, `open_to_mentor` / `looking_for_mentorship` |
| Request / accept / remove | `insert` / `update (status)` / `delete` on `connections` |
| Decline or withdraw a pending request | `delete` on `connections`, `+ .eq(addressee_id or requester_id, session id)` and `status = 'pending'` |
| Pending in both directions | `select` on `connections` with the requester / addressee embed |
| Follow, unfollow | `insert` / `delete` on `follows` |
| Block | `insert` on `blocks` (triggers clear connections, follows, notifications) |
| Mute, unmute | `insert (muter_id, muted_id)` / `delete` on `member_mutes` |
| Saved list | `select` on `saved_items`, then the ids through the feed's own post read |

`saved_items` has **no update grant**, so a save cannot be moved to another member or another
item, and there is no count of "times saved" anywhere for anyone to read.

### Communities

| Operation | Call | Notes |
|---|---|---|
| List or search | `select` on `communities` with `community_members(count)` | Every member can read the row; the count is hidden for a private community they are not in |
| The viewer's own role and pending request | `select` on `community_members`, `community_requests` | `user_id = session id` |
| One community | `select` by slug, `archived_at is null` | |
| Join a public one | `insert (community_id, user_id)` on `community_members` | The policy checks public, not archived, not banned |
| Ask to join a private one | `insert (community_id, user_id, message)` on `community_requests` | |
| Withdraw a request | `delete` on `community_requests`, `status = 'pending'` | |
| Leave | `delete` on `community_members`, `+ .neq("role", "owner")` | The owner cannot leave; the policy says so too |
| Members | `select` on `community_members` with the profile embed | Returns nothing to an outsider at a private community, which is correct |
| Announcements | `select` on `community_announcements` | Members only by policy |
| Posts | `select` ids on `posts` by `community_id`, then the feed's post read | Behind `private.can_read_community` |
| Post into one | `insert (author_id, community_id, body, category)` on `posts` | `private.can_post_in_community` decides |

**The embedded member count is `0`, not null, for a private community the viewer is not in**,
because the member rows are hidden rather than absent. The app turns that into `null` and the
screen says "Members are visible to members only" -- reporting zero would be false. The community
screen picks which of its three shapes to show from the visibility and the viewer's own role, and
never from attempting a read and seeing it fail.

Moderation (`decide_join_request`, `set_community_role`, `community_set_ban`,
`community_remove_post`, `community_remove_comment`) is **not called from the app**.

### Notifications

| Operation | Call |
|---|---|
| List | `select` on `notifications` with the actor embed |
| Unread count | `select` with `count: "exact", head: true`, `read_at is null` |
| Mark one read | `update (read_at)`, `+ .eq("id", ?)`, `+ .eq("recipient_id", session id)` |
| Mark all read | `update (read_at)`, `+ .eq("recipient_id", session id)`, `read_at is null` |
| Resolve a community notification's slug | `select slug` on `communities` by `entity_id` |

Notification rows carry a type, an actor id and an entity id and **never any text**; the sentence
is built on the device by `describe()`. That is what makes it safe to show a notification about a
post the member may no longer be able to read. `read_at` is the only updatable column.

**Push is not enabled.** There is no push-token table and no endpoint: registering a token needs
a server route that validates it against a verified session, and a sender that keeps content out
of the payload. `src/features/notifications/push.ts` holds the requirement list and does nothing.

### Safety

| Operation | Call | Notes |
|---|---|---|
| Report a post, comment or profile | `rpc("submit_report", { p_target_type, p_target_id, p_reason, p_details })` | The reporter, the target's owner, the snapshot and the 10-an-hour limit are all decided inside the function |
| Notices sent to this member | `select` on `member_notices` | `member_id = session id`; read-only |
| Reports this member sent | `select` on `reports` | `reporter_id = session id` |
| Request account deletion | `insert (user_id, kind)` on `data_requests` | `kind = 'deletion'`; status and timing stay the server's |
| The member's own data requests | `select` on `data_requests` | `user_id = session id` |

Staff functions (`claim_report`, `moderate_report`, `set_member_status`, `decide_appeal`) are
**not called from the app**, and there is no administrator surface in it.

### Verification badges

`rpc("verified_badges", { member_ids })`. A security definer function that evaluates expiry and
revocation in SQL on every call. The app caches nothing, and **any failure means Not Verified**.
`VerificationChip` is the only component that renders a badge, and it has two states and no
third. **Nothing in the app can write a credential or a status**, and the badge is never derived
from a request's status -- an `APPROVED` request whose credential has lapsed shows Not Verified.

### Student verification: requests and evidence

Reads are plain selects; `select` is granted to `authenticated` on every table here, and row
level security limits each member to their own rows (the registry tables are readable by all).

| Operation | Call |
|---|---|
| The policy in force | `select` on `verification_policy` |
| Institutions, their methods, their programs | `select` on `academic_institutions`, `institution_verification_methods`, `academic_programs` |
| This member's requests | `select` on `student_verification_requests` with the institution and program embeds, `user_id = session id` |
| One request's evidence and events | `select` on `student_verification_evidence` (`deleted_at is null`), `verification_review_events` |
| This member's credentials | `select` on `student_verified_credentials` (the grant excludes the private binding hash) |

Every write is an `rpc` into a `security definer` function that re-checks the caller. **Members
have no insert, update or delete grant on any of these tables.**

| Operation | Call |
|---|---|
| Create a request | `start_student_verification(p_institution, p_program, p_claim, p_method)` |
| Pass the school-email step | `skip_email_step(p_request)` |
| Record a file or a reference | `add_verification_evidence(p_request, p_type, p_path, p_mime, p_size, p_sha256, p_reference)` |
| Submit for review | `submit_student_verification(p_request, p_consent_version)` |
| Withdraw | `withdraw_student_verification(p_request)`, then `clear_withdrawn_evidence(p_request)` |

Evidence files go to the private `student-verification-evidence` bucket at
`<member id>/<request id>/<uuid>.<ext>` with `cacheControl: "0"`. The existing policy
`"evidence files: owner uploads while evidence is open"` already allowed exactly this -- nothing
was added or loosened for mobile. The order is inspect → upload → record, and **if the record
fails the object is removed again**, so a file never sits in the bucket with nothing pointing at
it and no retention date.

Two things are deliberately absent:

- **The school-email code.** `create_email_challenge` / `verify_email_challenge` take keyed
  hashes made with `VERIFICATION_SECRET`, a server-only value. A bundle cannot hold it. No
  institution has a confirmed domain, so the step is not offered on the website either; the app
  says which situation applies and offers the alternatives.
- **Everything a reviewer does.** Inspection, the checklist, approval and revocation are behind
  `requireReviewer()` and a database-enforced authenticator-app requirement. There is no reviewer
  surface in the app.

## 4. Why no new endpoint was needed

The grants already cover everything above:

```sql
grant select on public.profiles to authenticated;
grant update (username, first_name, last_name, headline, bio, avatar_path, member_type, fields,
  institution, qualification, specialty, career_stage, country, onboarding_completed)
  on public.profiles to authenticated;
grant update (cover_path, location_label, professional_journey, career_aspirations,
  looking_for_mentorship, open_to_mentor) on public.profiles to authenticated;
grant update (profile_visibility, directory_listed) on public.profiles to authenticated;
grant select, delete on public.posts to authenticated;
grant insert (author_id, category, body), update (category, body) on public.posts to authenticated;
grant select, delete on public.post_comments to authenticated;
grant insert (post_id, author_id, body) on public.post_comments to authenticated;
-- and the same shape for post_likes, saved_items, notifications, connections, follows, blocks
```

Notice what is **not** granted: `author_id` is not updatable, timestamps are not writable, and
`post_comments` has no update grant. A mobile client cannot forge an author or change a
timestamp even with a hand-written request, which is why direct table access is safe here and
why no mobile-only API was invented.

**No migration was written for this work. No policy, grant or function was changed.**

## 5. Three things that do need the server

| Operation | Where | Why not from the app |
|---|---|---|
| The second sign-in step | `POST /api/auth/step-up/{start,verify}` on the website | The code and `VERIFICATION_WRITER_KEY` are server-only |
| The welcome email | The web app's own onboarding | The Resend key is server-only |
| Password change, linking an authenticator app | `/settings`, `/settings/authenticator` | Supabase needs `aal2`; recent-auth rules are server-side |

Account deletion and data export are also web-only, and the app links to them. They are a
request plus thirty days plus an administrator; one implementation of that is enough.

## 6. Storage

`avatars` (2 MB) and `covers` (5 MB) are public buckets with MIME allow-lists. Writes are
restricted to `(storage.foldername(name))[1] = auth.uid()::text`, so a member can only write
under their own id prefix.

The app checks the **real first bytes** of a file (`sniffImage`) and its size before uploading,
and refuses anything that is not a JPEG, PNG or WebP -- a renamed PDF gets nowhere. Picking a
photo asks for the library permission at the moment of use, reads `base64` with `exif: false`,
and a failed `profiles` update deletes the file that was just uploaded rather than leaving an
orphan.

The private `student-verification-evidence` bucket is **never touched by the app.**

## 7. Realtime

Not used. The feed refreshes on pull and on focus. The web app's `Thread` uses Realtime for
messages; messaging is not in the mobile app.

## 8. Cross-platform parity: what to check

The register-on-web, sign-in-on-iOS matrix. **None of this has been run end to end against a
live project from a device** -- it is the procedure, not a result.

1. Create an account on the website, finish onboarding there, then sign in on iOS. The profile,
   fields, institution and career stage should all be the ones that were entered on the web.
2. Create an account on iOS, finish onboarding there, then sign in on the website. Same check in
   reverse.
3. Post from iOS. Open the web feed: the post is there, with the same category and body.
4. Post from the web. Pull to refresh on iOS: it appears.
5. Like from one side, refresh the other: the count matches, and liking twice does not double it.
6. Comment from each side on the same post; both show on both.
7. Edit your headline on iOS, reload the web profile; then edit the bio on the web and reopen the
   iOS profile.
8. Change a photo on iOS; the web profile shows the new one (both read the same bucket path).
9. Block someone on iOS. Their posts disappear from your feed on both platforms, and your posts
   from theirs. Neither side is told a block happened.
10. Delete a post on iOS; its comments, likes and saves go with it on the web too.
11. Suspend a test account with an administrator. Posting from iOS fails with the generic
    sentence, not a leak of the reason.

Phase 2 added these, and they have not been run either:

12. Save a post on iOS; it is in `/saved` on the web, and unsaving on the web removes it from the
    iOS list. Nobody else can see either.
13. Send a connection request from iOS; it is pending on the web for the other account, and
    withdrawing it on iOS removes it from both. The other account is never told.
14. Filter the iOS directory by member group and by mentorship; the same filters on the web give
    the same members.
15. Join a public community on iOS; the membership and the member count match on the web, and
    posting into it from iOS puts the post in that community and **not** in the home feed.
16. With an account that is **not** in a private community: on iOS the community is listed with
    its name, description and rules, the member count reads "members only", and no post or
    announcement appears. Ask to join from iOS, approve it from the web as a moderator, and the
    posts appear on iOS without signing out.
17. Comment from the web on an iOS member's post; the notification appears on iOS with no text
    from the comment, and marking it read on iOS clears it on the web.
18. Report a post from iOS with a test account; it appears in the web staff queue with the right
    reason and a snapshot. The reporter is told nothing more than that it was sent.
19. Start a verification request on iOS: institution, program and method match what the web shows
    for the same request, the retention period in the consent text is the number in
    `verification_policy`, and the status is the same on both. Upload a file from iOS and confirm
    the object lands at `<member id>/<request id>/…` and that the **web reviewer** can open it
    after inspection. Withdraw from iOS and confirm the object is gone.
20. Approve that request as a reviewer on the web. The iOS badge becomes Verified on the next
    read, with the same scope, institution, method and dates. Revoke it; iOS reads Not Verified
    again without signing out.
21. Request account deletion from iOS; the request is visible on the web with the same status,
    and the 30-day window and administrator step are unchanged.

Use **synthetic** accounts from `npm run seed:dev`. Never production.
