# Mobile testing

What is tested, what passed, and -- the part that matters -- what was **not** run.

## 1. Honest status

| Check | Ran | Result |
|---|---|---|
| `npm run typecheck` in `mobile/` | Yes | Clean, strict + `noUncheckedIndexedAccess` |
| `npm test` in `mobile/` (Jest) | Yes | 214 tests, 13 suites, all pass |
| Web app `npm run lint` / `typecheck` / `test` / `build` | Yes | See the PR; `mobile/` is excluded from the web typecheck |
| Expo Go on a physical iPhone | Yes, earlier in this work | The app loads, signs in and renders the feed |
| The web target (`expo start --web`), signed in, every screen | Yes | Found the `blocks` / `member_blocks` bug below. Not iOS: see §8 |
| `npx expo-doctor` | Yes | See §6 |
| **An iOS build (EAS or Xcode)** | **No** | No Apple Developer account connected; Windows cannot build locally |
| **The iOS Simulator** | **No** | Windows has none |
| **Maestro end-to-end flows** | **No** | Eleven flows written in `mobile/.maestro/`; need a Mac or a device |
| **The second sign-in step end to end** | **No** | Needs `TWO_FACTOR_SECRET` + Resend on the target deployment and a real inbox |
| **SecureStore surviving a force-quit** | **No** | Needs a device session that was not driven from Metro |
| **Cross-platform parity matrix** | **No** | Procedure in [MOBILE_SUPABASE_INTEGRATION.md](MOBILE_SUPABASE_INTEGRATION.md) §8 |
| **Dynamic Type at the largest size, VoiceOver** | **No** | Needs a device pass |
| **Dark mode on a real screen** | **No** | Contrast is computed and tested; it has not been looked at |
| **An evidence upload to the verification bucket** | **No** | Needs a device and a real file; the policy path is read from the migration, not exercised |
| **Submitting a verification request** | **No** | Would put a real request in a reviewer's queue on the dev project |
| **Joining a community, sending a report, requesting deletion** | **No** | Same reason: each creates a real row a person then handles |
| **Push notifications** | **No** | Not built. There is no server endpoint to register a device token with, and no sender |

**A passing TypeScript build does not prove the iOS application works.** The rows marked No are
the honest limit of what this work established.

## 2. Running the tests

```powershell
cd mobile; npm test
```

```powershell
cd mobile; npm run typecheck
```

Jest uses the `jest-expo` preset. `mobile/src/test/setup.ts` mocks the native modules that
cannot run under Node (`expo-haptics`, `expo-secure-store`, `expo-font`, `expo-symbols`,
`expo-image`, `expo-image-picker`, AsyncStorage) and **sets no credential at all**, so a test
that reaches for one fails loudly instead of quietly using a developer's key. Nothing in the
suite touches the network.

## 3. What the 214 tests cover

### `src/lib/image.test.ts` -- 10 tests

Type sniffing from real file headers, including the cases that matter: a PDF renamed `.jpg` is
refused, a GIF is refused (not in the buckets' allow-list), and a `RIFF….WAVE` audio file is not
mistaken for a WebP. Size limits are checked before anything is uploaded. The hand-written base64
decoder (Hermes has no `atob`) round-trips against Node's encoder at every padding length and
tolerates wrapped whitespace -- **that last test failed when written and the decoder was fixed.**

### `src/features/feed/feed-policy.test.ts` -- 7 tests

The seven categories in the web app's exact order and the 3000/1000 character limits, because
both are SQL CHECK constraints. Cursor construction. And the refusal sentences: `42501` and
`23503` must produce the *identical* message, with no mention of blocking, suspension or
permissions, and no database code -- otherwise the app confirms that someone blocked you.

### `src/features/onboarding/onboarding.test.ts` -- 19 tests

Every member type, field, career stage and purpose value pinned, since each is a CHECK
constraint. Then a **parity check that reads `src/features/onboarding/options.ts` from the web
app as text** and fails if a value the mobile app offers has disappeared from it -- the guard
against the copies in `mobile/` drifting. Also: the list asks for no country, city or location
(by design); the old product name stays reserved; the wizard refuses an empty step, enforces
1-5 fields, and accepts and rejects the username shapes the DB constraint does.

### `src/features/notifications/notifications.test.ts` -- 12 tests

The sentence for every notification type, **cross-checked against the `notifications_type_valid`
CHECK constraint in the migration**, so a type added in SQL cannot quietly fall through to the
generic sentence -- **that check found `message_request` had no sentence.** The rows carry no
text, so no sentence may contain a quotation mark; an anonymous forum notification must say
"Someone" and never reach for a name. And where each one navigates, including returning null
rather than guessing for messaging, the forum and mentorship, which have no screens here.

### `src/features/student-verification/verification.test.ts` -- 34 tests

The four things about verification that must not drift.

**The status machine**, checked line by line against the web's `machine.ts`, which itself mirrors
`private.can_transition` in SQL: the eleven statuses in order, every transition, nothing leaving
a finished status, `APPROVED` deliberately *not* finished (it expires and can be revoked), and --
the one that matters most -- **no status a member can reach ever transitions to `APPROVED`**.
Approval happens only inside `approve_verification`, which no client can call.

**The byte inspection**: a PDF, JPEG or PNG identified by its own header *and* trailer; a GIF
refused however it is declared; a JPEG declared as a PDF refused outright rather than silently
corrected; a truncated file of each type refused; a PDF carrying `/JavaScript` refused, and
`/JSONData` not mistaken for `/JS`. A pasted reference must be https or a plain share number --
`javascript:`, `http:` and `file:` are refused, because a reviewer will look at it.

**The wording**, in both languages: all ten "Before you send anything" statements present and
substantial, the ones that have to be there (no SIN, nothing approved automatically, a person
checks it, other members never see your document, you can withdraw, it is not a licence), and
`{days}` left as a placeholder in exactly one of them and in the consent text -- **the retention
period is read from `verification_policy`, never hardcoded.** Also: nothing anywhere claims a
licence, a right to practise, AI, or instant approval, and the intro says verification is
optional.

**The school-email step** is unavailable from the app whether or not the institution has a
confirmed domain, because the challenge needs `VERIFICATION_SECRET`; the test pins that, and
that the help text still says email ownership never verifies enrolment by itself.

### `src/features/network/network.test.ts` -- 7 tests

The directory groups against the web's `options.ts` and against the real member types, with no
type in two groups -- a wrong value returns an empty list rather than failing, which is the kind
of bug nobody notices. And the mentorship filter labels may not contain "verified", "qualified",
"approved", "certified" or "licensed": both flags are ticked by the member themselves.

### `src/features/communities/communities.test.ts` -- 6 tests

The kinds against `communities_kind_valid` in the migration and against the web's list. Then the
visibility wording, which is a promise: the private hint must say posts, the member list and
moderator approval, *and* that the name, description and rules are listed -- nobody should think
a private community is hidden.

### `src/features/safety/safety.test.ts` -- 8 tests

Report reasons against the web's list and against `reports_reason_valid`, including the four this
product specifically needs (patient privacy, someone at risk, medical misinformation,
impersonation). Target types against the `p_target_type` branches in `submit_report`, and limited
to the three the app can actually show. Notice kinds against `member_notices_kind_valid`. A value
this app invents is refused at insert time, and a refused report at the moment somebody is being
harassed is the worst possible failure.

### `src/features/saved/saved.test.ts` -- 4 tests

Saving is private, and the guarantee lives in the grants: every `saved_items` policy constrains
`user_id` to the caller, there is **no update grant** (so a save cannot be moved to another
member or item), and the app writes only an item type the CHECK constraint allows.

### `src/theme/theme.test.ts` -- 49 tests

Real WCAG ratios for every pair the app draws, in both palettes: text ≥ 4.5:1, control
boundaries ≥ 3:1, hairlines visible. Plus: no palette value may be written as `oklch()` or
`hsl()` (React Native cannot parse either), the maroon ramp darkens monotonically, and `MIN_TAP`
is at least 44.

**This suite found two real bugs.** Drawing brand-coloured text in `primary` fails at 3.70:1 in
dark mode (hence the separate `accent` token), and text inputs were outlined with a 1.26:1
hairline (hence `borderStrong`).

### `src/components/components.test.tsx` -- 12 tests

`VerificationChip` says "Not Verified" for a null badge *and* for a badge that came back with an
empty credential list, and "Verified" only when a credential is actually present. `SafetyNotice`
still carries all three required statements word for word -- it fails if someone tidies a line
away. A busy `Button` keeps its accessible name (**this test found that it lost it**, since the
label is replaced by a spinner). `TextField` labels its input and surfaces errors and counters.

### `src/components/relative-time.test.ts` -- 4 tests

Each unit boundary, the switch to a date after a week, an unparseable timestamp giving `""`
rather than `NaN`, and a phone whose clock is behind the server not showing a negative age.

## 4. What the tests deliberately do not do

- **No Supabase doubles.** The web app has `src/test/{mocks,db-mock}.ts`; recreating that here
  would test the double, not the policies. The policies are tested where they live, in
  `supabase/tests/*.test.ts` against PGlite, and those tests cover every table the app touches.
  Re-run them from the repository root after any migration.
- **No screen snapshots.** A snapshot of a screen breaks on every layout tweak and catches
  nothing. The component tests assert the behaviour that must not change: the badge's two states,
  the safety statements, the accessible names.
- **No network tests.** Those are the parity matrix, and they need a live project.

## 5. The Maestro flows

Eleven flows in `mobile/.maestro/`, written against the accessibility labels the screens really
use. Every one parses as YAML. **None has been run**, so none of the screenshots they would write
to `.maestro/artifacts/` exists.

| Flow | Covers |
|---|---|
| `01-sign-in.yaml` | Existing member signs in and reaches the feed or the code screen |
| `02-second-step.yaml` | A wrong code is refused and does not fall through to the feed |
| `03-post-and-delete.yaml` | Write a post, see it, confirm the delete, see it go |
| `04-profile-edit.yaml` | Change a headline, see it on the profile, put it back |
| `05-signed-out-gates.yaml` | A cleared launch shows welcome and nothing behind it |
| `06-verification.yaml` | The verification entry, "Not Verified", and starting a request |
| `07-network-and-saved.yaml` | Directory filters, the self-reported warning, both request directions, saving |
| `08-communities.yaml` | Discovery, the kind filter, the honest moderation lines |
| `09-report-and-block.yaml` | Report reachable from a post, the full reasons list, profile safety actions |
| `10-account-deletion.yaml` | Deletion is findable in the app and describes the real 30-day process |
| `11-notifications.yaml` | The inbox, unread filtering, the line saying push is not set up |

**Four of them stop before the last tap on purpose.** `06` does not submit a verification
request, `08` does not join, `09` does not send a report or confirm a block, and `10` does not
request deletion. Each of those creates a real row on a shared development project that a person
then has to deal with -- and in `10`'s case, cancelling needs staff. Everything up to that point
is what breaks quietly.

They need a Mac or a connected device, a development build or Expo Go, and **synthetic**
accounts: `npm run seed:dev` from the repository root, passwords in the git-ignored
`scripts/.seed-output/accounts.json`, credentials in the git-ignored `mobile/.maestro/.env`.
Never a real member's account, and never the production project.

`mobile/.maestro/README.md` has the commands and the full table of what each flow skips.

### `src/features/schema-names.test.ts` -- 41 tests

Every table and function name the app passes to `.from()` and `.rpc()` must exist in the
migrations, read as text. It was written after a walk through the running app found
`.from("blocks")` where the table is `member_blocks`: the other suites mock Supabase, so the
wrong name passed them; TypeScript has no schema to check against; and PostgREST answers an
unknown table with a 404 that the call site swallowed into an empty list. The directory's
blocked-member filter therefore did nothing, and blocking from a profile always failed.

It proves a name resolves to something that exists. It cannot prove a column, a policy or a
grant is right.

## 6. Diagnostics

`npx expo-doctor` -- run it after any dependency change.

`npm audit` in `mobile/` reports **20 moderate** advisories, every one a transitive `minimatch`
or `glob` inside Jest, `@expo/fingerprint` and `expo` itself. It read 3 before Reanimated and
`babel-preset-expo` were added as direct dependencies; nothing new was introduced, the same
tree is simply visible to `npm audit` now. None is runtime code. The only "fix" npm offers
downgrades Expo to SDK 52, which is not a fix. Not actionable here; it clears when Expo bumps
the dependency.

## 7. The web target, and what it is worth

`npx expo start --web` renders every screen, including the tab bar, in a browser on Windows. It
is the only way to see the app without an iPhone, and it is worth real signal: a full walk
through it is what found the `blocks` / `member_blocks` bug, by reading the network log rather
than the screen.

**It is not iOS and does not count as a device test.** The keychain, the document and photo
pickers, haptics, the native tab bar's behaviour (it renders at the top on web, not the bottom),
safe-area insets, Dynamic Type and VoiceOver are approximated or absent. Nothing here moves a row
in §1 from No to Yes.

One thing it does not catch by itself: a wrong table or function name fails at the network layer
and most call sites swallow it. Read the failed requests, not just the screen --
`performance.getEntriesByType('resource').filter(e => e.responseStatus >= 400)` in the console is
enough.

## 8. When you do get a Mac or an Apple account

In this order:

1. `npx expo-doctor`, then `eas build --profile simulator --platform ios` and run the flows in
   the simulator. This is the cheapest real signal.
2. The accessibility pass: VoiceOver through sign-in, onboarding and the feed; Dynamic Type at
   the largest accessibility size; dark mode looked at rather than computed.
3. Kill the app from the app switcher and reopen it -- the session must survive.
4. The cross-platform parity matrix with two synthetic accounts.
5. The second sign-in step against a deployment that has `TWO_FACTOR_SECRET` and Resend set,
   including the rate limits (a sixth code in an hour must be refused).
6. Then `--profile preview` for TestFlight. See
   [IOS_BUILD_AND_TESTFLIGHT.md](IOS_BUILD_AND_TESTFLIGHT.md).
