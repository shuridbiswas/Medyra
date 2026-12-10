/**
 * Static inspection of an evidence file's real bytes, before it leaves the device.
 *
 * A copy of `src/features/student-verification/evidence.ts` on the web, with `Buffer` replaced by
 * a latin1 decode that works on Hermes. It accepts only a PDF, JPEG or PNG identified by its own
 * first bytes, within 5 MB, not truncated, and refuses PDFs carrying scripts, launch actions,
 * embedded files, XFA forms or encryption -- things this scan cannot look inside.
 *
 * **This is not the control.** It is a courtesy, so a member learns about a bad file in a second
 * rather than days later. The real check runs on the reviewer's side (`inspectEvidenceFile` ->
 * `set_evidence_scan`), precisely because any client could upload straight to Storage and skip
 * this. A file that fails there is quarantined permanently and cannot support an approval.
 *
 * This is also NOT antivirus. PDF features hidden inside compressed object streams are not seen,
 * on either platform. The upgrade path is the same for both: an antivirus or CDR service with
 * `EVIDENCE_AV_REQUIRED=true`, which keeps files unopened until one passes.
 */
export const EVIDENCE_BUCKET = "student-verification-evidence";
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export type InspectResult =
  | { ok: true; mime: "application/pdf" | "image/jpeg" | "image/png"; ext: "pdf" | "jpg" | "png" }
  | { ok: false; reason: string };

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

const RISKY_PDF = [
  "/JavaScript",
  "/JS",
  "/Launch",
  "/EmbeddedFile",
  "/Encrypt",
  "/RichMedia",
  "/XFA",
  "/OpenAction",
  "/AA",
  "/SubmitForm",
];

/**
 * Bytes to a latin1 string. One byte, one code unit -- which is what the token scan needs, and
 * what `Buffer.from(bytes).toString("latin1")` does on the web. Chunked because spreading a
 * five-million-element array into `fromCharCode` overflows the call stack.
 */
function latin1(bytes: Uint8Array): string {
  let out = "";
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

export function inspectEvidence(bytes: Uint8Array, declaredMime?: string): InspectResult {
  if (bytes.length === 0) return { ok: false, reason: "The file is empty." };
  if (bytes.length > MAX_EVIDENCE_BYTES) return { ok: false, reason: "The file is larger than 5 MB." };

  let detected: "application/pdf" | "image/jpeg" | "image/png" | null = null;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) detected = "application/pdf";
  else if (startsWith(bytes, [0xff, 0xd8, 0xff])) detected = "image/jpeg";
  else if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) detected = "image/png";
  if (!detected) return { ok: false, reason: "Only PDF, JPG and PNG files are accepted." };
  if (
    declaredMime &&
    declaredMime !== detected &&
    !(declaredMime === "image/jpg" && detected === "image/jpeg")
  ) {
    return { ok: false, reason: "The file type does not match its contents." };
  }

  if (detected === "application/pdf") {
    const text = latin1(bytes);
    if (!text.slice(-2048).includes("%%EOF")) {
      return { ok: false, reason: "The PDF looks damaged or incomplete." };
    }
    for (const token of RISKY_PDF) {
      // Names end at a delimiter, so "/JS" does not match "/JSON".
      if (new RegExp(`${token.replace("/", "\\/")}(?![A-Za-z0-9])`).test(text)) {
        return {
          ok: false,
          reason:
            "The PDF contains scripts, embedded files or encryption and cannot be inspected safely.",
        };
      }
    }
    return { ok: true, mime: detected, ext: "pdf" };
  }

  if (detected === "image/png") {
    const tail = latin1(bytes.subarray(-16));
    if (!tail.includes("IEND")) return { ok: false, reason: "The image looks damaged or incomplete." };
    return { ok: true, mime: detected, ext: "png" };
  }

  if (!(bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9)) {
    return { ok: false, reason: "The image looks damaged or incomplete." };
  }
  return { ok: true, mime: detected, ext: "jpg" };
}

/**
 * A pasted share number or link is stored as plain text only. Links must be https, and Medyra
 * never fetches one -- not on the server and certainly not from a phone.
 */
export function cleanReference(
  value: string,
): { ok: true; value: string } | { ok: false; reason: string } {
  const v = value.trim();
  if (v.length < 4 || v.length > 500) {
    return { ok: false, reason: "Enter the share number or link (4 to 500 characters)." };
  }
  if (/[\u0000-\u001f]/.test(v)) return { ok: false, reason: "That reference contains invalid characters." };
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https:\/\//i.test(v)) {
    return { ok: false, reason: "Only https links are accepted." };
  }
  return { ok: true, value: v };
}
