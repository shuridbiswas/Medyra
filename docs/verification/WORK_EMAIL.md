# Work email confirmation

A member whose account uses a personal address (Gmail, Yahoo and the like) can show they also control an address that belongs to an organization. Medyra sends a one-time code to that address; the member types it in. Spec: workflow C in the master verification specification. Page: `/verification/work-email`.

## What it proves, and what it does not

It proves one thing: the member could read mail at that address a moment ago. It does not prove employment, a job, a title, a facility or a licence. A contractor, a former employee or someone with a forwarded mailbox can still read it. The page, the email and the confirmation say so.

- The result is **private**. It is shown only to the member, on this page. It is not on the public profile, the directory or any badge. Showing it more widely is a product decision for the owner (see "Decisions" below).
- No address is stored. The database keeps the domain and keyed digests only.
- Nothing here issues a student credential, a role or an employer badge. Verifying employment or a role (workflows F and G) is separate and not built.

## Which address counts

An address counts only when **all** of these hold:

1. It is a single plain address: no spaces or control characters, no `+` part, a real host.
2. The host is not a personal provider (`gmail.com`, `yahoo.com`, `outlook.com`, ... in `src/features/work-email/rules.ts`) and the local part is not a shared mailbox (`hr`, `info`, `noreply`, ...). These are courtesies that give a clear message; the registry rule below is what really decides.
3. The registry has **confirmed this exact host for work email for the organization the member chose**, speaking for people who work there (not only students or alumni), and the host, the organization and the source behind them are each confirmed and inside their review date. Nothing is inferred from a name or a domain suffix. A look-alike, a subdomain, a different organization's host or a school-email host does not match.
4. Another account has no live confirmation of the same address. One address confirms one account.

A host shared by several organizations (a network) confirms at **network scope** only: it can name the network, never a hospital or site.

If the organization's host is not confirmed, the member is pointed to "My organization is not listed" (the missing-organization route), and a steward adds the host in `/admin/registry` after checking an official source. Until a steward confirms at least one work-email host, **no one can use this page**: the organization list is empty and says why. That is intended.

## How a code works

| Rule | Value |
|---|---|
| Code | 8 digits (the school-email step still uses 6) |
| Valid for | 15 minutes, once |
| Wrong tries | 5 per code, counted even though the answer is "no"; the sixth try is refused even with the right code |
| Cooldown | 1 minute between codes per member |
| Per member | 5 codes an hour |
| Per address | 3 codes an hour across all accounts, so a mailbox cannot be flooded |
| A new code | cancels the previous one |
| Confirmation lasts | 365 days; renewable in the last 30 days |

One member can hold separate confirmations for several organizations.

## How it is protected

- `work_email_start` and `work_email_confirm` need the server-only writer key (`VERIFICATION_WRITER_KEY`, checked by `private.writer_key_ok`) and are given the member's id by the server from the verified session. A member who calls the database directly cannot create a challenge or choose a code they know, because the code digest is made on the server. Nothing in the browser holds the key.
- The two functions run under a per-member advisory lock, so the limits cannot be passed by sending requests at the same moment. The confirm step locks the challenge row, and the one-address and one-per-organization rules are unique indexes, so a race cannot give two accounts the same address.
- The code digest is tied to the member and organization, so a code copied to another account fails. Digests use `VERIFICATION_SECRET` (or `TWO_FACTOR_SECRET`) with a `work-email` purpose label.
- The registry is checked again at the moment of confirming. If the host stopped being confirmed after the code was sent, nothing is saved.
- `work_email_challenges` and `work_email_confirmations` have no client policy or grant. Members read through `my_work_emails()` (own rows only, no address or digest) and remove through `work_email_remove()` (own rows only). Every action writes `verification_audit_log` with ids only.
- The private helper functions are not executable by `anon` or `authenticated`.
- Feature is off, with a plain message, when the writer key, the Supabase anon client or the hashing secret is missing. It never blocks anything else.

## Wording

English and French throughout. No line says verified, trusted or badge about the result. A test checks that, and a test checks that every refusal the database can raise has wording in both languages.

## Not done, and decisions for the owner

- **Visibility.** The result is private. If members should be able to show "work email confirmed" on a profile, that needs an explicit design: it must not read as proof of employment and must not name a facility from a shared host.
- **Registry content.** Which organizations and hosts to confirm is a steward's job against official sources (`blockers.md` B-REG-01 to B-REG-04). No host is confirmed by this change.
- **Mail outbox.** The code is sent directly through `sendToAddress`, like the school-email step; the specification's outbox and delivery-failure records come with the jobs work. A failed send leaves the member to retry after the cooldown.
- **Purge.** `private.purge_work_email_challenges()` removes used and expired challenges; it is not scheduled yet (the jobs work will run it hourly).
- **Expired and removed rows** stay for the member's own history; there is no retention schedule yet.
- **Domain retirement.** When a host stops being confirmed, existing confirmations show "Needs a new check"; they are not deleted.
- **Hardening branch.** The separate hardening work replaces the shared hashing secret with purpose keys and may rename the writer key; this feature should adopt that when it merges.
- **Tested against** the database test harness (PGlite) and component tests only. Not tested against a hosted Supabase project, real Resend delivery, or real concurrency (PGlite has one connection).

## Tests

`supabase/tests/work-email.test.ts` (database: rules, registry matching, limits, confirm, renewal, reads, removal, grants), `src/features/work-email/*.test.*` (rules, digests, wording, actions, components).
