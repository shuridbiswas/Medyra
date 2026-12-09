# Verification registry

What Medyra may name when it talks about a school, an employer, a hospital or a professional authority, and where each fact came from. Migrations `20261120000001_verification_registry.sql` and `20261120000002_missing_organization.sql`; code in `src/features/registry/`; admin screen `/admin/registry`; member screen `/verification/organization`. Specification references: section 3 (coverage and source registry), 5.4 (relational model), workflow U (missing organization), section 9 (migration), T03 in section 12.

The registry is a list of records that a person looked at an official source (or has not yet). It is not a claim about anyone who studies or works at an organization, it grants no badge, and nothing in it says an institution has an integration with Medyra. No entry is confirmed by a migration.

## Status words

| Status | Meaning | Usable? |
| --- | --- | --- |
| `unconfirmed` | Listed, nobody has checked it against an official source. | No. Members cannot read it. It matches nothing. |
| `confirmed` | A named reviewer checked it against a confirmed source on a date, and set the next review date. | Yes, until the review date passes. |
| `inactive` | Retired (misuse, a change, a mistake, a closure). Final: a new entry is added instead. | No, at once. |

A confirmed entry whose review date has passed is **treated as unconfirmed everywhere it is used**. Nothing flips its status in the background; the stewardship list shows it as overdue. Default review interval is 180 days (specification 3.5), settable between 30 and 365 when confirming or renewing.

A host is only as current as the chain behind it: host, organization and source must each be `confirmed` and inside their review date.

## Tables

| Table | Holds | Notes |
| --- | --- | --- |
| `registry_sources` | publisher, public URL, the one fact it supports, readiness (`DISCOVERED` ... `LIVE_VALIDATED`, `MANUAL_ONLY`, `PERMISSION_REQUIRED`, `UNAVAILABLE`, `RETIRED`), read-on date, checked by, checked at, review due | URL must be https, no whitespace, no fragment, no credentials, no token-looking query. |
| `verification_organizations` | kind, name, official EN/FR names, aliases, parent, municipality, official URL, untrusted `suggested_url`, external id, link to `academic_institutions`, status, source, reviewer, review dates, steward note | 12 kinds (university, cegep, college, vocational_centre, healthcare_network, healthcare_establishment, clinic_or_pharmacy, research_organization, community_organization, staffing_agency, employer, professional_authority). A confirmed entry needs both official names, a source and a review date. Parent chains cannot loop. |
| `organization_sites` | campus or facility of an organization | A site never identifies an employer by itself. |
| `organization_domains` | one host, purpose (`school_email`/`work_email`), populations the host may speak for, shared flag, status, source, review dates | Stored in one spelling only (see below). A confirmed row needs at least one population. |
| `organization_requests` | a member's "not listed" suggestion | See "Missing organization". |
| `institution_verification_methods.source_id` | the source that documents a method | Added column; see "Stale sources". |

Every `academic_institutions` row is mirrored in `verification_organizations` (`academic_institution_id`), as `unconfirmed`, by the migration and by a trigger for schools added later. The student flow still reads `academic_institutions`; nothing about its behaviour changed.

## Who can do what

There is no client write grant on any registry table, an administrator included. Every change is a `security definer` function that starts with `private.require_reviewer()` (administrator, plus the authenticator-app rule when that switch is on), writes `verification_audit_log` in the same transaction (ids and decisions only, never names or website text), and names a row in every `update`.

- Members read confirmed organizations and sites, public columns only (no review dates, reviewer ids, notes or suggestions), and only if they are members (onboarded, not suspended). Sources and hosts are readable by no client.
- Staff read through `registry_admin_*` functions and `registry_stewardship_due()`.
- Matching: `registry_domain_allows(host, purpose, organization, population?)`, `registry_address_allows(address, ...)` and `registry_domain_lookup(host, purpose)`. They answer `false` / no rows for non-members.

Reviewer functions: `registry_add_source`, `registry_add_organization`, `registry_edit_organization` (editing a confirmed entry sends it back to unconfirmed), `registry_add_site`, `registry_add_domain`, `registry_set_domain_shared`, `registry_review` (confirm / renew / deactivate for a source, organization, site or domain), `registry_link_method_source`, and for suggestions `registry_admin_requests` and `resolve_organization_request`.

`registry_review` rules: confirming an organization needs both official names; everything except a source needs a confirmed source that is itself inside its review date; a site or host needs a confirmed, current organization; a host needs populations; a deactivation takes effect immediately.

## Hosts: exact match, nothing inferred

`private.normalize_hostname` accepts printable ASCII only (checked **before** lower-casing: the Kelvin sign lower-cases to ASCII `k`), dot-separated labels, a letters-only final label, any case. It returns null, and null never matches, for: a trailing or leading dot, a port, a path, a wildcard, an IP address, whitespace, control characters, any non-ASCII character. International names are stored as punycode (`xn--`), which is a different host from the one it imitates.

Matching is exact. `mail.school.example` is not `school.example`; each host is listed on its own with its own populations (so a university that documents `mail.`, bare and `affiliate.` mailboxes for different populations is three rows). A host confirmed for one organization never matches another. A host confirmed for school email does not match work email. An address with more or fewer than one `@`, a quoted local part, whitespace or a NUL never yields a host (`private.email_host`).

One confirmed owner per host and purpose, unless both rows are marked **shared** on purpose (a network host). A shared host can name a network but never a facility or an employer on its own; `registry_domain_lookup` returns `is_shared` so callers can refuse to treat it as more. The rule is enforced by a unique index and a trigger, so a direct write cannot create two owners.

Nothing is inferred from a website, a name, an MX record or a `.edu`-style rule. A member's suggested website is stored in `suggested_url`, shown to staff as text (never a link), and never used for a host, a link or a claim.

The TypeScript twin is `src/features/registry/hostname.ts`. Both sides run the same table of look-alikes (`spoof-cases.ts`: prefix and suffix tricks, subdomains, trailing dots, wildcards, ports, Cyrillic and fullwidth letters, the Kelvin sign, ideographic full stops, zero-width characters, punycode, IP addresses, extra `@`, quoted local parts) and a parity test fails if they disagree. PostgreSQL text cannot hold a NUL byte, so those cases are skipped on the database side and covered in TypeScript.

## Stale sources fail closed

`institution_verification_methods.source_id` links a method to the confirmed source that documents it (`registry_link_method_source`, which accepts only a confirmed, current source). A trigger on `student_verification_requests` (`private.require_fresh_method_source`) refuses a **new** request whose method has a linked source that is overdue, unconfirmed or retired: "That verification method is not available for this institution right now. Its source is waiting for a review." It is a trigger, not a change to `start_student_verification`, so it holds however a request is created, and it does not touch requests that are already open.

- `OFFICIAL_ATTESTATION_REVIEW` is exempt. It names no institutional procedure (a reviewer validates whatever official document the member gets), and specification 3.2 says every organization keeps a manual route. A stale source on that route is reported in the stewardship list but does not close it.
- Methods with no linked source behave as before. They are listed as `no_source` in the stewardship list until a steward links one. The migration links none, because linking asserts a review that nobody has done.
- Once linked, the link moves only through the function (a trigger refuses a direct update), so it cannot be dropped to escape a review date.
- The member picker still shows a closed method; the member gets the sentence above when they try. Hiding it in the picker needs a change to `student-verification/queries.ts` and `machine.ts` (not part of this task).

Stewardship list (`registry_stewardship_due`, `/admin/registry?tab=due`): every confirmed source, organization, site and host past its review date; methods held shut by an overdue source; methods that cite a page but have no link; and, on request, entries nobody has confirmed. Each overdue row has Renew and Retire; each method row has a Link control.

## Missing organization (workflow U)

`/verification/organization` (English or French with `?lang=fr`), linked from the student verification page. A member whose school, employer or authority is not listed gives a **name, a kind and an optional public https website**. There is no document upload, address, note or other free text, so the form cannot be used to hand Medyra personal details (a test checks the table's columns). Names with `@`, `<`, `>`, a link or control characters are refused; so are websites with credentials, a fragment, whitespace or a token-looking query.

- Limits (spam guards, not moderation): 3 suggestions per member per rolling day, 5 waiting at once, 500 waiting in the whole queue, and an identical open suggestion (same member, name ignoring case, accents and spacing, and kind) is refused.
- The suggestion issues no claim, authorizes no host and changes no registry entry. The member sees its status and, if declined, a reason from a fixed list; never who resolved it.
- A reviewer resolves it at `/admin/registry?tab=requests`: **create** (a new entry, `unconfirmed`, not visible to members until confirmed), **merge** with an existing entry, or **decline** with a reason (`cannot_identify`, `out_of_scope`, `duplicate_request`, `unsuitable_content`, `other`). "Apply to every open suggestion with this name" settles repeats together. A reviewer cannot resolve their own suggestion. Each step writes an audit row (ids, kind and reason only).
- Members read only their own rows and only these columns: id, name, kind, website, status, decline reason, dates. Reviewer, resolution and the comparison key are not granted.
- No notification is sent on resolution; the member sees the status on the page.

## What is seeded (all `unconfirmed`)

- The 23 schools of the student flow (mirrored from `academic_institutions`).
- Three public CEGEPs the specification names that the student flow lacks (`André-Laurendeau`, `Gérald-Godin`, `Marie-Victorin`), under their short names from the specification's inventory. They are **not** added to `academic_institutions`, so members cannot pick them as schools yet.
- CHUM, CHU Sainte-Justine, Institut de cardiologie de Montréal and Institut national de psychiatrie légale Philippe-Pinel (names from `src/features/onboarding/institutions.ts`, which records an official-page check on 2026-12-07), and `CUSM` (alias `MUHC`) under the abbreviation the specification gives. Kind `healthcare_establishment` means only that Medyra knows the name; which legal employer, network or site it stands for is not established.
- The three authorities the specification names (Ordre des infirmières et infirmiers du Québec, Collège des médecins du Québec, Ordre des diététistes-nutritionnistes du Québec), by the full legal names given there, each pointing at its lookup source.
- Ten sources from the specification, all `DISCOVERED` or `MANUAL_ONLY`, read on 2026-12-08 by the specification author, none confirmed.
- Four candidate hosts the specification documents (`umontreal.ca`, `mail.mcgill.ca`, `mcgill.ca`, `affiliate.mcgill.ca`), `unconfirmed` with no population chosen. They match nothing.

Not seeded because the specification and repository do not give the facts: the five Montréal health organizations' legal names, the remaining professional orders, the other CEGEPs' and colleges' official names, vocational centres, any English names for the hospitals, and any other host. See `blockers.md` (B-REG-01 to B-REG-06). Nothing was invented to fill them.

## Steward procedure: confirming a host

1. Add the source (publisher, public page, the one fact it supports). Confirm it (`Sources` tab): this records you and the date, and sets its review date.
2. Add or open the organization. Fill the official English and French names and aliases; confirm it citing the source.
3. Add the host (lower case, ASCII or punycode), choose the purpose and tick only the populations the source documents. Confirm it citing the source.
4. If another organization already holds the host, mark both as shared first; otherwise the confirmation is refused.
5. On confirmed misuse or a change, **Retire** the entry: it stops matching at once.

## Tests

- `supabase/tests/registry.test.ts` (PGlite, 55 tests): seeds are unconfirmed and carry no confirmed host; members cannot read unconfirmed entries or private columns; no role has a write grant on any registry table; every reviewer function refuses members and signed-out visitors, and asks for the authenticator app when that rule is on; the confirm, renew and retire rules; look-alike hosts and addresses, subdomains, shared hosts, population and purpose mix-ups, one organization's host against another; SQL and TypeScript normalization agree; each of host, organization and source going stale closes matching; a stale source closes a method for new requests while leaving open requests, the attestation route and unlinked methods alone; the whole missing-organization flow including limits, visibility, merge, decline reasons, repeat handling and the audit trail.
- `src/features/registry/*.test.*`: normalization and the look-alike table, option lists matching the SQL constraints, EN/FR parity and the no-"verified" wording rule, the actions' argument shapes and refusals, and the components.
- `supabase/tests/api-safe-writes.test.ts` (existing) also covers the new functions: every update and delete has a WHERE.

## Known limits

- Entries are only as good as the person who confirmed them. The code checks that a confirmed source is cited, not that the source supports the fact.
- A confirmed source being current does not prove the page still says what it said; that is what the review date is for.
- An administrator with direct table access can still change `institution_verification_methods.status` or `source_url` (existing grants); the link to a source cannot be removed that way.
- The registry does not yet drive any claim. The school-email step still reads `academic_institutions.email_domains`; the work-email and employment tasks are the first callers of `registry_domain_allows`.
- The member picker does not yet hide a method closed by a stale source.
- No reminders or notifications are sent when a review date approaches; the stewardship list is the only prompt.
- Greater Montréal and satellite campuses are not inventoried. Do not publish a coverage percentage without a dated denominator.
