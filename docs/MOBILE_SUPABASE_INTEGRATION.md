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

### Network, notifications

| Operation | Call |
|---|---|
| Directory search | `select` on `profiles` where `directory_listed`, terms AND-ed |
| Request / accept / withdraw / remove | `insert` / `update (status)` / `delete` on `connections` |
| Follow, unfollow | `insert` / `delete` on `follows` |
| Block | `insert` on `blocks` (triggers clear connections, follows, notifications) |
| List | `select` on `notifications` with the actor embed |
| Mark read | `update (read_at)` |

Notification rows carry a type, an actor id and an entity id and **never any text**; the sentence
is built on the device by `describe()`. That is what makes it safe to show a notification about a
post the member may no longer be able to read.

### Verification

`rpc("verified_badges", { member_ids })`. A security definer function that evaluates expiry and
revocation in SQL on every call. The app caches nothing, and **any failure means Not Verified**.
`VerificationChip` is the only component that renders a badge, and it has two states and no
third. Nothing in the app can write a credential, a request or a status -- members have no write
grants on those tables at all, and no evidence file is read, cached or uploaded from the app.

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

Use **synthetic** accounts from `npm run seed:dev`. Never production.
