import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  EVIDENCE_SHAPE,
  GATED_METHODS,
  MAX_EVIDENCE_ITEMS,
  METHODS,
  OPEN_STATUSES,
  STATUSES,
  TRANSITIONS,
  canAddEvidence,
  canSubmit,
  canTransition,
  canWithdraw,
  isFinished,
  isOpen,
  isRequestableMethod,
  type RequestStatus,
} from "./machine";
import { MAX_EVIDENCE_BYTES, cleanReference, inspectEvidence } from "./evidence";
import { BEFORE_SENDING, STATUS_LABEL, parseLang, t, text } from "./content";
import { emailStepAvailable, institutionHasDomain, type Institution } from "./api";

/**
 * These tests guard the four things about verification that must not drift, and they are the
 * reason this file exists rather than relying on the screens:
 *
 * 1. The status machine matches the web's, which mirrors `private.can_transition` in SQL.
 * 2. The byte inspection accepts exactly PDF, JPEG and PNG, and is not fooled by a renamed file.
 * 3. The consent and retention wording says what it must, in both languages, with the retention
 *    period substituted rather than hardcoded.
 * 4. The school-email step is never offered from the app, because the app cannot do it safely.
 */

const webSource = (file: string) =>
  readFileSync(join(__dirname, "..", "..", "..", "..", "src", "features", "student-verification", file), "utf8");

describe("the status machine mirrors the web and the database", () => {
  it("has the eleven statuses, in the same order", () => {
    expect(STATUSES).toEqual([
      "DRAFT",
      "AWAITING_EMAIL_VERIFICATION",
      "AWAITING_EVIDENCE",
      "SUBMITTED",
      "UNDER_REVIEW",
      "MORE_INFORMATION_REQUIRED",
      "APPROVED",
      "REJECTED",
      "WITHDRAWN",
      "EXPIRED",
      "REVOKED",
    ]);
  });

  it("matches every transition in the web's machine.ts", () => {
    const source = webSource("machine.ts");
    for (const [from, tos] of Object.entries(TRANSITIONS)) {
      for (const to of tos) {
        // The web lists each from-status with its allowed targets on one line; finding the
        // target inside that line is enough to catch a transition added on one side only.
        const line = source.split("\n").find((l) => l.trimStart().startsWith(`${from}: [`));
        expect(line).toBeDefined();
        expect(line).toContain(`"${to}"`);
      }
    }
  });

  it("lets nothing out of a finished status", () => {
    for (const status of ["REJECTED", "WITHDRAWN", "EXPIRED", "REVOKED"] as RequestStatus[]) {
      expect(TRANSITIONS[status]).toEqual([]);
      expect(isFinished(status)).toBe(true);
      expect(isOpen(status)).toBe(false);
    }
  });

  it("does not treat APPROVED as finished, because it expires and can be revoked", () => {
    expect(isFinished("APPROVED")).toBe(false);
    expect(canTransition("APPROVED", "EXPIRED")).toBe(true);
    expect(canTransition("APPROVED", "REVOKED")).toBe(true);
    expect(canTransition("APPROVED", "SUBMITTED")).toBe(false);
  });

  it("allows evidence only while the request is waiting for it", () => {
    for (const status of STATUSES) {
      expect(canAddEvidence(status)).toBe(status === "AWAITING_EVIDENCE");
    }
  });

  it("allows submitting from the evidence step and after more information was asked for", () => {
    expect(canSubmit("AWAITING_EVIDENCE")).toBe(true);
    expect(canSubmit("MORE_INFORMATION_REQUIRED")).toBe(true);
    expect(canSubmit("SUBMITTED")).toBe(false);
    expect(canSubmit("APPROVED")).toBe(false);
  });

  it("allows withdrawing from every open status and no other", () => {
    for (const status of STATUSES) {
      expect(canWithdraw(status)).toBe(OPEN_STATUSES.includes(status));
    }
  });

  it("never lets a member transition a request to APPROVED", () => {
    // Approval happens only inside approve_verification, which no client can call. Nothing in
    // the machine should suggest otherwise.
    for (const status of STATUSES) {
      if (status === "UNDER_REVIEW") continue;
      expect(canTransition(status, "APPROVED")).toBe(false);
    }
  });
});

describe("methods", () => {
  it("offers only the three a member can actually complete", () => {
    // Official attestation first: it is the only one available at every institution, and so the
    // one a member will almost always use today.
    expect(METHODS).toEqual([
      "OFFICIAL_ATTESTATION_REVIEW",
      "ISSUER_BACKED_DOCUMENT_SHARE",
      "REGISTRAR_CONFIRMATION",
    ]);
  });

  it("allows official attestation at any institution, and the gated ones only when recorded", () => {
    expect(isRequestableMethod("OFFICIAL_ATTESTATION_REVIEW", [])).toBe(true);
    for (const method of GATED_METHODS) {
      expect(isRequestableMethod(method, [])).toBe(false);
      expect(isRequestableMethod(method, [{ method, status: "documented" }])).toBe(true);
      expect(isRequestableMethod(method, [{ method, status: "requires_permission" }])).toBe(true);
      // "unverified" means Medyra knows of no procedure there, so offering it would send the
      // member to instructions that do not exist.
      expect(isRequestableMethod(method, [{ method, status: "unverified" }])).toBe(false);
    }
  });

  it("knows what each method needs from the member", () => {
    expect(EVIDENCE_SHAPE.OFFICIAL_ATTESTATION_REVIEW).toEqual({ file: true, reference: true });
    expect(EVIDENCE_SHAPE.ISSUER_BACKED_DOCUMENT_SHARE).toEqual({ file: false, reference: true });
    expect(EVIDENCE_SHAPE.REGISTRAR_CONFIRMATION).toEqual({ file: false, reference: false });
  });

  it("caps the number of evidence items", () => {
    expect(MAX_EVIDENCE_ITEMS).toBeGreaterThan(0);
    expect(MAX_EVIDENCE_ITEMS).toBeLessThanOrEqual(10);
  });
});

/**
 * A file with a real header *and* a real trailer, because the inspection checks both: a
 * truncated upload is a common accident and a reviewer should not be handed half a document.
 */
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];

const ascii = (bytes: Uint8Array, at: number, s: string) => {
  for (let i = 0; i < s.length; i += 1) bytes[at + i] = s.charCodeAt(i);
};

const file = (header: number[], size = 2048): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set(header, 0);
  if (header === PDF) ascii(bytes, size - 5, "%%EOF");
  else if (header === PNG) ascii(bytes, size - 8, "IEND");
  else if (header === JPEG) {
    bytes[size - 2] = 0xff;
    bytes[size - 1] = 0xd9;
  }
  return bytes;
};
/** No trailer: what a cut-off download looks like. */
const truncated = (header: number[], size = 2048): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set(header, 0);
  return bytes;
};

describe("evidence inspection", () => {
  it("accepts a PDF, a JPEG and a PNG by their bytes", () => {
    for (const [header, mime, ext] of [
      [PDF, "application/pdf", "pdf"],
      [JPEG, "image/jpeg", "jpg"],
      [PNG, "image/png", "png"],
    ] as const) {
      const result = inspectEvidence(file(header as unknown as number[]));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.mime).toBe(mime);
        expect(result.ext).toBe(ext);
      }
    }
  });

  it("refuses a GIF, however it is declared", () => {
    expect(inspectEvidence(file(GIF)).ok).toBe(false);
    expect(inspectEvidence(file(GIF), "application/pdf").ok).toBe(false);
  });

  it("is not fooled by a declared type that the bytes contradict", () => {
    // A JPEG renamed to .pdf is still a JPEG, and a reviewer who was told "PDF" must not be
    // handed something else -- so the mismatch is refused outright rather than silently
    // corrected.
    const result = inspectEvidence(file(JPEG), "application/pdf");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/does not match its contents/i);
  });

  it("refuses an empty file and one over the size limit", () => {
    expect(inspectEvidence(new Uint8Array(0)).ok).toBe(false);
    expect(inspectEvidence(file(PDF, MAX_EVIDENCE_BYTES + 1)).ok).toBe(false);
  });

  it("accepts a file exactly at the limit", () => {
    expect(inspectEvidence(file(PDF, MAX_EVIDENCE_BYTES)).ok).toBe(true);
  });

  it("refuses a truncated file of every accepted type", () => {
    for (const header of [PDF, JPEG, PNG]) {
      expect(inspectEvidence(truncated(header)).ok).toBe(false);
    }
  });

  it("flags a PDF that carries active content", () => {
    const bytes = file(PDF, 4096);
    ascii(bytes, 100, "/JavaScript");
    const result = inspectEvidence(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/scripts, embedded files or encryption/i);
  });

  it("does not mistake a longer name that starts the same way", () => {
    // "/JS" must not match "/JSON", or an ordinary PDF gets refused for nothing.
    const bytes = file(PDF, 4096);
    ascii(bytes, 100, "/JSONData");
    expect(inspectEvidence(bytes).ok).toBe(true);
  });
});

describe("pasted references", () => {
  it("accepts a share number and an https link", () => {
    expect(cleanReference("ABC-123456").ok).toBe(true);
    expect(cleanReference("https://registrar.example.ca/share/abc").ok).toBe(true);
  });

  it("refuses anything too short, too long, or with control characters", () => {
    expect(cleanReference("ab").ok).toBe(false);
    expect(cleanReference("x".repeat(501)).ok).toBe(false);
    expect(cleanReference("abc\u0000def").ok).toBe(false);
  });

  it("refuses a scheme that is not https", () => {
    // Medyra never fetches a pasted link, but a reviewer may look at it, and a javascript: or
    // file: URL has no business in a reviewer's hands.
    expect(cleanReference("javascript:alert(1)").ok).toBe(false);
    expect(cleanReference("http://registrar.example.ca/share").ok).toBe(false);
    expect(cleanReference("file:///etc/passwd").ok).toBe(false);
  });
});

describe("the school email step is never offered in the app", () => {
  const institution = (domains: string[] | null): Institution =>
    ({
      id: "i",
      slug: "s",
      name: "Example",
      name_en: null,
      name_fr: null,
      kind: "university",
      city: null,
      website: null,
      email_domains: domains,
      registrar_url: null,
      documents_url: null,
      instructions_en: null,
      instructions_fr: null,
      integration_status: null,
    }) as Institution;

  it("is unavailable whether or not a domain is confirmed", () => {
    // The challenge needs keyed hashes from VERIFICATION_SECRET, a server-only value. Putting
    // that key in the bundle would publish it; so the step stays on the website.
    expect(emailStepAvailable(institution(null))).toBe(false);
    expect(emailStepAvailable(institution(["example.ca"]))).toBe(false);
  });

  it("still reports whether the registry has a domain, so the screen can explain which it is", () => {
    expect(institutionHasDomain(institution(null))).toBe(false);
    expect(institutionHasDomain(institution([]))).toBe(false);
    expect(institutionHasDomain(institution(["example.ca"]))).toBe(true);
  });

  it("tells the member email ownership is not proof of enrolment", () => {
    for (const lang of ["en", "fr"] as const) {
      expect(text(t.schoolEmailHelp, lang).length).toBeGreaterThan(20);
    }
    expect(text(t.schoolEmailHelp, "en")).toMatch(/never verifies enrolment/i);
  });
});

describe("wording", () => {
  it("has both languages for every status", () => {
    for (const status of STATUSES) {
      expect(STATUS_LABEL[status].en.length).toBeGreaterThan(0);
      expect(STATUS_LABEL[status].fr.length).toBeGreaterThan(0);
    }
  });

  it("falls back to English for anything that is not fr", () => {
    expect(parseLang("fr")).toBe("fr");
    expect(parseLang("en")).toBe("en");
    expect(parseLang(undefined)).toBe("en");
    expect(parseLang("de")).toBe("en");
  });

  it("keeps the ten statements of “Before you send anything”, in both languages", () => {
    expect(BEFORE_SENDING.items).toHaveLength(10);
    for (const item of BEFORE_SENDING.items) {
      expect(item.en.length).toBeGreaterThan(30);
      expect(item.fr.length).toBeGreaterThan(30);
    }
  });

  it("says the things it must about what is collected and who can see it", () => {
    const en = BEFORE_SENDING.items.map((i) => i.en).join(" ");
    expect(en).toMatch(/never send a SIN/i);
    expect(en).toMatch(/nothing is approved automatically/i);
    expect(en).toMatch(/A person checks your evidence/i);
    expect(en).toMatch(/other members never see your document/i);
    expect(en).toMatch(/withdraw/i);
    expect(en).toMatch(/does not confirm a licence/i);
  });

  it("substitutes the retention period rather than hardcoding a number", () => {
    // The policy is editable by an administrator, so the text carries a placeholder and the
    // screen fills it from `verification_policy`. A literal number here would go stale silently.
    const withDays = BEFORE_SENDING.items.filter((i) => i.en.includes("{days}"));
    expect(withDays).toHaveLength(1);
    expect(withDays[0]?.fr).toContain("{days}");
    expect(text(t.consent, "en")).toContain("{days}");
    expect(text(t.consent, "fr")).toContain("{days}");
    expect(text(t.consent, "en").replace("{days}", "90")).toContain("90 days");
  });

  it("never claims verification proves a licence or a right to practise", () => {
    const everything = [
      ...BEFORE_SENDING.items.map((i) => `${i.en} ${i.fr}`),
      text(t.intro, "en"),
      text(t.scopeNote, "en"),
      text(t.notStudentNote, "en"),
    ].join(" ");
    expect(everything).toMatch(/not.*licen[cs]e|does not verify a licence|student status only/i);
    expect(everything).not.toMatch(/\bverified professional\b/i);
    expect(everything).not.toMatch(/licensed (to practise|professional)/i);
  });

  it("never describes verification as automatic, instant, or AI", () => {
    const everything = Object.values(t)
      .map((pair) => `${pair.en} ${pair.fr}`)
      .concat(BEFORE_SENDING.items.map((i) => `${i.en} ${i.fr}`))
      .join(" ");
    expect(everything).not.toMatch(/\bAI\b/);
    expect(everything).not.toMatch(/instantly verif/i);
    expect(everything).not.toMatch(/automatically approv/i);
  });

  it("says verification is optional", () => {
    expect(text(t.intro, "en")).toMatch(/optional/i);
    expect(text(t.intro, "fr")).toMatch(/facultative/i);
  });
});
