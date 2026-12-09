"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";
import { sendToAddress } from "@/lib/email/send";
import { verificationNoticeEmail, type VerificationNotice } from "@/lib/email/templates";
import { EVIDENCE_BUCKET, inspectEvidence } from "@/features/student-verification/evidence";
import { removeQueuedFiles } from "@/lib/storage-cleanup";
import { bindingHash, isVerificationHashConfigured } from "@/features/student-verification/crypto";
import { friendlyDbError } from "@/features/student-verification/errors";
import { documentAiEnv, documentAiState, isTestMember } from "@/features/verification/documents/ai-config";
import { readDocument } from "@/features/verification/documents/ai-reader";
import { compareNames, matchProgram, normalizeName } from "@/features/verification/documents/program-matcher";
import { recordDocumentAnalysis } from "@/features/verification/server/trusted-writer";

/**
 * Reviewer actions. Every one starts with requireAdmin() (404 for everyone else, and a confirmed
 * sign-in). The decisions themselves happen inside database functions that re-check the reviewer
 * role, that the request is assigned to this reviewer, the checklist, and write the audit row in
 * the same transaction. Nothing a form sends is trusted as a status or a credential.
 */
const uuid = z.string().uuid();
const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const bool = (fd: FormData, key: string) => fd.get(key) === "on";
const db = async () => (await createClient()) as unknown as SupabaseClient;

function done(requestId: string | null, kind: "notice" | "error", message: string, tab?: string): never {
  const q = new URLSearchParams();
  if (tab) q.set("tab", tab);
  if (requestId) q.set("request", requestId);
  q.set(kind, message.slice(0, 200));
  revalidatePath("/admin/student-verifications");
  redirect(`/admin/student-verifications?${q.toString()}`);
}

async function guard(requestId: string | null) {
  const { user } = await requireAdmin();
  const limited = await checkRateLimit("api", user.id);
  if (!limited.ok) done(requestId, "error", limited.message);
  return user;
}

const requestId = (fd: FormData) => {
  const id = str(fd, "requestId");
  return uuid.safeParse(id).success ? id : null;
};

/** Emails the request's owner a short pointer to the dashboard. Failure never blocks the decision. */
async function notify(supabase: SupabaseClient, request: string, notice: VerificationNotice) {
  try {
    const { data } = await supabase.rpc("verification_notice_recipient", { p_request: request });
    const row = (Array.isArray(data) ? data[0] : data) as { user_id: string; email: string; first_name: string } | null;
    if (row?.email) await sendToAddress(row.email, verificationNoticeEmail({ firstName: row.first_name ?? "", notice }), row.user_id, "verification");
  } catch (error) {
    reportError("student_verification.notify", error);
  }
}

async function rpc(name: string, args: Record<string, unknown>, id: string | null) {
  const supabase = await db();
  const { error } = await supabase.rpc(name, args);
  if (error) {
    reportError(`student_verification.${name}`, error);
    done(id, "error", friendlyDbError(error), "review");
  }
  return supabase;
}

export async function claimVerification(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  if (!id) done(null, "error", friendlyDbError(null));
  await rpc("claim_student_verification", { p_request: id }, id);
  done(id, "notice", "Review started.", "review");
}

/**
 * Reads the stored file's real bytes and records the result. The member's own upload check is not
 * trusted: a file only becomes openable after this reviewer-triggered inspection passes.
 */
export async function inspectEvidenceFile(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const evidenceId = str(formData, "evidenceId");
  if (!id || !uuid.safeParse(evidenceId).success) done(id, "error", friendlyDbError(null));
  const supabase = await db();
  const { data: row } = await supabase
    .from("student_verification_evidence")
    .select("private_storage_path, mime_type, scan_status")
    .eq("id", evidenceId)
    .eq("request_id", id)
    .maybeSingle();
  const evidence = row as { private_storage_path: string | null; mime_type: string | null; scan_status: string } | null;
  if (!evidence?.private_storage_path) done(id, "error", "That item is not a stored file.", "review");
  if (evidence.scan_status === "quarantined") done(id, "error", "This file is already quarantined. Ask the member for a new one.", "review");
  const file = await supabase.storage.from(EVIDENCE_BUCKET).download(evidence.private_storage_path);
  // A quarantine is permanent, so a failed download records nothing: only the file's contents can cause one.
  if (file.error || !file.data) done(id, "error", "The file could not be read, so nothing was recorded. Try again.", "review");
  const inspected = inspectEvidence(new Uint8Array(await file.data.arrayBuffer()), evidence.mime_type ?? undefined);
  await rpc("set_evidence_scan", { p_evidence: evidenceId, p_status: inspected.ok ? "static_ok" : "quarantined" }, id);
  if (!inspected.ok) done(id, "error", `Quarantined: ${inspected.reason}`, "review");
  done(id, "notice", "Inspection passed (static checks only; this is not an antivirus scan).", "review");
}

/** Files stay closed until they pass inspection (and an antivirus scan, when that is required). */
const openableStatuses = () => (process.env.EVIDENCE_AV_REQUIRED === "true" ? ["av_clean"] : ["static_ok", "av_clean"]);

/** A short-lived link, created only for a file that passed inspection (and an AV scan if required). */
export async function openEvidenceFile(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const evidenceId = str(formData, "evidenceId");
  if (!id || !uuid.safeParse(evidenceId).success) done(id, "error", friendlyDbError(null));
  const supabase = await db();
  const { data: row } = await supabase
    .from("student_verification_evidence")
    .select("private_storage_path, scan_status")
    .eq("id", evidenceId)
    .eq("request_id", id)
    .is("deleted_at", null)
    .maybeSingle();
  const evidence = row as { private_storage_path: string | null; scan_status: string } | null;
  if (!evidence?.private_storage_path || !openableStatuses().includes(evidence.scan_status)) {
    done(id, "error", process.env.EVIDENCE_AV_REQUIRED === "true" ? "Files stay closed until an antivirus scan passes." : "Inspect the file first.", "review");
  }
  const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(evidence.private_storage_path, 60);
  if (error || !data?.signedUrl) done(id, "error", "The file could not be opened.", "review");
  redirect(data.signedUrl);
}

/**
 * Optional AI reading of one file, started by the assigned reviewer. It stores a minimal structured
 * result and decides nothing. Test documents only: see documents/ai-config.ts.
 */
export async function runDocumentCheck(formData: FormData): Promise<void> {
  const id = requestId(formData);
  const user = await guard(id);
  const evidenceId = str(formData, "evidenceId");
  if (!id || !uuid.safeParse(evidenceId).success) done(id, "error", friendlyDbError(null));
  const state = documentAiState();
  if (!state.ready) done(id, "error", state.reason, "review");
  const limited = await checkRateLimit("documentAi", user.id);
  if (!limited.ok) done(id, "error", limited.message, "review");

  const supabase = await db();
  const { data: requestRow } = await supabase
    .from("student_verification_requests")
    .select("user_id, institution_id, status, assigned_to")
    .eq("id", id)
    .maybeSingle();
  const request = requestRow as { user_id: string; institution_id: string; status: string; assigned_to: string | null } | null;
  if (!request || request.status !== "UNDER_REVIEW" || request.assigned_to !== user.id || request.user_id === user.id) {
    done(id, "error", "This request is not under your review.", "review");
  }
  const { data: memberRow } = await supabase.from("profiles").select("username, first_name, last_name").eq("id", request.user_id).maybeSingle();
  const member = memberRow as { username: string | null; first_name: string | null; last_name: string | null } | null;
  // Checked before the file is even downloaded: a real member's document is never sent.
  if (!member || !isTestMember(member.username)) {
    done(id, "error", "Not sent. The AI check only reads documents from the test members listed in DOCUMENT_AI_TEST_USERNAMES.", "review");
  }

  const { data: row } = await supabase
    .from("student_verification_evidence")
    .select("private_storage_path, mime_type, scan_status")
    .eq("id", evidenceId)
    .eq("request_id", id)
    .is("deleted_at", null)
    .maybeSingle();
  const evidence = row as { private_storage_path: string | null; mime_type: string | null; scan_status: string } | null;
  if (!evidence?.private_storage_path || !openableStatuses().includes(evidence.scan_status)) {
    done(id, "error", "Inspect the file first.", "review");
  }
  const file = await supabase.storage.from(EVIDENCE_BUCKET).download(evidence.private_storage_path);
  if (file.error || !file.data) done(id, "error", "The file could not be read.", "review");
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  const inspected = inspectEvidence(bytes, evidence.mime_type ?? undefined);
  if (!inspected.ok) done(id, "error", `Not sent: ${inspected.reason}`, "review");

  const outcome = await readDocument(
    { bytes, mime: inspected.mime },
    { apiKey: documentAiEnv().apiKey ?? "", today: new Date().toISOString().slice(0, 10) },
  );
  if (outcome.status === "failed") {
    reportError("student_verification.document_check", new Error(`document_check_${outcome.code}`));
    done(id, "error", outcome.message, "review");
  }

  // Names are compared here and then dropped: neither is sent to the model or stored.
  const analysis = outcome.analysis;
  const [institution, programs] = await Promise.all([
    supabase.from("academic_institutions").select("name, name_en, name_fr").eq("id", request.institution_id).maybeSingle(),
    supabase
      .from("academic_programs")
      .select("id, institution_id, official_name, name_fr, aliases, classification")
      .eq("institution_id", request.institution_id)
      .eq("active", true)
      .not("source_reviewed_at", "is", null),
  ]);
  const schoolNames = Object.values((institution.data ?? {}) as Record<string, string | null>).filter(Boolean) as string[];
  const issuer = normalizeName(analysis.issuerName ?? "");
  const programRows = (programs.data ?? []) as {
    id: string; institution_id: string; official_name: string; name_fr: string | null; aliases: string[] | null;
    classification: "direct_entry_professional" | "pre_professional" | "general_health" | "research";
  }[];
  const program = matchProgram(
    analysis.exactProgramName,
    request.institution_id,
    programRows.map((p) => ({
      id: p.id,
      institutionId: p.institution_id,
      names: [p.official_name, p.name_fr, ...(p.aliases ?? [])].filter((n): n is string => Boolean(n)),
      classification: p.classification,
    })),
  );

  let saved = true;
  try {
    await recordDocumentAnalysis(evidenceId, analysis, {
      programId: program.programId,
      institutionId: issuer && schoolNames.some((n) => normalizeName(n) === issuer) ? request.institution_id : null,
      nameMatch: compareNames(analysis.studentName, [member.first_name, member.last_name].filter(Boolean).join(" ")),
    });
  } catch (error) {
    saved = false;
    reportError("student_verification.document_record", error);
  }
  if (!saved) done(id, "error", "The result could not be saved. Check that VERIFICATION_WRITER_KEY matches the database.", "review");
  done(id, "notice", "AI check finished. It is a reading aid: check the document yourself.", "review");
}

const AUTHENTICITY = ["ISSUER_VALIDATED", "DIGITAL_SIGNATURE_VALIDATED", "REGISTRAR_CONFIRMED", "UNVERIFIABLE", "SUSPECTED_TAMPERING"];

/** The reviewer's own finding about whether the document is genuine. The AI cannot set this. */
export async function recordAuthenticity(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const analysisId = str(formData, "analysisId");
  const state = str(formData, "state");
  if (!id || !uuid.safeParse(analysisId).success || !AUTHENTICITY.includes(state)) done(id, "error", "Choose what you found.", "review");
  await rpc("set_document_authenticity", { p_analysis: analysisId, p_state: state }, id);
  done(id, "notice", "Your finding was saved.", "review");
}

/** The same finding for an item the document check has not read, which is every item when it is off. */
export async function recordEvidenceAuthenticity(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const evidenceId = str(formData, "evidenceId");
  const state = str(formData, "state");
  if (!id || !uuid.safeParse(evidenceId).success || !AUTHENTICITY.includes(state)) done(id, "error", "Choose what you found.", "review");
  await rpc("set_evidence_authenticity", { p_evidence: evidenceId, p_state: state }, id);
  done(id, "notice", "Your finding was saved.", "review");
}

export async function copyAnalysisToChecklist(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  if (!id) done(null, "error", friendlyDbError(null));
  await rpc("apply_document_analysis_to_review", { p_request: id }, id);
  done(id, "notice", "Copied into the checklist. Check it, then approve or reject.", "review");
}

export async function reviewEvidenceItem(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const evidenceId = str(formData, "evidenceId");
  const status = str(formData, "status");
  if (!id || !uuid.safeParse(evidenceId).success || !["validated", "rejected"].includes(status)) done(id, "error", friendlyDbError(null));
  await rpc("review_evidence", { p_evidence: evidenceId, p_status: status }, id);
  done(id, "notice", "Evidence updated.", "review");
}

const checksSchema = z.object({
  issuerVerified: z.boolean(),
  issuerName: z.string().trim().max(200),
  identityLinkage: z.enum(["unchecked", "matched", "mismatch", "ambiguous"]),
  enrolmentConfirmed: z.boolean(),
  programConfirmed: z.boolean(),
  termStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  termEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  registrarResult: z.enum(["not_requested", "pending", "confirmed", "not_confirmed", "ambiguous"]),
  notes: z.string().trim().max(2000),
});

export async function saveChecks(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const parsed = checksSchema.safeParse({
    issuerVerified: bool(formData, "issuerVerified"),
    issuerName: str(formData, "issuerName"),
    identityLinkage: str(formData, "identityLinkage"),
    enrolmentConfirmed: bool(formData, "enrolmentConfirmed"),
    programConfirmed: bool(formData, "programConfirmed"),
    termStart: str(formData, "termStart"),
    termEnd: str(formData, "termEnd"),
    registrarResult: str(formData, "registrarResult"),
    notes: str(formData, "notes"),
  });
  if (!id || !parsed.success) done(id, "error", "Please check the checklist fields.", "review");
  const c = parsed.data;
  const supabase = await db();

  // The identity reference is typed once, hashed here and never stored; leaving it blank keeps the existing one.
  let binding: string | null = null;
  const identifier = str(formData, "identifier").trim();
  if (identifier) {
    if (!isVerificationHashConfigured()) done(id, "error", "VERIFICATION_SECRET (or TWO_FACTOR_SECRET) is not set, so identity references cannot be recorded.", "review");
    const { data: req } = await supabase.from("student_verification_requests").select("institution_id").eq("id", id).maybeSingle();
    if (!req) done(id, "error", friendlyDbError(null), "review");
    binding = bindingHash((req as { institution_id: string }).institution_id, identifier);
  } else {
    const { data: existing } = await supabase.from("verification_review_details").select("binding_hash").eq("request_id", id).maybeSingle();
    binding = (existing as { binding_hash: string | null } | null)?.binding_hash ?? null;
  }
  await rpc(
    "record_verification_checks",
    {
      p_request: id,
      p_issuer_verified: c.issuerVerified,
      p_issuer_name: c.issuerName || null,
      p_identity_linkage: c.identityLinkage,
      p_enrolment_confirmed: c.enrolmentConfirmed,
      p_program_confirmed: c.programConfirmed,
      p_term_start: c.termStart || null,
      p_term_end: c.termEnd || null,
      p_registrar_result: c.registrarResult,
      p_binding_hash: binding,
      p_notes: c.notes || null,
    },
    id,
  );
  done(id, "notice", "Checklist saved.", "review");
}

export async function requestMoreInformation(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  if (!id) done(null, "error", friendlyDbError(null));
  const supabase = await rpc("request_more_information", { p_request: id, p_message: str(formData, "message") }, id);
  await notify(supabase, id, "more_information");
  done(id, "notice", "The member has been asked for more information.", "info");
}

export async function rejectVerification(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  if (!id) done(null, "error", friendlyDbError(null));
  const supabase = await rpc("reject_verification", { p_request: id, p_reason: str(formData, "reason"), p_message: str(formData, "message") || null }, id);
  await notify(supabase, id, "rejected");
  done(id, "notice", "Request rejected.", "rejected");
}

export async function approveVerification(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const claim = str(formData, "claim");
  const expiry = str(formData, "expiresOn");
  if (!id || !["CURRENT_STUDENT", "CURRENT_PROGRAM_STUDENT"].includes(claim) || (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry))) {
    done(id, "error", friendlyDbError(null), "review");
  }
  const supabase = await rpc("approve_verification", { p_request: id, p_claim: claim, p_expires_at: expiry ? `${expiry}T23:59:59Z` : null }, id);
  await notify(supabase, id, "approved");
  done(id, "notice", "Approved. The credential was issued.", "approved");
}

export async function revokeCredential(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const credential = str(formData, "credentialId");
  if (!uuid.safeParse(credential).success) done(id, "error", friendlyDbError(null));
  const supabase = await rpc("revoke_student_credential", { p_credential: credential, p_reason: str(formData, "reason") }, id);
  if (id) await notify(supabase, id, "revoked");
  done(id, "notice", "Credential revoked. The badge is gone immediately.", "ended");
}

export async function setCredentialExpiry(formData: FormData): Promise<void> {
  const id = requestId(formData);
  await guard(id);
  const credential = str(formData, "credentialId");
  const on = str(formData, "expiresOn");
  if (!uuid.safeParse(credential).success || !/^\d{4}-\d{2}-\d{2}$/.test(on)) done(id, "error", friendlyDbError(null));
  await rpc("set_credential_expiry", { p_credential: credential, p_expires_at: `${on}T23:59:59Z` }, id);
  done(id, "notice", "Expiry updated.", "approved");
}

export async function runExpiry(): Promise<void> {
  await guard(null);
  const supabase = await db();
  const { data, error } = await supabase.rpc("expire_student_credentials");
  if (error) done(null, "error", friendlyDbError(error));
  done(null, "notice", `Expiry run finished: ${String(data ?? 0)} credential(s) expired.`, "audit");
}

/** Deletes the files that are due from Storage, then clears their records. */
export async function purgeDueEvidence(): Promise<void> {
  await guard(null);
  const supabase = await db();
  const { data, error } = await supabase.rpc("due_evidence_deletions");
  if (error) done(null, "error", friendlyDbError(error));
  const rows = (data ?? []) as { id: string; private_storage_path: string | null }[];
  const paths = rows.map((r) => r.private_storage_path).filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    const removed = await supabase.storage.from(EVIDENCE_BUCKET).remove(paths);
    if (removed.error) {
      reportError("student_verification.purge", removed.error);
      done(null, "error", "Some files could not be deleted, so nothing was cleared.", "audit");
    }
  }
  const cleared = await supabase.rpc("mark_evidence_deleted", { p_ids: rows.map((r) => r.id) });
  if (cleared.error) done(null, "error", friendlyDbError(cleared.error), "audit");
  const deleted = Number(cleared.data ?? 0);
  const queued = await removeQueuedFiles(supabase);
  if (deleted < rows.length || queued !== 0) {
    done(null, "error", `Deleted ${deleted} item(s) that were due, but some files may still be stored. Try again.`, "audit");
  }
  done(null, "notice", `Deleted ${deleted} item(s) that were due. No files from deleted accounts remain.`, "audit");
}
