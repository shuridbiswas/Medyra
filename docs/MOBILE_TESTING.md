# Mobile testing

What is tested, what passed, and -- the part that matters -- what was **not** run.

## 1. Honest status

| Check | Ran | Result |
|---|---|---|
| `npm run typecheck` in `mobile/` | Yes | Clean, strict + `noUncheckedIndexedAccess` |
| `npm test` in `mobile/` (Jest) | Yes | 110 tests, 7 suites, all pass |
| Web app `npm run lint` / `typecheck` / `test` / `build` | Yes | See the PR; `mobile/` is excluded from the web typecheck |
| Expo Go on a physical iPhone | Yes, earlier in this work | The app loads, signs in and renders the feed |
| `npx expo-doctor` | Yes | See §6 |
| **An iOS build (EAS or Xcode)** | **No** | No Apple Developer account connected; Windows cannot build locally |
| **The iOS Simulator** | **No** | Windows has none |
| **Maestro end-to-end flows** | **No** | Written in `mobile/.maestro/`; need a Mac or a device |
| **The second sign-in step end to end** | **No** | Needs `TWO_FACTOR_SECRET` + Resend on the target deployment and a real inbox |
| **SecureStore surviving a force-quit** | **No** | Needs a device session that was not driven from Metro |
| **Cross-platform parity matrix** | **No** | Procedure in [MOBILE_SUPABASE_INTEGRATION.md](MOBILE_SUPABASE_INTEGRATION.md) §8 |
| **Dynamic Type at the largest size, VoiceOver** | **No** | Needs a device pass |
| **Dark mode on a real screen** | **No** | Contrast is computed and tested; it has not been looked at |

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

## 3. What the 110 tests cover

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

### `src/features/notifications/notifications.test.ts` -- 9 tests

The sentence for every notification type, built on the device because the rows carry no text. An
anonymous forum notification must never reach for a name. An unknown type gets a generic
sentence, never a raw `snake_case` value. And where each one navigates, including that it goes
nowhere rather than to a broken link.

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

Five flows in `mobile/.maestro/`, written against the accessibility labels the screens really
use. **None has been run.**

| Flow | Covers |
|---|---|
| `01-sign-in.yaml` | Existing member signs in and reaches the feed or the code screen |
| `02-second-step.yaml` | A wrong code is refused and does not fall through to the feed |
| `03-post-and-delete.yaml` | Write a post, see it, confirm the delete, see it go |
| `04-profile-edit.yaml` | Change a headline, see it on the profile, put it back |
| `05-signed-out-gates.yaml` | A cleared launch shows welcome and nothing behind it |

They need a Mac or a connected device, a development build or Expo Go, and **synthetic**
accounts: `npm run seed:dev` from the repository root, passwords in the git-ignored
`scripts/.seed-output/accounts.json`, credentials in the git-ignored `mobile/.maestro/.env`.
Never a real member's account, and never the production project.

`mobile/.maestro/README.md` has the commands.

## 6. Diagnostics

`npx expo-doctor` -- run it after any dependency change.

`npm audit` in `mobile/` reports **3 moderate** advisories, all for a transitive `minimatch`
inside `@expo/fingerprint` and `expo` itself. The only "fix" npm offers downgrades Expo to
SDK 52, which is not a fix. Not actionable here; it clears when Expo bumps the dependency.

## 7. When you do get a Mac or an Apple account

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
