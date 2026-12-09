# AI document check (test documents only)

Status: **built and tested with a simulated model reply. It has not been run against the real API.** Do not use it on real students' documents.

## What it does

The assigned reviewer of a request clicks **Run AI check** on an inspected file. The file is sent to a Claude model (`claude-opus-5-5`), which reports the document type, language, issuer, enrolment status, term dates, program and any visible problems from a fixed list. Medyra compares the names, school and program itself and shows a suggestion: **Looks fine**, **Needs a closer look** or **Doesn't qualify**.

The reviewer then records their own finding about authenticity, may copy the result into the checklist, and approves or rejects as before. The AI check adds no way to approve. Its saved finding is copied to the evidence item, where approval of a program credential reads it.

## What it does not do

- It cannot tell whether a document is genuine, and does not reliably detect forged or generated images.
- It never approves, rejects or changes a request.
- It stores no name and no document text: only `document_program_analysis` fields and fixed concern codes.
- The member's name is not sent as part of the request (the document itself of course contains one).

## Safeguards

| Safeguard | Where |
|---|---|
| Off unless the key, the writer key and the test list are all set | `documents/ai-config.ts` |
| Off when `NEXT_PUBLIC_APP_ENV=production` | `documents/ai-config.ts` |
| Only files of usernames in `DOCUMENT_AI_TEST_USERNAMES`; checked before the file is downloaded | `runDocumentCheck` |
| Administrator with confirmed sign-in, assigned to the request, not their own | `runDocumentCheck` |
| File passed inspection (and antivirus when required) | `runDocumentCheck` |
| Fixed API host; SDK logging off; Sentry AI input and output recording off | `documents/ai-reader.ts`, `lib/monitoring/config.ts` |
| 20 checks an hour per reviewer (only enforced when Upstash is configured) | `lib/rate-limit.ts` |

## Setup (development only)

1. Create an API key in the Claude Console and put it in `.env.local` as `DOCUMENT_AI_API_KEY`.
2. Set `VERIFICATION_WRITER_KEY` to a long random value and store only its SHA-256 in `verification_writer_keys`. This prints both lines:

   ```
   node -e 'const c=require("crypto"),k=c.randomBytes(32).toString("hex");console.log("VERIFICATION_WRITER_KEY="+k);console.log("hash to store: "+c.createHash("sha256").update(k).digest("hex"))'
   ```

   ```sql
   insert into public.verification_writer_keys (key_hash, label) values ('<hash to store>', 'dev');
   ```
3. Set `DOCUMENT_AI_TEST_USERNAMES` to the usernames of fictional test members.
4. Restart the dev server. Migration `20261109000001` must be applied.

## "Could not connect to the AI service"

Security software that inspects HTTPS traffic (CrowdStrike and similar) re-signs the connection with a certificate that Node does not trust on its own (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). On a development machine, Node can be told to use the operating system's certificates: set `NODE_USE_SYSTEM_CA=1` (or pass `--use-system-ca`) before the server starts; `.env.local` is read too late for this. Never turn certificate checking off. Whoever runs the inspection can read what is sent, including the API key and the document.

## Before any real document

- Consent for AI analysis, separate from the verification consent, with a human-only path.
- Quebec Law 25 privacy impact assessment (the file leaves Quebec); counsel review; privacy page updated.
- Provider terms checked: location, retention, no training on member data, data processing agreement.
- An audit entry for each file sent (today only the analysis row records that a check ran).
