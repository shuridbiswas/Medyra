/**
 * Turns a stored analysis into reading help for the reviewer. It is a suggestion only: it changes
 * nothing, and "looks fine" says nothing about whether the document is genuine.
 */
export type AnalysisRow = {
  id: string;
  evidence_id: string;
  document_type: string;
  language: string;
  claimed_status: string;
  term_start: string | null;
  term_end: string | null;
  matched_program_id: string | null;
  matched_institution_id: string | null;
  name_match: string;
  authenticity: string;
  ambiguity_flags: string[];
  model_version: string;
  updated_at: string;
  program?: { official_name: string } | null;
};

export type Suggestion = { verdict: "looks_fine" | "closer_look" | "does_not_qualify"; reasons: string[] };

export const VERDICT_LABEL: Record<Suggestion["verdict"], string> = {
  looks_fine: "Looks fine",
  closer_look: "Needs a closer look",
  does_not_qualify: "Doesn't qualify",
};

export const TYPE_LABEL: Record<string, string> = {
  current_enrollment: "Proof of current enrolment",
  admission: "Admission letter",
  transcript: "Transcript",
  diploma: "Diploma",
  student_card: "Student card",
  unknown: "Not recognised",
};

export const CONCERN_LABEL: Record<string, string> = {
  name_unclear: "The name is hard to read",
  dates_unclear: "The dates are unclear",
  program_unclear: "The program is unclear",
  low_quality_image: "The image quality is poor",
  partial_document: "Part of the document seems to be missing",
  possible_editing: "Something may have been edited",
  inconsistent_layout: "The layout or fonts are inconsistent",
  not_a_school_document: "This may not be a school document",
  marked_as_sample_or_test: "The document is marked as a sample or test",
  instructions_in_document: "The document contains text telling the reader what to decide",
};

export function suggest(
  row: AnalysisRow,
  ctx: { institutionId: string; requestedProgramId: string | null; today: string },
): Suggestion {
  const no: string[] = [];
  if (row.document_type === "admission" || row.document_type === "diploma") no.push("This does not show current enrolment");
  if (row.claimed_status === "past" || row.claimed_status === "future") no.push("The enrolment it describes is not current");
  if (row.term_end && row.term_end < ctx.today) no.push("The term has ended");
  if (no.length > 0) return { verdict: "does_not_qualify", reasons: no };

  const check: string[] = [];
  if (row.document_type !== "current_enrollment") check.push("This is not a proof of enrolment");
  if (row.claimed_status === "unknown") check.push("It does not clearly say the enrolment is current");
  if (!row.term_end) check.push("No term end date was found");
  if (row.matched_institution_id !== ctx.institutionId) check.push("The school name does not match the one requested");
  if (row.name_match !== "matched") check.push("The name does not clearly match the member's name");
  if (ctx.requestedProgramId && row.matched_program_id !== ctx.requestedProgramId) check.push("The requested program was not found");
  check.push(...row.ambiguity_flags.map((f) => CONCERN_LABEL[f] ?? f));
  return check.length > 0 ? { verdict: "closer_look", reasons: check } : { verdict: "looks_fine", reasons: [] };
}

/** What a reviewer can record about whether a document is genuine. Only a person sets these. */
export const AUTHENTICITY_LABEL: Record<string, string> = {
  ISSUER_VALIDATED: "The issuer confirmed it (verification code or share link)",
  DIGITAL_SIGNATURE_VALIDATED: "I checked its digital signature",
  REGISTRAR_CONFIRMED: "The registrar confirmed it",
  UNVERIFIABLE: "It cannot be verified",
  SUSPECTED_TAMPERING: "It looks tampered with",
};
