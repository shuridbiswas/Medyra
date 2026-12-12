# Maestro flows

Eleven flows covering the paths a member actually takes. **None of these has been run**: Maestro
drives a simulator or a connected device, and this app was developed on Windows, which cannot
run an iOS simulator. They are written against the accessibility labels the screens really use,
so they should run as-is on a Mac or in EAS Build's test phase, but treat them as unverified
until someone reports a green run.

## Running them

```sh
# once, on the machine with the device
curl -fsSL https://get.maestro.mobile.dev | bash

# a development build or Expo Go must be installed and the app open
maestro test .maestro/01-sign-in.yaml
maestro test .maestro                     # the whole suite
```

## Test accounts

Every flow needs a **synthetic** account on the development project, never a real member's.
`npm run seed:dev` in the repository root creates them; the passwords land in the git-ignored
`scripts/.seed-output/accounts.json`. Put the one you want to use in `.maestro/.env`:

```sh
MAESTRO_EMAIL=...
MAESTRO_PASSWORD=...
MAESTRO_SECOND_EMAIL=...        # a different member, for the block and connect flows
```

`.maestro/.env` is git-ignored. Do not put a password in a flow file, and do not run these
against the production project -- `EXPO_PUBLIC_ALLOWED_PROJECT_REF` should refuse to start if a
build is ever pointed there, and these flows are not a reason to change that.

## The flows

| Flow | What it covers |
| --- | --- |
| `01-sign-in` | Password, then either the feed or the emailed-code screen. The others start by running this one. |
| `02-second-step` | Reaching the code screen and having a wrong code refused. |
| `03-post-and-delete` | Writing a post, seeing it in the feed, deleting it. |
| `04-profile-edit` | Editing the owner-only fields and seeing them on the profile. |
| `05-signed-out-gates` | Every private route redirects when signed out. |
| `06-verification` | The verification entry, the "Not Verified" chip, and the start of a request. |
| `07-network-and-saved` | Directory filters, the self-reported mentorship warning, both request directions, saving a post. |
| `08-communities` | Discovery, the kind filter, and the honest lines about moderation and the website. |
| `09-report-and-block` | Report reachable from a post, the full reasons list, and the safety actions on a profile. |
| `10-account-deletion` | Deletion is findable inside the app and describes the real 30-day process. |
| `11-notifications` | The inbox, unread filtering, and the line saying push is not set up. |

## Where each one deliberately stops

Several flows stop short of the last tap, and that is not an oversight. They run against a shared
development project, and these actions create real rows that a person then has to deal with:

- **`06-verification`** does not submit. Submitting records consent and puts a request in a
  reviewer's queue.
- **`08-communities`** does not join. A join is a real membership row.
- **`09-report-and-block`** does not send the report or confirm the block. A report goes to the
  safety queue; a block deletes connections and follows.
- **`10-account-deletion`** does not request deletion. Cancelling a request needs staff.

Everything up to that point is what breaks quietly, and that is what these check.

## What is not covered

- The emailed second sign-in step. A flow cannot read the member's inbox, so `02-second-step`
  stops at the code screen and checks that it is reached and that it refuses a wrong code.
- An approved verification credential. There is no self-service path to one, by design: a person
  reviews the evidence and only `approve_verification` issues a badge.
- Uploading an evidence file. The document picker is a system sheet whose contents depend on the
  device's own files, so there is nothing stable for a flow to tap.
- Moderating a community, the forum, messaging and mentorship. Not built in the app.
- Push notifications. Not built.
- Screenshots: the flows write to `.maestro/artifacts/`, which is git-ignored. Nothing in this
  directory has been produced yet.
