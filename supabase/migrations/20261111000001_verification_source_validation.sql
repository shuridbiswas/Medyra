-- Verification registry: one corrected claim, and a constraint that stops the same overstatement
-- happening again.
--
-- Background. The institution rows seeded in 20261105000001 carried URLs taken from the product
-- specification. docs/verification/QUEBEC_INSTITUTION_SOURCES.md recorded, honestly, that no
-- engineer had re-fetched them. They were read on 2026-12-06 and the findings are now in that file.
--
-- One claim did not survive the reading. Université de Montréal's cited third-party service
-- (registraire.umontreal.ca/documents-officiels/confirmation-de-diplomes-et-verification-de-documents/)
-- loads and is genuine, but it is a *diploma* confirmation service for employers, institutions and
-- organisations. It does not mention enrolment verification at all. A confirmed diploma does not
-- establish that somebody is enrolled now, which is the only thing CURRENT_STUDENT asserts. The
-- method row is therefore downgraded from 'documented' to 'unverified' and loses its source URL, so
-- nothing presents it as a documented route to a current-student credential.
--
-- Université de Montréal keeps its real routes: the MesCertif issuer-backed share
-- (ISSUER_BACKED_DOCUMENT_SHARE, still requires_permission) and attestation review. No credential is
-- issued, revoked or changed here, and no member is affected.
--
-- UQAM's service was read too and does verify "scolarité" alongside diplomas, so its 'documented'
-- status stands. Laval's validation form was read and behaves as the registry describes.

update public.institution_verification_methods m
   set status = 'unverified',
       source_url = null,
       note = 'The institution''s published third-party service confirms diplomas already awarded, not current enrolment (page read 2026-12-06). No documented enrolment-confirmation procedure was found.'
  from public.academic_institutions i
 where m.institution_id = i.id
   and i.slug = 'udem'
   and m.method = 'REGISTRAR_CONFIRMATION';

update public.academic_institutions set
  instructions_en = 'Order an official current-enrolment attestation from the Registrar and share it with Medyra through MesCertif where possible. A Medyra reviewer validates the issuer-backed share and the document. Université de Montréal also publishes a third-party service that confirms diplomas already awarded; it does not confirm current enrolment, so it is not used for this credential. Medyra does not assume public MesCertif API access.',
  instructions_fr = 'Commandez une attestation officielle d''inscription au Registrariat et partagez-la avec Medyra par MesCertif lorsque c''est possible. Un évaluateur de Medyra valide le partage émis par l''établissement et le document. L''Université de Montréal publie aussi un service de confirmation des diplômes déjà décernés; il ne confirme pas l''inscription en cours et n''est donc pas utilisé pour cette mention. Medyra ne suppose aucun accès public à une API MesCertif.'
  where slug = 'udem';

-- A method may only be called 'documented' if it cites the page that documents it. This is the
-- product rule "never claim an institution supports a method without authoritative evidence",
-- enforced where it cannot be forgotten. 'requires_permission' and 'unverified' may have no URL.
alter table public.institution_verification_methods
  drop constraint if exists ivm_documented_needs_source;
alter table public.institution_verification_methods
  add constraint ivm_documented_needs_source
  check (status <> 'documented' or source_url is not null);

comment on column public.institution_verification_methods.source_url is
  'The institution''s own page documenting this method. Required when status is ''documented''. A person must have read it; record the date in docs/verification/QUEBEC_INSTITUTION_SOURCES.md.';
