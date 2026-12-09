import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { InstitutionRow, RequestRow } from "@/features/student-verification/types";

vi.mock("@/features/student-verification/actions", () => ({
  addReference: vi.fn(),
  confirmInstitutionalCode: vi.fn(),
  sendInstitutionalCode: vi.fn(),
  skipEmailStep: vi.fn(),
  startVerification: vi.fn(),
  submitVerification: vi.fn(),
  uploadEvidence: vi.fn(),
  withdrawVerification: vi.fn(),
}));

const { RequestPanel } = await import("@/features/student-verification/components/wizard");

const institution = { id: "i1", name_en: "Fictional University", name_fr: "Université fictive", email_domains: [] } as unknown as InstitutionRow;
const request = (over: Partial<RequestRow> = {}) =>
  ({ id: "r1", status: "AWAITING_EVIDENCE", method: "OFFICIAL_ATTESTATION_REVIEW", program: null, ...over }) as unknown as RequestRow;

const panel = (over: Partial<RequestRow> = {}, lang: "en" | "fr" = "en") =>
  render(
    <RequestPanel request={request(over)} institution={institution} evidence={[]} consentVersion="v1" retentionDays={45} lang={lang} />,
  );

describe("what a member acknowledges before sending evidence", () => {
  it("states the facts before the first place anything can be sent", () => {
    const { container } = panel();
    const notice = screen.getByRole("region", { name: "Before you send anything" });
    const words = notice.textContent ?? "";
    for (const fact of [
      /SIN/,
      /reviewer who takes your request can open/i,
      /a person makes the decision/i,
      /other members/i,
      /45 days/,
      /not automatic yet/i,
      /withdraw/i,
      /does not confirm a licence/i,
      /draft/i,
    ]) {
      expect(words).toMatch(fact);
    }
    const html = container.innerHTML;
    expect(html.indexOf("Before you send anything")).toBeLessThan(html.indexOf('type="file"'));
  });

  it("will not send a file or a reference until the box is ticked", () => {
    const { container } = panel();
    const boxes = screen.getAllByRole("checkbox", { name: /i have read “before you send anything”/i });
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box).toBeRequired();
      expect(box).toHaveAttribute("name", "acknowledged");
      expect(box).not.toBeChecked();
    }
    const fileForm = container.querySelector('input[type="file"]')!.closest("form")!;
    expect(within(fileForm).getByRole("checkbox")).toHaveAttribute("name", "acknowledged");
  });

  it("is there in French, and also when there is nothing to upload", () => {
    const { unmount } = panel({}, "fr");
    expect(screen.getByRole("region", { name: "Avant d'envoyer quoi que ce soit" })).toBeInTheDocument();
    unmount();
    panel({ method: "REGISTRAR_CONFIRMATION" });
    expect(screen.getByRole("region", { name: "Before you send anything" })).toBeInTheDocument();
  });

  it("is not shown once there is nothing left to send", () => {
    panel({ status: "UNDER_REVIEW" });
    expect(screen.queryByRole("region", { name: "Before you send anything" })).not.toBeInTheDocument();
  });
});
