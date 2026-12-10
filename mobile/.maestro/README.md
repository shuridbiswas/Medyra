# Maestro flows

Five flows covering the paths a member actually takes. **None of these has been run**: Maestro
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

## What is not covered

- The emailed second sign-in step. A flow cannot read the member's inbox, so `02-second-step`
  stops at the code screen and checks that it is reached and that it refuses a wrong code.
- Verification. There is no self-service path to an approved credential, by design.
- Push notifications. Not built.
