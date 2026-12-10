# iOS build and TestFlight

How to get the app onto a device and into TestFlight. **Nothing in this document has been
executed.** No iOS build exists, no EAS project is linked, and the app has never been submitted
anywhere. It is the procedure, written so the first attempt does not have to be improvised.

## 1. What is already in place

| Thing | Value | Where |
|---|---|---|
| Bundle identifier | `ca.medyra.app` | `mobile/app.json` |
| Version / build | `0.1.0` / `1` | `mobile/app.json` |
| Scheme | `medyra` | `mobile/app.json` |
| Appearance | `automatic` (light and dark) | `mobile/app.json` |
| Icon, splash | `assets/icon.png`, `assets/splash-icon.png` (light + dark background) | `mobile/assets/` |
| Permission strings | Photo library and camera, both plain-language | `ios.infoPlist` |
| Encryption declaration | `ITSAppUsesNonExemptEncryption: false` | `ios.infoPlist` |
| Build profiles | `development`, `simulator`, `preview`, `production` | `mobile/eas.json` |

## 2. What is missing, and who has to provide it

Three things, none of which can be created from here:

1. **An Expo account and a linked EAS project.** `eas init` writes `extra.eas.projectId` into
   `app.json`. There is no placeholder in the file on purpose -- a made-up id fails at build time
   with a confusing error.
2. **An Apple Developer Program membership** ($99/year), for the team id, signing certificate and
   provisioning profile. EAS can manage the certificate and profile once it can sign in.
3. **The four `EXPO_PUBLIC_*` variables as EAS environment variables**, in the `development`,
   `preview` and `production` environments that `eas.json` points each profile at.

> **Do not paste an Apple ID password, an app-specific password, or an App Store Connect API key
> into a chat window, a commit, or a file in this repository.** Enter them in the EAS CLI's own
> prompts or the Expo dashboard. Nobody should ask you for them anywhere else.

## 3. First-time setup

```powershell
npm install -g eas-cli
```

```powershell
cd mobile; eas login
```

```powershell
cd mobile; eas init
```

Then set the environment variables. Do this three times, once per environment -- all four are
`EXPO_PUBLIC_*`, so visibility is **plain**; they are public by definition:

```powershell
cd mobile; eas env:create --environment development --name EXPO_PUBLIC_SUPABASE_URL --value "https://<ref>.supabase.co" --visibility plain
```

The names are in `mobile/.env.example`. There is no fifth variable. **Never** put
`VERIFICATION_WRITER_KEY`, `TWO_FACTOR_SECRET`, the Supabase secret key, the Resend key or the
database password into an EAS environment a build profile uses -- everything in a bundle is
readable by anyone holding the app.

`preview` and `production` must point at the **development** Supabase project until the
production project is ready and reviewed. `EXPO_PUBLIC_ALLOWED_PROJECT_REF` is the guard that
makes a mistake here fail at startup rather than quietly write to production.

## 4. The profiles

| Profile | Distribution | Channel | What it is for |
|---|---|---|---|
| `development` | internal | `development` | A development client on a registered device; Metro attaches, so you edit and reload |
| `simulator` | internal | `development` | The same, for the iOS Simulator on a Mac -- the cheapest way to run the Maestro flows |
| `preview` | internal | `preview` | A release build for TestFlight internal testers; `autoIncrement` |
| `production` | store | `production` | What goes to review; `autoIncrement` |

`appVersionSource: "remote"` means EAS owns the build number. Do not also bump `buildNumber` by
hand or they fight.

## 5. Builds

A device has to be registered before a `development` or `preview` build will install on it:

```powershell
cd mobile; eas device:create
```

```powershell
cd mobile; eas build --profile development --platform ios
```

```powershell
cd mobile; eas build --profile simulator --platform ios
```

```powershell
cd mobile; eas build --profile preview --platform ios
```

Builds run on EAS's macOS machines, so **this works from Windows.** The free tier queues; a
build takes 10-25 minutes.

## 6. TestFlight

```powershell
cd mobile; eas submit --platform ios --latest
```

The app record has to exist in App Store Connect first (create it there with bundle id
`ca.medyra.app`). After submission, Apple processes the build for 10-30 minutes before it appears
to internal testers.

**Before any external TestFlight group or an App Store submission**, these are not optional:

- A privacy policy and terms that **a lawyer has approved.** `POLICY_VERSION` is
  `2026-11-draft` and every policy page carries a `DraftNotice`. Apple requires a working
  privacy policy URL, and shipping drafts as if they were policy is a real problem, not a
  formality.
- An **App Privacy** questionnaire that matches what the app does: email address, name, photos
  and user content, all linked to identity. There is no tracking and no analytics SDK in the app,
  so answer "no" to tracking -- and keep that true.
- An **account deletion** path, which Apple requires for any app with accounts. Settings links to
  the website's request flow. Confirm that satisfies review, or build it in-app.
- A **demo account** for the reviewer, since nothing is visible without signing in. Use a
  synthetic one, and say in the review notes that the second sign-in step needs an email code.
- The honest-limits copy stays as it is. Do not let a store listing claim verification,
  moderation or encryption the product does not have.

**Do not submit to the App Store automatically.** `eas.json` has no `autoSubmit`, and
`submit.production` is deliberately an empty object -- it needs a person's decision.

## 7. Updates

`expo-updates` is **not** installed, so there is no over-the-air channel yet. The `channel` keys
in `eas.json` are there so adding `eas update` later does not require re-cutting the profiles.
When that happens, read `docs/MOBILE_ARCHITECTURE.md` first: an OTA update must not be able to
change which Supabase project a build talks to.

## 8. Sequence for the first real attempt

1. Expo account, `eas init`, environment variables set for `development`.
2. `--profile simulator` on a Mac. Run the Maestro flows. Fix what they find.
3. `eas device:create`, then `--profile development` on a real iPhone. Do the accessibility and
   dark-mode pass, and the force-quit session check.
4. The cross-platform parity matrix
   ([MOBILE_SUPABASE_INTEGRATION.md](MOBILE_SUPABASE_INTEGRATION.md) §8) with synthetic accounts.
5. Apple Developer membership, App Store Connect record, `--profile preview`, `eas submit`.
6. Internal TestFlight only, until the legal and privacy items in §6 are genuinely done.
