import * as Crypto from "expo-crypto";
import { db } from "../../lib/supabase";
import { EVIDENCE_BUCKET, inspectEvidence, cleanReference } from "./evidence";
import type { Method, RequestStatus } from "./machine";

/**
 * Student verification from the app.
 *
 * Shape of this, which is the whole security story: **reads are plain selects** (row level
 * security decides what a member sees, and `select` is granted on every table below), and **every
 * write is an RPC into a `security definer` function** that re-checks who is calling. Members
 * have no insert, update or delete grant on requests, evidence, checklists or credentials at all.
 * Nothing here can create, approve or alter a credential, and nothing here should ever try.
 *
 * Two parts of the web flow are deliberately absent:
 *
 * - **The school email code.** `create_email_challenge` and `verify_email_challenge` take keyed
 *   hashes computed with `VERIFICATION_SECRET`, a server-only value. A phone cannot make them,
 *   and handing it the key would hand it to everyone with the app. It costs nothing today: no
 *   institution has a confirmed email domain, so the step is not offered on the website either.
 *   `emailStepAvailable()` says so honestly rather than showing a dead button.
 * - **Everything a reviewer does.** Inspection, the checklist, approval and revocation are
 *   `requireAdmin()` / `requireReviewer()` territory on the web, behind an authenticator-app
 *   requirement the database can enforce. There is no reviewer surface in this app.
 */

export type Institution = {
  id: string;
  slug: string;
  name: string;
  name_en: string | null;
  name_fr: string | null;
  kind: string;
  city: string | null;
  website: string | null;
  email_domains: string[] | null;
  registrar_url: string | null;
  documents_url: string | null;
  instructions_en: string | null;
  instructions_fr: string | null;
  integration_status: string | null;
};

export type MethodRow = { method: string; status: string; source_url: string | null; note: string | null };

export type Program = {
  id: string;
  institution_id: string;
  category: string | null;
  official_name: string;
  official_code: string | null;
  credential_level: string | null;
  catalog_url: string | null;
};

export type VerificationRequest = {
  id: string;
  user_id: string;
  institution_id: string;
  requested_program_id: string | null;
  requested_claim_type: string;
  method: string;
  status: RequestStatus;
  created_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  expires_at: string | null;
  decision_reason_code: string | null;
  student_message: string | null;
  email_verified_at: string | null;
  email_domain: string | null;
  institution: { id: string; slug: string; name: string; name_en: string | null; name_fr: string | null } | null;
  program: { id: string; official_name: string; category: string | null } | null;
};

export type Evidence = {
  id: string;
  request_id: string;
  evidence_type: string;
  source_reference: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_at: string;
  retention_delete_at: string | null;
  scan_status: string | null;
  validation_status: string | null;
};

export type ReviewEvent = {
  id: string;
  from_status: string | null;
  to_status: string | null;
  event: string;
  created_at: string;
};

export type Credential = {
  id: string;
  institution_id: string;
  academic_program_id: string | null;
  claim_type: string;
  issuer: string | null;
  verification_method: string;
  verified_at: string;
  academic_term_start: string | null;
  academic_term_end: string | null;
  expires_at: string;
  revoked_at: string | null;
  revocation_reason_code: string | null;
  expired_at: string | null;
};

/**
 * The policy row. Read, never assumed: the numbers are editable by an administrator, and the
 * consent and retention statements the member reads must show the value actually in force.
 *
 * The defaults here are the migration's own (`verification_policy`): 365-day maximum lifespan,
 * 90 days when no term end is confirmed, 90-day evidence retention, a 14-day expiry reminder.
 * They are a fallback for a failed read, not the source of truth.
 */
export type Policy = {
  consent_version: string;
  evidence_retention_days: number;
  unknown_term_days: number;
  max_lifespan_days: number;
  reminder_days: number;
};

const POLICY_FALLBACK: Policy = {
  consent_version: "",
  evidence_retention_days: 90,
  unknown_term_days: 90,
  max_lifespan_days: 365,
  reminder_days: 14,
};

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (message: string): Result<never> => ({ ok: false, message });

const REQUEST_SELECT: string =
  "id, user_id, institution_id, requested_program_id, requested_claim_type, method, status, created_at, submitted_at, reviewed_at, expires_at, decision_reason_code, student_message, email_verified_at, email_domain, " +
  "institution:academic_institutions(id, slug, name, name_en, name_fr), program:academic_programs(id, official_name, category)";

const INSTITUTION_SELECT: string =
  "id, slug, name, name_en, name_fr, kind, city, website, email_domains, registrar_url, documents_url, instructions_en, instructions_fr, integration_status";

/**
 * Turns a database error into one sentence.
 *
 * The verification functions raise readable messages on purpose (the checklist, the rate limits,
 * "no open request"), so those are passed through. Anything else gets a generic sentence: a raw
 * PostgREST code tells a member nothing and can describe internals.
 */
function dbError(error: { message?: string; code?: string } | null): string {
  const message = error?.message ?? "";
  if (/too many|rate|24 hours|already have an open/i.test(message)) return message;
  if (/consent|evidence|checklist|not active|not reviewed|belongs/i.test(message)) return message;
  if (error?.code === "42501") return "You can't do that right now.";
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function fetchPolicy(): Promise<Policy> {
  const { data } = await db()
    .from("verification_policy")
    .select("consent_version, evidence_retention_days, unknown_term_days, max_lifespan_days, reminder_days")
    .maybeSingle();
  return (data as Policy | null) ?? POLICY_FALLBACK;
}

export async function fetchInstitutions(): Promise<Institution[]> {
  const { data, error } = await db()
    .from("academic_institutions")
    .select(INSTITUTION_SELECT)
    .eq("active", true)
    .order("kind")
    .order("name");
  if (error || !data) return [];
  return data as unknown as Institution[];
}

export async function fetchInstitution(
  id: string,
): Promise<{ institution: Institution; methods: MethodRow[]; programs: Program[] } | null> {
  const [inst, methods, programs] = await Promise.all([
    db().from("academic_institutions").select(INSTITUTION_SELECT).eq("id", id).maybeSingle(),
    db()
      .from("institution_verification_methods")
      .select("method, status, source_url, note")
      .eq("institution_id", id),
    db()
      .from("academic_programs")
      .select("id, institution_id, category, official_name, official_code, credential_level, catalog_url")
      .eq("institution_id", id)
      .eq("active", true)
      .order("official_name"),
  ]);
  if (inst.error || !inst.data) return null;
  return {
    institution: inst.data as unknown as Institution,
    methods: (methods.data ?? []) as unknown as MethodRow[],
    programs: (programs.data ?? []) as unknown as Program[],
  };
}

export async function fetchMyRequests(userId: string): Promise<VerificationRequest[]> {
  const { data, error } = await db()
    .from("student_verification_requests")
    .select(REQUEST_SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data as unknown as VerificationRequest[];
}

export async function fetchRequest(
  id: string,
): Promise<{ request: VerificationRequest; evidence: Evidence[]; events: ReviewEvent[] } | null> {
  const { data, error } = await db()
    .from("student_verification_requests")
    .select(REQUEST_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const [evidence, events] = await Promise.all([
    db()
      .from("student_verification_evidence")
      .select(
        "id, request_id, evidence_type, source_reference, mime_type, size_bytes, uploaded_at, retention_delete_at, scan_status, validation_status",
      )
      .eq("request_id", id)
      .is("deleted_at", null)
      .order("uploaded_at"),
    db()
      .from("verification_review_events")
      .select("id, from_status, to_status, event, created_at")
      .eq("request_id", id)
      .order("created_at"),
  ]);
  return {
    request: data as unknown as VerificationRequest,
    evidence: (evidence.data ?? []) as unknown as Evidence[],
    events: (events.data ?? []) as unknown as ReviewEvent[],
  };
}

export async function fetchMyCredentials(userId: string): Promise<Credential[]> {
  const { data } = await db()
    .from("student_verified_credentials")
    .select(
      "id, institution_id, academic_program_id, claim_type, issuer, verification_method, verified_at, academic_term_start, academic_term_end, expires_at, revoked_at, revocation_reason_code, expired_at",
    )
    .eq("user_id", userId)
    .order("verified_at", { ascending: false });
  return (data ?? []) as unknown as Credential[];
}

/**
 * Whether the school-email step can be offered for an institution.
 *
 * Two things both have to be true, and today neither is: the registry has to hold a confirmed
 * domain for the institution, and the app would have to be able to make the keyed hashes the
 * database requires -- which it cannot, because the key is server-only. So this returns false,
 * and the screen explains rather than offering a button that cannot work.
 */
export function emailStepAvailable(institution: Institution): boolean {
  void institution;
  return false;
}

/** True when the registry has a confirmed domain, which is what the member is really asking. */
export const institutionHasDomain = (institution: Institution): boolean =>
  (institution.email_domains?.length ?? 0) > 0;

// ---------------------------------------------------------------------------
// Writes. Every one of these is a security definer function.
// ---------------------------------------------------------------------------

/**
 * Creates the request. The claim follows the program choice, exactly as on the web: a chosen
 * program means `CURRENT_PROGRAM_STUDENT`, no program means `CURRENT_STUDENT`.
 *
 * The database then checks everything that matters -- caller is a member, institution active,
 * a gated method is recorded for it, the program belongs to it and has been reviewed, fewer than
 * 5 requests in 24 hours, no other open request for the same scope -- and returns the new id.
 */
export async function startVerification(input: {
  institutionId: string;
  programId: string | null;
  method: Method;
}): Promise<Result<string>> {
  const { data, error } = await db().rpc("start_student_verification", {
    p_institution: input.institutionId,
    p_program: input.programId,
    p_claim: input.programId ? "CURRENT_PROGRAM_STUDENT" : "CURRENT_STUDENT",
    p_method: input.method,
  });
  if (error || typeof data !== "string") return fail(dbError(error));
  return ok(data);
}

/** Moves a draft past the school-email step, which is what every request does today. */
export async function skipEmailStep(requestId: string): Promise<Result> {
  const { error } = await db().rpc("skip_email_step", { p_request: requestId });
  if (error) return fail(dbError(error));
  return ok(undefined);
}

/**
 * Uploads a file as evidence.
 *
 * The order matters and matches the web: inspect the real bytes, put the object in the member's
 * own folder, then record it -- and if the record fails, remove the object again, so a file
 * never sits in the bucket with nothing pointing at it and no retention date.
 *
 * `acknowledged` is the "Before you send anything" tick. It is checked here *and* the caller must
 * not be able to reach this without it; the tick itself is not stored (the stored consent is the
 * one taken at submit), which is also how the web behaves.
 *
 * The path is `<member id>/<request id>/<random>.<ext>` because the storage policy keys on those
 * first two segments. `cacheControl: "0"` keeps a deleted document from being served for an hour
 * afterwards.
 */
export async function uploadEvidence(input: {
  userId: string;
  requestId: string;
  bytes: Uint8Array;
  declaredMime?: string;
  acknowledged: boolean;
}): Promise<Result> {
  if (!input.acknowledged) {
    return fail("Please read “Before you send anything” and tick the box.");
  }
  const inspected = inspectEvidence(input.bytes, input.declaredMime);
  if (!inspected.ok) return fail(inspected.reason);

  const path = `${input.userId}/${input.requestId}/${Crypto.randomUUID()}.${inspected.ext}`;
  const upload = await db().storage.from(EVIDENCE_BUCKET).upload(path, input.bytes, {
    contentType: inspected.mime,
    upsert: false,
    cacheControl: "0",
  });
  if (upload.error) {
    return fail("The file couldn't be saved. Check that the request is waiting for evidence.");
  }

  // `Uint8Array<ArrayBufferLike>` is wider than the DOM `BufferSource` the typings ask for
  // (it allows a SharedArrayBuffer). The picker never produces one, so a copy into a plain
  // ArrayBuffer-backed view is both correct and cheap at this size.
  const view = new Uint8Array(input.bytes);
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, view);
  const sha = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const { error } = await db().rpc("add_verification_evidence", {
    p_request: input.requestId,
    p_type: "official_attestation",
    p_path: path,
    p_mime: inspected.mime,
    p_size: input.bytes.length,
    p_sha256: sha,
    p_reference: null,
  });
  if (error) {
    await db().storage.from(EVIDENCE_BUCKET).remove([path]);
    return fail(dbError(error));
  }
  return ok(undefined);
}

/** A pasted share number or link. Stored as text; Medyra never fetches it. */
export async function addReference(input: {
  requestId: string;
  reference: string;
  acknowledged: boolean;
}): Promise<Result> {
  if (!input.acknowledged) {
    return fail("Please read “Before you send anything” and tick the box.");
  }
  const cleaned = cleanReference(input.reference);
  if (!cleaned.ok) return fail(cleaned.reason);
  const { error } = await db().rpc("add_verification_evidence", {
    p_request: input.requestId,
    p_type: "issuer_share_reference",
    p_path: null,
    p_mime: null,
    p_size: null,
    p_sha256: null,
    p_reference: cleaned.value,
  });
  if (error) return fail(dbError(error));
  return ok(undefined);
}

/**
 * Submits for review. The consent version comes from the policy row the member was actually
 * shown, and `submit_student_verification` refuses a version that is not the current one -- so a
 * stale screen cannot record consent to wording nobody read.
 *
 * The web also emails a "received" notice here. That needs the Resend key, so it stays on the
 * server; a submission from the app still gets the in-app status, and the reviewer's decision
 * email (also server-sent) arrives as usual.
 */
export async function submitVerification(input: {
  requestId: string;
  consentVersion: string;
  consented: boolean;
}): Promise<Result> {
  if (!input.consented) return fail("Please accept the consent statement.");
  if (!input.consentVersion) return fail("Something went wrong. Please try again.");
  const { error } = await db().rpc("submit_student_verification", {
    p_request: input.requestId,
    p_consent_version: input.consentVersion,
  });
  if (error) return fail(dbError(error));
  return ok(undefined);
}

/**
 * Withdraws an open request.
 *
 * The function marks the files due immediately; the client then deletes the objects, and
 * `clear_withdrawn_evidence` clears each record only for a file that is really gone. The member
 * is told whether everything went, because "withdrawn" and "your document is deleted" are
 * different promises and only one of them is certain here.
 */
export async function withdrawVerification(input: {
  requestId: string;
  paths: string[];
}): Promise<Result<{ filesDeleted: boolean }>> {
  const { error } = await db().rpc("withdraw_student_verification", {
    p_request: input.requestId,
  });
  if (error) return fail(dbError(error));

  let filesDeleted = true;
  if (input.paths.length > 0) {
    const removed = await db().storage.from(EVIDENCE_BUCKET).remove(input.paths);
    if (removed.error) filesDeleted = false;
  }
  const cleared = await db().rpc("clear_withdrawn_evidence", { p_request: input.requestId });
  if (cleared.error) filesDeleted = false;
  return ok({ filesDeleted });
}

/**
 * The storage paths of a request's files, for the withdraw step above. Read separately because
 * `fetchRequest` deliberately does not carry them into the UI -- a path is not something a screen
 * needs, and it is the one field in that table that points at a private object.
 */
export async function evidencePaths(requestId: string): Promise<string[]> {
  const { data } = await db()
    .from("student_verification_evidence")
    .select("private_storage_path")
    .eq("request_id", requestId)
    .is("deleted_at", null);
  return ((data ?? []) as { private_storage_path: string | null }[])
    .map((r) => r.private_storage_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
}
