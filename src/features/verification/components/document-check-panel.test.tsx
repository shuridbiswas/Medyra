import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/student-verification/admin-actions", () => ({
  runDocumentCheck: vi.fn(),
  recordAuthenticity: vi.fn(),
  copyAnalysisToChecklist: vi.fn(),
}));

const { DocumentCheckPanel } = await import("./document-check-panel");

const base = {
  requestId: "r", evidenceId: "e", analysis: null, underReview: true, inspected: true, availability: null,
  institutionId: "i", requestedProgramId: null, today: "2026-12-07",
};
const analysis = {
  id: "a", evidence_id: "e", document_type: "current_enrollment", language: "fr", claimed_status: "current",
  term_start: "2026-09-01", term_end: "2027-04-30", matched_program_id: null, matched_institution_id: "i",
  name_match: "matched", authenticity: "NOT_CHECKED", ambiguity_flags: [], model_version: "claude-opus-5-5", updated_at: "",
};

describe("AI check panel", () => {
  it("offers the button only for an inspected file the check may read", () => {
    const { rerender } = render(<DocumentCheckPanel {...base} />);
    expect(screen.getByRole("button", { name: "Run AI check" })).toBeInTheDocument();
    expect(screen.getByText(/never approves anyone/i)).toBeInTheDocument();

    rerender(<DocumentCheckPanel {...base} inspected={false} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/inspect the file first/i)).toBeInTheDocument();

    rerender(<DocumentCheckPanel {...base} availability="Not available for this member." />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Not available for this member.")).toBeInTheDocument();
  });

  it("shows a suggestion and leaves genuineness to the reviewer, with no approve button", () => {
    render(<DocumentCheckPanel {...base} analysis={analysis} />);
    expect(screen.getByText("Suggestion: Looks fine")).toBeInTheDocument();
    expect(screen.getByText("Not recorded yet")).toBeInTheDocument();
    expect(screen.getByLabelText(/is it genuine/i)).toHaveValue("");
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("is read-only once the request is decided, and absent if nothing was ever run", () => {
    const { container, rerender } = render(<DocumentCheckPanel {...base} underReview={false} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DocumentCheckPanel {...base} underReview={false} analysis={analysis} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
