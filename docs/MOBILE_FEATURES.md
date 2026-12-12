# Mobile features: verification, networking, communities, notifications, safety

What the iOS app does for each of these, **what it deliberately does not do**, and why. This is
the Phase 2 companion to [MOBILE_ARCHITECTURE.md](MOBILE_ARCHITECTURE.md), which holds the rules
about the boundary with the web app, and to
[MOBILE_SUPABASE_INTEGRATION.md](MOBILE_SUPABASE_INTEGRATION.md), which lists every operation.

One rule runs through all of it and was not bent once: **no migration, policy, grant, column
grant or function was changed to make a mobile screen work.** Every read below is a plain
PostgREST select under existing row level security, and every write is either an insert the
existing column grants already allowed or a call to a `security definer` function that was
already callable by a member. Where an operation could not be done safely from a phone, the app
does not do it and the screen says so.

---

## 1. Student verification

Code: `mobile/src/features/student-verification/` (`machine.ts`, `evidence.ts`, `content.ts`,
`api.ts`, `document.ts`), screens under `mobile/app/verification/`.

### What a member can do in the app

| Step | How |
|---|---|
| Read what verification is and is not | `/verification` -- the intro, the current badge from `verified_badges()`, the open request, the credentials held |
| Pick an institution, a program and a method | `/verification/start` -- the registry read from `academic_institutions`, `academic_programs`, `institution_verification_methods` |
| Create the request | `start_student_verification(p_institution, p_program, p_claim, p_method)` |
| Pass the school-email step | `skip_email_step(p_request)` -- see below for why skipping is the only option |
| Add evidence | A file from Files or Photos, or a pasted issuer reference, then `add_verification_evidence(...)` |
| Read the consent statement and submit | `submit_student_verification(p_request, p_consent_version)` |
| Withdraw | `withdraw_student_verification(p_request)`, then delete the objects, then `clear_withdrawn_evidence` |
| Track status, read the reviewer's note, see the history | `/verification/request/[id]`, `/verification/history` |
| Renew or resubmit | A new request; the screen explains that approving it ends the old credential of the same scope |

### The retention period is read, never hardcoded

`public.verification_policy` holds the real numbers, and an administrator can change them. As of
this writing the row is:

| Column | Value |
|---|---|
| `max_lifespan_days` | 365 |
| `unknown_term_days` | **90** |
| `evidence_retention_days` | **90** |
| `reminder_days` | 14 |
| `consent_version` | `student-verification-2026-11-draft` |

The Phase 2 brief asked to "preserve the existing 60-day verification policy". **There is no
60-day rule anywhere in this codebase.** The only `60`s are a 60-*second* cooldown between
emailed codes and a 60-*second* reviewer signed URL. The app therefore reads
`verification_policy` and substitutes `{days}` into the consent and retention statements, so
whatever the row says is what the member reads. If 60 days is the intended policy, change the
row (or the migration default) and both platforms follow; nothing in the app needs editing.
`src/features/student-verification/verification.test.ts` fails if a literal number replaces the
placeholder.

### The school-email step is not available in the app, and that costs nothing today

`create_email_challenge` and `verify_email_challenge` take keyed hashes computed with
`VERIFICATION_SECRET`, a server-only value. A phone cannot make them, and putting the key in the
bundle would publish it to anyone holding the app. So `emailStepAvailable()` returns false and
every request skips the step.

This loses nothing right now, because **no institution has a confirmed email domain**, so the
step is not offered on the website either. The screen says which situation applies -- no
confirmed domain, or the step being website-only -- and offers the alternative methods, rather
than showing a button that cannot work. It also repeats, in both languages, that controlling a
school address never verifies enrolment by itself.

### Evidence

- Bucket `student-verification-evidence`, private, 5 MB, PDF/JPEG/PNG. The existing policy
  `"evidence files: owner uploads while evidence is open"` already allows exactly what the app
  does: `(storage.foldername(name))[1] = auth.uid()::text`, a request of the caller's own
  awaiting evidence. Nothing was added for mobile.
- Path `<member id>/<request id>/<uuid>.<ext>`, `cacheControl: "0"`.
- Order of operations: inspect the real bytes → upload → record. **If the record fails, the
  object is removed again**, so a file never sits in the bucket with nothing pointing at it and no
  retention date.
- SHA-256 via `expo-crypto`'s `digest`, over the same bytes that were uploaded.
- The on-device inspection (`evidence.ts`) is a **courtesy, not the control**. The reviewer side
  re-runs it (`inspectEvidenceFile` → `set_evidence_scan`) precisely because any client could
  upload straight to Storage and skip the first check. A quarantine is permanent and cannot
  support an approval.
- Nothing is cached. The picker hands back a URI in the app's temporary directory, the bytes are
  read once with `new File(uri).arrayBuffer()`, and the app keeps no copy, thumbnail or
  last-used path. A verification document must never end up in a persistent cache on the device.

### What the app cannot and must not do

- **Issue, alter or imply a credential.** Members have no write grant on requests, evidence,
  checklists or credentials. The badge comes from `verified_badges()` on every read, never from a
  request's status: an `APPROVED` request whose credential has expired or been revoked shows
  "Not Verified", because that is the truth and SQL decides it.
- **Anything a reviewer does.** Inspection, the checklist, approval and revocation are
  `requireAdmin()` / `requireReviewer()` territory, behind a database-enforced authenticator-app
  requirement. There is no reviewer surface in this app and there should never be one.
- **The AI document check.** It is test-only, administrator-triggered, and off in production. The
  app does not reference it.

---

## 2. Professional networking

Code: `mobile/src/features/network/` (`api.ts`, `options.ts`, `member-row.tsx`),
`mobile/src/features/saved/api.ts`; screens `app/(tabs)/network.tsx`, `app/member/[username].tsx`,
`app/saved/index.tsx`.

- **Directory** (`profiles`): search by name or username, filter by field, by member group
  (students / professionals / researchers, mapped onto the real member types) and by mentorship
  interest (offering / seeking). Only `directory_listed` members who finished onboarding appear;
  members the viewer blocked are filtered out. Paged, appending.
- **Mentorship filters are self-reported.** Choosing one shows a panel saying so: Medyra does not
  verify experience, expertise or an employer, and nobody here is a clinical supervisor. The chips
  on a member row carry "(self-reported)" in the label itself, and a test refuses the words
  "verified", "qualified", "approved", "certified" and "licensed" in those labels.
- **Connections**: request, accept, decline, **withdraw a request you sent**, remove, and both
  directions of pending requests in one place. Decline and withdraw are the same delete of the
  same row, each scoped to the viewer's own side of it. The other member is never told either way.
- **Follows** are separate and one-way.
- **Saved posts**: the bookmark already existed in the feed; `app/saved/index.tsx` is the list in
  the other direction. `saved_items` is private to its owner -- no update grant, no count of
  "times saved" anywhere -- and the screen says so. Two honest counts rather than silent gaps:
  saved forum items (no screen here) and saved posts no longer visible to the viewer.

---

## 3. Communities

Code: `mobile/src/features/communities/` (`api.ts`, `options.ts`); screens
`app/(tabs)/communities.tsx`, `app/communities/[slug]/index.tsx`,
`app/communities/[slug]/members.tsx`.

### What a private community gives away, and what it does not

Every signed-in member can read a `communities` row -- name, description, rules, kind -- so a
private community can be found and asked about. **Nothing inside it is readable without a
membership row**: `community_members`, `community_announcements`, and the posts, comments and
likes attached to it are all behind `private.can_read_community`, which answers true only for a
public community or one the caller belongs to.

The app honours this without probing:

- The embedded member count comes back as `0` for a private community the viewer is not in,
  because the member rows are hidden. Reporting that as zero members would be false, so
  `memberCount` becomes **null** and the screen reads "Members are visible to members only".
- The community screen decides which of three shapes to show from data the viewer already has --
  the visibility and their own role -- and never from trying a read and seeing it fail. An
  outsider at a private community gets a short "Members only" panel, **not an empty feed**, which
  would imply there is nothing inside.
- The members screen does the same.

### Joining

Public: a plain insert into `community_members`; the policy checks the community really is public
and not archived and that the caller is not banned. Private: an insert into `community_requests`
with an optional message its moderators read. Withdrawing a request and leaving are deletes. The
owner cannot leave (the policy excludes `role = 'owner'`), so the button is not offered to them.

**Every refusal to join is the same sentence.** It does not distinguish a ban, a closed
community, a private one, or a race with a moderator -- telling someone they are banned from a
community they cannot see is itself a leak.

### Posting

The composer takes a `community` parameter and inserts with `community_id`, which is one of the
two columns the insert grant covers. `private.can_post_in_community` decides: a member, not
banned, not suspended. The home feed still filters `community_id is null`, as on the web.

### Moderation is absent on purpose

Deciding join requests, setting roles, banning, removing posts and announcements are
`security definer` functions that check the caller's role and write an append-only audit row.
They have **no screen here**. A moderator uses the website, and the community screen says so
rather than showing controls that would need a second copy of those rules -- a second
implementation of a moderator's permissions is a second thing that can be wrong about who may do
what.

---

## 4. Notifications

Code: `mobile/src/features/notifications/` (`api.ts`, `push.ts`); screen
`app/(tabs)/notifications.tsx`.

- Rows are inserted **only by database triggers** and carry a type, an actor and an entity id and
  **never any text** from the content they are about. Every sentence is built on the device from
  the type. A test asserts no sentence contains a quotation mark, and that an anonymous forum
  notification says "Someone" rather than reaching for a name.
- `read_at` is the only updatable column. A tap marks that row read; "Mark all read" is one
  filtered update. Both optimistic, both scoped by `recipient_id`.
- An All / Unread filter with a live count, mirrored on the tab badge.
- Tapping opens a post, the network tab, or a member's profile; a community notification carries
  the community's **id**, so the slug is resolved with one keyed read before navigating. Where
  there is no screen (messaging, the forum, mentorship) the row says "This part of Medyra is on
  the website" rather than doing nothing.
- A test cross-checks every sentence against `notifications_type_valid` in the migration, so a
  type added in SQL cannot quietly fall through to the generic one. **It found that
  `message_request` had no sentence.**

### Verification "notifications" are a status, not a notification

There is no verification notification type: decisions are emailed. The panel at the top of the
inbox is the member's **own open request**, read from `student_verification_requests`, and it is
labelled as a status so it is not mistaken for a notification. It says decisions also arrive by
email.

### Push notifications are not enabled

`push.ts` is groundwork and sends nothing, stores nothing, and **does not ask for permission**.
Two things are missing on the server, and until both exist registering a token would be worse
than having no push:

1. **Server-validated registration.** A push token is a send-anything-to-this-device handle. It
   must be checked and stored by a server route that takes the member from a verified access
   token, never from a request body. There is no table and no endpoint, and this app must not
   create an unvalidated write path to invent one.
2. **A payload policy enforced in the sender.** Notification rows carry no content precisely so
   nothing quotable leaks; a push payload shows on a lock screen, so the rule has to hold there
   and more strictly -- never a post's text, a message's text, or anything about a verification
   document, a report, or a private community's contents. Nothing about verification should ever
   be pushed at all.

`expo-notifications` is deliberately **not** a dependency: adding it would put a notification
service extension and a push entitlement into the build for a feature that does nothing, and an
app that asks iOS for notification permission and then never sends one has spent that prompt for
nothing. `push.ts` carries the full list of what the server must do, next to the code that would
call it, so the two cannot drift. The screen tells the member plainly that push is not set up.

---

## 5. Safety and App Store readiness

Code: `mobile/src/features/safety/` (`api.ts`, `options.ts`); screens `app/report.tsx`,
`app/settings/privacy.tsx`, plus the actions on `app/member/[username].tsx` and in the post card.

### Reporting

A report is created **only** by `public.submit_report`, which takes the reporter from
`auth.uid()`, finds the target's owner itself, refuses self-reports and content that is gone,
keeps a 300-character snapshot so staff can see what was reported even if it is edited, and
limits a reporter to 10 reports an hour. None of that is re-implemented in the app, and none of
it could be bypassed from it.

- Reachable from where the content is: a flag on every post that is not the viewer's own, a
  Report button on somebody else's comment, and a button on a member's profile.
- All nine reasons, matched to `reports_reason_valid` by a test. Only the three target types the
  app can actually show (`post`, `comment`, `profile`); `submit_report` also handles `question`,
  `answer`, `reply`, `community`, `message` and `mentor`, which have no screens here.
- **The confirmation promises nothing.** It says a person reads it, the member is not told who
  reported them, and the reporter is not told the outcome. It says plainly that nothing
  automated looks at reports, so there is no instant action, and points to blocking as the thing
  the member can do themselves right now. It also points to emergency services and says Medyra
  is not a crisis service.

### Blocking and muting

Blocking (already present) now asks for confirmation and spells out what it does: no contact
either way, no visibility either way, existing connections and follows removed, and the other
member is not told. Muting is the weaker option -- hides their content from you, changes nothing
else -- and is private to the muter. Neither ever says a block is the reason something failed.

### Account deletion, in the app

Apple requires an app that creates accounts to let people **start deleting theirs from inside the
app**, not only on a website. `/settings/privacy` does that: an insert into `data_requests` with
`kind: "deletion"`, where the grant covers only `(user_id, kind)` so the status and the timing
stay the server's.

The screen states the real process and does not pretend otherwise: the request is recorded, the
account stays as it is for 30 days so the member can change their mind, then an administrator
carries it out, and the profile, posts and comments go with it. It also says that some records
are kept afterwards where the law requires -- such as the fact that a verification decision was
made -- and that those hold no document and no content. A duplicate request is treated as
success, and an existing request is shown with its status.

The web requires a recent sign-in before this step. The app cannot apply that check as reliably,
so it does not claim to; the 30-day window and the administrator step are the real protection,
and both are enforced on the server.

### Everything else on that screen

Notices moderation has sent this member (`member_notices`, read-only, shown in full -- a member
is entitled to read what they were told), the reports they have sent, data export (a POST-only
route, so the app links out), the three policy pages with the note that they are drafts without
legal review, and a contact route for anything needing a person.

---

## 6. Honest-limits wording that changed in this phase

Two screens said "Member verification and automated moderation are not active", which stopped
being true when student verification shipped. Both now say: automated moderation is not active;
only student status at a Quebec institution can be verified, by a person; no professional licence
is verified at all. `SafetyNotice` itself is unchanged -- it carries the web's three statements
word for word, and a test enforces that.

---

## 7. Still not built in the app

Messaging, forums, mentorship, community moderation, creating a community, username changes,
appeals, and push. Each is named on the screen where a member would look for it, with a link to
the website. None is faked, and none has a disabled placeholder pretending to be a feature.
