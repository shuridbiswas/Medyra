import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EvidenceAuthenticity } from "./evidence-authenticity";

vi.mock("@/features/student-verification/admin-actions", () => ({ recordEvidenceAuthenticity: vi.fn() }));

const props = { requestId: "r1", evidenceId: "e1" };

describe("EvidenceAuthenticity", () => {
  it("offers a labelled choice while the request is under review", () => {
    render(<EvidenceAuthenticity {...props} finding="NOT_CHECKED" underReview />);
    expect(screen.getByText("Not recorded yet")).toBeInTheDocument();
    expect(screen.getByLabelText("How do you know?")).toBeRequired();
    expect(screen.getByRole("button", { name: "Save finding" })).toBeInTheDocument();
  });

  it("shows the saved finding and no form once the review is over", () => {
    render(<EvidenceAuthenticity {...props} finding="REGISTRAR_CONFIRMED" underReview={false} />);
    expect(screen.getByText("The registrar confirmed it")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
