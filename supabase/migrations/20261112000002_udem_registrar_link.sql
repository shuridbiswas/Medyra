-- Stop showing Universite de Montreal's diploma-confirmation page as an official page for proving
-- current enrolment.
--
-- 20261111000001 cleared the source_url on UdeM's REGISTRAR_CONFIRMATION method row and corrected
-- the member-facing instructions. Applying it to the development project on 2026-12-06 showed that
-- was not enough, and corrected a prediction made in that migration's own notes and in
-- docs/verification/QUEBEC_INSTITUTION_SOURCES.md: the "Open the official page" links do not come
-- from institution_verification_methods.source_url at all. The wizard builds them from
-- academic_institutions.documents_url and academic_institutions.registrar_url
-- (src/features/student-verification/components/wizard.tsx), and UdeM's registrar_url still held
-- the diploma-confirmation URL.
--
-- The result on screen was self-contradictory: instructions saying the service "does not confirm
-- current enrolment, so it is not used for this credential", directly above a link to it labelled
-- as an official page.
--
-- registrar_url is not specifically "the registrar-confirmation procedure" -- for McGill it holds
-- MyCreds, which genuinely supports that institution's issuer-backed route -- so this is a single
-- wrong value, not a structural problem with the column. UdeM keeps documents_url (MesCertif),
-- which is the route its instructions actually tell a member to use.

update public.academic_institutions
   set registrar_url = null
 where slug = 'udem'
   and registrar_url like '%confirmation-de-diplomes%';
