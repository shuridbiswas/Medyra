// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFormData } from "@/test/mocks";

const REQ = "33333333-3333-4333-8333-333333333333";
const INST = "44444444-4444-4444-8444-444444444444";
const EVIDENCE = "55555555-5555-4555-8555-555555555555";
const ME = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";

class Redirect extends Error {
  constructor(public url: string) {
    super(url);
  }
}

const rpc = vi.fn(async () => ({ data: null, error: null }));
const download = vi.fn();
const recordDocumentAnalysis = vi.fn(async (...args: unknown[]) => String(args.length));
const reportError = vi.fn();
const parse = vi.fn();
let rows: Record<string, unknown> = {};
let limit: { ok: true } | { ok: false; message: string } = { ok: true };

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => limit }));
vi.mock("@/lib/monitoring/report", () => ({ reportError }));
vi.mock("@/lib/email/send", () => ({ sendToAddress: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ user: { id: ME }, profile: { id: ME } }) }));
vi.mock("@/features/verification/server/trusted-writer", () => ({ recordDocumentAnalysis }));
// The real reader runs; only the network client is replaced.
vi.mock("@anthropic-ai/sdk", async (original) => {
  const actual = await original<{ default: typeof Anthropic }>();
  const Real = actual.default;
  class Fake {
    static AuthenticationError = Real.AuthenticationError;
    static RateLimitError = Real.RateLimitError;
    static APIError = Real.APIError;
    static APIConnectionError = Real.APIConnectionError;
    static options: unknown;
    messages = { parse };
    constructor(options: unknown) {
      Fake.options = options;
    }
  }
  return { ...actual, default: Fake };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        not: () => chain,
        maybeSingle: async () => ({ data: rows[table] ?? null }),
        then: (done: (r: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(done),
      };
      return chain;
    },
    storage: { from: () => ({ download }) },
  }),
}));

const admin = await import("@/features/student-verification/admin-actions");
const { readDocument } = await import("./ai-reader");
const { documentAiState, isTestMember } = await import("./ai-config");
const { suggest } = await import("./suggestion");
const { baseSentryOptions } = await import("@/lib/monitoring/config");

/** The smallest bytes the file inspection accepts as a PDF. A made-up document. */
const PDF = new TextEncoder().encode("%PDF-1.4\nTEST ONLY: fictional enrolment letter\n%%EOF\n");

const reply = (over: Record<string, unknown> = {}) => ({
  stop_reason: "end_turn",
  model: "claude-opus-5-5",
  parsed_output: {
    documentType: "current_enrollment",
    language: "fr",
    issuerName: "Université Fictive",
    studentName: "Camille Test",
    claimedEnrollmentStatus: "current",
    termStart: "2026-09-01",
    termEnd: "2027-04-30",
    exactProgramName: "Sciences infirmières",
    mentionsHealthcareWordsOnly: false,
    concerns: [],
    ...over,
  },
});

async function noticeOf(fn: () => Promise<void>): Promise<URLSearchParams> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof Redirect) return new URL(e.url, "http://x").searchParams;
    throw e;
  }
  throw new Error("expected a redirect");
}
const run = () => noticeOf(() => admin.runDocumentCheck(makeFormData({ requestId: REQ, evidenceId: EVIDENCE })));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("DOCUMENT_AI_API_KEY", "test-key");
  vi.stubEnv("VERIFICATION_WRITER_KEY", "w".repeat(40));
  vi.stubEnv("DOCUMENT_AI_TEST_USERNAMES", "camille_test, other_test");
  limit = { ok: true };
  rows = {
    student_verification_requests: { user_id: MEMBER, institution_id: INST, status: "UNDER_REVIEW", assigned_to: ME },
    profiles: { username: "camille_test", first_name: "Camille", last_name: "Test" },
    student_verification_evidence: { private_storage_path: `${MEMBER}/a.pdf`, mime_type: "application/pdf", scan_status: "static_ok" },
    academic_institutions: { name: "Université Fictive", name_en: "Fictional University", name_fr: "Université Fictive" },
    academic_programs: [
      { id: "p1", institution_id: INST, official_name: "Sciences infirmières", name_fr: null, aliases: [], classification: "direct_entry_professional" },
    ],
  };
  download.mockResolvedValue({ data: new Blob([PDF]), error: null });
  parse.mockResolvedValue(reply());
});

describe("whose documents may be sent", () => {
  it("is off unless every setting exists, and always off on the live site", () => {
    const all = { apiKey: "k", writerKey: "w".repeat(32), testUsernames: "camille_test" };
    expect(documentAiState(all)).toEqual({ ready: true });
    for (const missing of [{ ...all, apiKey: "" }, { ...all, writerKey: "short" }, { ...all, testUsernames: " " }, { ...all, appEnv: "production" }]) {
      expect(documentAiState(missing).ready).toBe(false);
    }
    expect(isTestMember("Camille_Test", all)).toBe(true);
    expect(isTestMember("someone_real", all)).toBe(false);
    expect(isTestMember(null, all)).toBe(false);
  });

  it("never downloads or sends the file of a member who is not on the test list", async () => {
    rows.profiles = { username: "a_real_person", first_name: "Real", last_name: "Person" };
    expect((await run()).get("error")).toMatch(/not sent/i);
    expect(download).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
  });

  it.each([
    ["no key", () => vi.stubEnv("DOCUMENT_AI_API_KEY", "")],
    ["the live site", () => vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production")],
    ["a rate limit", () => (limit = { ok: false, message: "Please wait." })],
    ["another reviewer's request", () => (rows.student_verification_requests = { user_id: MEMBER, institution_id: INST, status: "UNDER_REVIEW", assigned_to: MEMBER })],
    ["an uninspected file", () => (rows.student_verification_evidence = { private_storage_path: "x", mime_type: "application/pdf", scan_status: "pending" })],
  ])("sends nothing with %s", async (_name, arrange) => {
    arrange();
    expect((await run()).get("error")).toBeTruthy();
    expect(parse).not.toHaveBeenCalled();
    expect(recordDocumentAnalysis).not.toHaveBeenCalled();
  });
});

describe("running the check", () => {
  it("sends only the file, matches names here and stores no name", async () => {
    expect((await run()).get("notice")).toMatch(/reading aid/i);

    const request = parse.mock.calls[0][0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.messages[0].content[0]).toMatchObject({ type: "document", source: { media_type: "application/pdf" } });
    // The member's name never goes to the model.
    expect(JSON.stringify(request.messages[0].content[1]) + request.system).not.toContain("Camille");
    expect(recordDocumentAnalysis).toHaveBeenCalledWith(
      EVIDENCE,
      expect.objectContaining({ documentType: "current_enrollment", termEnd: "2027-04-30" }),
      { programId: "p1", institutionId: INST, nameMatch: "matched" },
    );
    // The check approves nothing and changes no checklist.
    expect(rpc).not.toHaveBeenCalled();
  });

  it("pins the host and key so no other setting can redirect a student's file", async () => {
    await run();
    const Fake = (await import("@anthropic-ai/sdk")).default as unknown as { options: Record<string, unknown> };
    expect(Fake.options).toMatchObject({ apiKey: "test-key", authToken: null, baseURL: "https://api.anthropic.com", logLevel: "off" });
  });

  it("does not match a different school or name", async () => {
    parse.mockResolvedValue(reply({ issuerName: "Another College", studentName: "Somebody Else", exactProgramName: "Medicine" }));
    await run();
    expect(recordDocumentAnalysis.mock.calls[0][2]).toEqual({ programId: null, institutionId: null, nameMatch: "mismatch" });
  });

  it.each([
    ["refuses", () => parse.mockResolvedValue({ ...reply(), stop_reason: "refusal" }), /declined/i],
    ["is cut off", () => parse.mockResolvedValue({ ...reply(), stop_reason: "max_tokens" }), /complete/i],
    ["returns something else", () => parse.mockResolvedValue({ stop_reason: "end_turn", model: "m", parsed_output: { approve: true } }), /complete/i],
    ["answers with an error", () => parse.mockRejectedValue(new Anthropic.APIError(500, {}, "secret document text", new Headers())), /returned an error \(500\)/i],
    ["cannot be reached", () => parse.mockRejectedValue(new Anthropic.APIConnectionError({ message: "secret document text" })), /could not connect/i],
  ])("stores nothing when the model %s", async (_name, arrange, message) => {
    arrange();
    expect((await run()).get("error")).toMatch(message);
    expect(recordDocumentAnalysis).not.toHaveBeenCalled();
    expect(String(reportError.mock.calls[0]?.[1])).not.toContain("secret document text");
  });

  it("says so when the result cannot be saved", async () => {
    recordDocumentAnalysis.mockRejectedValueOnce(new Error("document_record_42501"));
    expect((await run()).get("error")).toMatch(/VERIFICATION_WRITER_KEY/);
  });

  it("drops dates it cannot trust instead of storing them", async () => {
    const outcome = await readDocument(
      { bytes: PDF, mime: "application/pdf" },
      { apiKey: "k", today: "2026-12-07", client: { messages: { parse: vi.fn().mockResolvedValue(reply({ termStart: "2027-05-01", termEnd: "2026-02-30" })) } } },
    );
    expect(outcome).toMatchObject({ status: "read", analysis: { termStart: null, termEnd: null, ambiguityFlags: ["dates_unclear"] } });
  });

  it("keeps AI inputs and replies out of error reporting", () => {
    expect(baseSentryOptions().dataCollection.genAI).toEqual({ inputs: false, outputs: false });
  });
});

describe("the reviewer's finding", () => {
  it("saves only a listed finding, through the database function", async () => {
    await noticeOf(() => admin.recordAuthenticity(makeFormData({ requestId: REQ, analysisId: EVIDENCE, state: "APPROVED" })));
    expect(rpc).not.toHaveBeenCalled();
    await noticeOf(() => admin.recordAuthenticity(makeFormData({ requestId: REQ, analysisId: EVIDENCE, state: "UNVERIFIABLE" })));
    expect(rpc).toHaveBeenCalledWith("set_document_authenticity", { p_analysis: EVIDENCE, p_state: "UNVERIFIABLE" });
    await noticeOf(() => admin.copyAnalysisToChecklist(makeFormData({ requestId: REQ })));
    expect(rpc).toHaveBeenLastCalledWith("apply_document_analysis_to_review", { p_request: REQ });
  });
});

describe("suggestion", () => {
  const row = {
    id: "a", evidence_id: EVIDENCE, document_type: "current_enrollment", language: "fr", claimed_status: "current",
    term_start: "2026-09-01", term_end: "2027-04-30", matched_program_id: null, matched_institution_id: INST,
    name_match: "matched", authenticity: "NOT_CHECKED", ambiguity_flags: [] as string[], model_version: "m", updated_at: "",
  };
  const ctx = { institutionId: INST, requestedProgramId: null, today: "2026-12-07" };

  it("sorts documents into looks fine, closer look and does not qualify", () => {
    expect(suggest(row, ctx)).toEqual({ verdict: "looks_fine", reasons: [] });
    expect(suggest({ ...row, name_match: "ambiguous", ambiguity_flags: ["possible_editing"] }, ctx).verdict).toBe("closer_look");
    expect(suggest(row, { ...ctx, requestedProgramId: "p1" }).reasons).toContain("The requested program was not found");
    expect(suggest({ ...row, term_end: "2026-05-01" }, ctx).verdict).toBe("does_not_qualify");
    expect(suggest({ ...row, document_type: "admission" }, ctx).verdict).toBe("does_not_qualify");
  });
});
