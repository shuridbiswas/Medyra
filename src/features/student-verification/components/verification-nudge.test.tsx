import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VerificationNudge } from "@/features/student-verification/components/verification-nudge";

describe("VerificationNudge", () => {
  it("tells an unverified student what others see and where to verify, with no way to dismiss it", () => {
    render(<VerificationNudge nudge={{ kind: "unverified" }} />);
    expect(screen.getByRole("region", { name: "You are not verified yet" })).toBeInTheDocument();
    expect(screen.getByText(/may be less likely to trust what you share/i)).toBeInTheDocument();
    expect(screen.getByText(/confirms that you are a student/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Verify now" })).toHaveAttribute("href", "/verification/student");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("never claims the badge makes someone a trusted person", () => {
    const { container } = render(<VerificationNudge nudge={{ kind: "unverified" }} />);
    expect(container.textContent).not.toMatch(/trusted (person|member)/i);
  });

  it("sends an unfinished or returned request back to that request", () => {
    const { rerender } = render(<VerificationNudge nudge={{ kind: "unfinished", requestId: "r1" }} />);
    expect(screen.getByRole("link", { name: "Finish verification" })).toHaveAttribute("href", "/verification/student?request=r1");
    rerender(<VerificationNudge nudge={{ kind: "more_info", requestId: "r2" }} />);
    expect(screen.getByRole("link", { name: "Add what is missing" })).toHaveAttribute("href", "/verification/student?request=r2");
  });

  it("does not ask again while a reviewer has the request", () => {
    render(<VerificationNudge nudge={{ kind: "waiting" }} />);
    expect(screen.queryByRole("link", { name: "Verify now" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View status" })).toHaveAttribute("href", "/verification/student/status");
  });
});
