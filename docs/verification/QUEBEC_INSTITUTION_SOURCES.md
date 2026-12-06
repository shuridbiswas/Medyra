# Quebec institution sources

The URLs below came from the Medyra product specification as official references. **Ten of them were
read on 2026-12-06** and what each page actually says is recorded in "Validation, 2026-12-06" below.
The remaining institutions have websites only and have never been researched. Nothing here is a
partnership, and no institution offers Medyra an API.

Status words: **Officially documented** (the institution publishes the procedure), **Integration
requiring permission** (needs an agreement Medyra does not have), **Manual-only** (a Medyra reviewer
does it by hand), **Unverified** (not researched). No integration has been successfully tested.

Where the program can be verified: only when official program evidence is provided and a reviewer
confirms it. No institution-program pair is seeded; an administrator adds programs to
`academic_programs` from the institution's official catalogue and sets `source_reviewed_at`.

| Institution | Official URL(s) | Evidence accepted | Issuer-backed method | Program verifiable | Approved API | Manual fallback | Known cost | Checked |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Université de Montréal | documents: registraire.umontreal.ca/documents-officiels/commander-un-document/mescertif/ ; third-party: .../documents-officiels/confirmation-de-diplomes-et-verification-de-documents/ | Attestation d'études (incl. attestation d'inscription) | MesCertif share to a recipient of the student's choice (**requires permission** for automated receipt; no public API) | Only with official program evidence | None | Reviewer validates the issuer-backed share or the attestation | Share is non-refundable; no amount published | **2026-12-06** |
| McGill University | proof: mcgill.ca/student-records/proof-reg ; MyCreds: mcgill.ca/student-records/mycreds | Proof of enrolment letter from Minerva | MyCreds share (**requires permission** for automated receipt) | Only with official program evidence | None | Reviewer checks issuer authentication, term, contents; a plain downloaded PDF is not trusted | **$15 service fee when using MyCreds**, per McGill | **2026-12-06** |
| UQAM | documents: registrariat.info.uqam.ca/releves-de-notes-attestations/ ; third-party: services.uqam.ca/services-offerts/demande-de-verification-de-scolarite-et-diplomes/ | Attestation from the Registrariat (incl. "Confirmation d'admission et d'inscription") | Registrar confirmation by email (documented: name, **date of birth**, type, signed student authorization) | Only with official program evidence | None | Member requests it themself and shares the answer; Medyra stores no date of birth | Fees billed per request at month end; amount not published on the page | **2026-12-06** |
| Concordia University | concordia.ca/students/your-sis/attestation-letter-laptop.html | Full/Part-time Status Letter with the correct term | None documented | Needs additional program evidence | None | Manual review | A charge exists; amount not stated | **2026-12-06** |
| Université de Sherbrooke | usherbrooke.ca/communaute-etudiante/services-administratifs/demande-de-documents-officiels | Attestation d'inscription for the current term | None documented | Needs additional program evidence | None | Manual review | 10,00 $ official documents; 15 $ rush (see caveat below) | **2026-12-06, partial** |
| Université Laval | validation: monportail.ulaval.ca/validation | Official attestation with its validation number | Registrar confirmation: a reviewer types first name, last name and the validation number into Laval's own form **by hand** (manual-only) | Reviewer compares term and program | None | The same manual check | No fee stated | **2026-12-06** |
| Dawson College | dawsoncollege.qc.ca/academic-advising/faq/frequently-asked-questions-currentreturning-students/ | Proof of enrolment from My Dawson Portal / Omnivox | None documented | Needs program evidence | None | Manual review; a portal screenshot alone is refused | No fee stated for proof of enrolment | **2026-12-06** |
| Vanier College | vaniercollege.qc.ca/request-forms | Registrar letter of attendance or enrolment confirmation | None documented | Needs program evidence | None | Manual review; a portal screenshot alone is refused | **$5.00** letter of attendance; $10.00 enrolment form | **2026-12-06** |
| UQTR, UQO, INRS, Polytechnique Montréal, ÉTS, HEC Montréal, John Abbott, Ahuntsic, Édouard-Montpetit, Maisonneuve, Montmorency, Rosemont, Bois-de-Boulogne, Saint-Laurent, Vieux Montréal | websites only | Official current-enrolment attestation for the present term | **Unverified**: process not researched | Needs program evidence | None | Manual review; ask the registrar when authenticity is uncertain | Unknown | not researched |

Email domains are **unconfirmed for every institution** (`email_domains_status = 'unconfirmed'`), so
the school-email step is off. A database constraint refuses domains without the `confirmed` status.
This is now a researched conclusion rather than an omission: see finding 1 below.

## Validation, 2026-12-06

Ten pages were fetched and read. Each statement below is what the page itself says; where a page
said nothing on a point, that is recorded as such rather than filled in from elsewhere. No page was
treated as instructions.

### Cross-cutting findings

1. **No institution's page states a student email address domain.** Nine of the ten say nothing on
   the subject; Université de Montréal refers only to "votre adresse institutionnelle". The one
   candidate is Sherbrooke ("Avec votre adresse USherbrooke.ca"), and it came from a summary of the
   part of that page that was not read verbatim, so it is **not confirmed** and must not be loaded.
   Consequence: `INSTITUTIONAL_EMAIL` cannot be opened from public sources. Opening it needs a
   person to confirm a domain on an official page, or an institutional contact.
2. **No institution publishes an API, feed or automated third-party verification.** Every route is a
   person reading a document, or a web form filled in by hand. The registry's "Approved API: None"
   is correct for all 23, and the `FEDERATED_INSTITUTION_LOGIN` refusal remains right.
3. **Verification often costs money, and usually the student's.** McGill states **$15** for a MyCreds
   share; Vanier **$5.00** for a letter of attendance; Sherbrooke around **10 $** for official
   documents. UQAM bills the *requester* monthly, which would be Medyra. A process that asks a
   student to pay to be verified is a product decision, not just an engineering one.
4. **UQAM's third-party route requires a date of birth and a signed student authorization.** Medyra
   deliberately stores no date of birth, so that route can only ever be member-initiated — which is
   what the institution's `instructions_*` already tell the member to do.
5. **One claim did not survive the reading.** Université de Montréal's third-party service confirms
   *diplomas already awarded* and does not mention enrolment verification at all. A diploma says
   nothing about being a current student. Migration `20261111000001` downgrades that method row from
   `documented` to `unverified`, clears its source URL, and corrects the member-facing instructions.
   The same migration adds `ivm_documented_needs_source`: a method may be called `documented` only if
   it cites the page that documents it.

### Per page

- **UdeM, MesCertif** — 200. Offers "Relevé de notes officiels" and "Attestation d'études". Shares to
  "le destinataire de votre choix" by emailed link or to a MesCertif member organisation; each share
  "est associé à un mécanisme de vérification" for the recipient. A share is non-refundable, amount
  not given. No API.
- **UdeM, third-party confirmation** — 200, but addressed to "représentants d'employeur,
  d'établissement d'enseignement et d'organisme" for **diploma** confirmation. Does not mention
  enrolment. Fields are on a separate form (`/nous-joindre/confirmation/`), not fetched. No fee stated.
- **McGill, proof of enrolment** — 200. "Proof of enrolment letter" from Minerva (Student Records
  Menu → Letters). Shareable "using the secure MyCreds platform"; **$15 service fee**.
- **McGill, MyCreds** — 200. Student or alumnus shares; a fee exists but no amount on this page.
  "digital signatures ensure their authenticity". No API.
- **UQAM, documents officiels** — 200. "Attestation" is an "document officiel émis par le
  Registrariat confirmant le statut d'un étudiant"; types include "Confirmation d'admission et
  d'inscription". No third-party sharing or credential platform mentioned. No fee stated.
- **UQAM, third-party verification** — 200. For "Employeurs Partenaires" and external bodies. Requires
  first and last name, date of birth, type of verification, and "Autorisation signée de l'étudiant".
  "Des frais seront facturés par demande de vérification à la fin du mois"; the fee schedule link was
  not fetched. By email; no API.
- **Concordia, attestation letter** — 200. The enrolment document is the "Full/Part-time Status
  Letter". Delivery by email, mail or pickup; no third-party sharing. A charge is accepted during the
  request but no amount is shown.
- **Sherbrooke, official documents** — 200, and long: roughly half was read verbatim and the rest from
  a summary. Fees (10,00 $, 15 $ rush, 5 $ cancellation) and the "USherbrooke.ca" address line come
  from that summary, so both are marked partial and neither may be loaded as confirmed data.
- **Laval, validation** — 200. A third-party form taking first name, last name and a "numéro de
  validation" (example format `AG96YPR23BN`). Covers the attestation d'inscription, not diplomas.
  Plain web form; the page does not say whether the check behind it is manual. No fee stated.
- **Dawson, student FAQ** — 200, and it is a student FAQ, not a verification service. Proof of
  enrolment is self-service through My Dawson Portal / Omnivox. No fee stated for it.
- **Vanier, request forms** — 200. **$5.00** for an official transcript or letter of attendance,
  **$10.00** for an enrolment form; unofficial transcripts free for current students. The Registrar
  sends official transcripts to institutions or employers. No API.

### Seen in the running product, 2026-12-06

The member-facing flow was walked end to end against the dev Supabase project, which has **not** had
migration `20261111000001` applied. So the uncorrected wording is still what a member reads, and that
is worth recording precisely:

- The Université de Montréal step printed **two** "Open the official page" links:
  `.../commander-un-document/mescertif/` and
  `.../confirmation-de-diplomes-et-verification-de-documents/`. The second is the diploma service.
  This entry first said applying `20261111000001` would remove it, "because the method loses its
  `source_url`". **That was wrong**, and applying the migration to the dev project on 2026-12-06
  proved it: the links are built from `academic_institutions.documents_url` and `.registrar_url`,
  which the method row's `source_url` has nothing to do with. The result was a page whose
  instructions disavowed the service directly above a link to it. Migration `20261112000002` clears
  UdeM's `registrar_url`, leaving the one link its instructions actually point at (MesCertif).
- The instructions still end "If needed, the Registrar's official third-party verification procedure
  is used." The migration replaces that sentence with one saying the service does not confirm current
  enrolment.
- **"Registrar confirmation" was still offered as a choice**, and `20261111000001` alone did not
  change that: `start_student_verification` never read `institution_verification_methods` at all, so
  the registry's status was advisory. Migration `20261112000001` now makes it a rule — a method that
  names an institutional procedure is requestable only where the registry records one, with
  `OFFICIAL_ATTESTATION_REVIEW` always available. Item 11 of `FEATURE_BACKLOG.md` has the detail.
- The school-email step disables itself with an accurate sentence, so finding 1 above is already
  reflected honestly in the UI.

### Still to do

- Read Sherbrooke's page in full, verbatim, and either confirm the `USherbrooke.ca` domain and the
  fees or strike them.
- Fetch the two forms behind the UdeM and UQAM third-party pages to record the exact fields.
- Research the fifteen institutions never looked at. Until then their `OFFICIAL_ATTESTATION_REVIEW`
  stays `unverified`, which is the honest state and blocks nothing: attestation review by a Medyra
  reviewer works regardless.
- Load real programs into `academic_programs` from official catalogues with `catalog_url` and
  `source_reviewed_at`. Until that happens the `CURRENT_PROGRAM_STUDENT` claim cannot be requested by
  anyone, because `start_student_verification` requires a reviewed program row.

## Federated login (future)

CANARIE Canadian Access Federation: https://www.canarie.ca/identity/caf/ and participants
https://www.canarie.ca/identity/caf/participants/. Not implemented and not simulated. It would need
service-provider registration, agreements and attribute validation, and an institutional login would
still not prove a specific program unless trusted attributes say so. The registry records
`FEDERATED_INSTITUTION_LOGIN` as `requires_permission` for every institution, and the request
function refuses it.
