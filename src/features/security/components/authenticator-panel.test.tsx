import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthenticatorPanel } from "@/features/security/components/authenticator-panel";

vi.mock("@/features/security/authenticator-actions", () => ({
  confirmAuthenticator: vi.fn(),
  removeAuthenticator: vi.fn(),
  setReviewerRequirement: vi.fn(async () => ({ status: "error", message: "Something went wrong." })),
  startAuthenticatorSetup: vi.fn(async () => ({ ok: true, factorId: "f", qr: "data:image/svg+xml;utf-8,<svg/>", secret: "SETUPKEY" })),
}));

const app = { id: "a", label: "App 1, added 2026-12-08" };
const security = (required: boolean, confirmed: boolean, available = true) => ({ available, required, confirmed });

describe("AuthenticatorPanel", () => {
  it("walks a new administrator through setup, with no way to require it yet", async () => {
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[]} security={security(false, false)} />);
    expect(screen.queryByRole("button", { name: "Require the app for reviews" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Set up an authenticator app" }));
    expect(await screen.findByRole("img", { name: "QR code for your authenticator app" })).toBeTruthy();
    expect(screen.getByText("SETUPKEY")).toBeTruthy();
    expect(screen.getByLabelText("6-digit code from the app")).toBeTruthy();
  });

  it("asks for a code before anything can be changed", () => {
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[app]} security={security(true, false)} />);
    expect(screen.getByRole("button", { name: "Confirm code" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /requiring|Require/ })).toBeNull();
  });

  it("offers the switch, a spare app and removal once confirmed", () => {
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[app]} security={security(false, true)} />);
    expect(screen.getByRole("button", { name: "Require the app for reviews" })).toBeTruthy();
    expect(screen.getByRole("checkbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a backup app" })).toBeTruthy();
    expect(screen.getByRole("button", { name: `Remove ${app.label}` })).toBeTruthy();
  });

  it("offers to use the app at sign-in until it does", () => {
    const view = render(<AuthenticatorPanel screen="admin" signInWithApp={false} apps={[app]} security={security(false, true)} />);
    expect(screen.getByRole("heading", { name: "Use the app when you sign in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm code" })).toBeTruthy();
    view.unmount();
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[app]} security={security(false, true)} />);
    expect(screen.queryByRole("heading", { name: "Use the app when you sign in" })).toBeNull();
    expect(screen.getByText(/you are asked for a code from the app/)).toBeTruthy();
  });

  it("keeps the box ticked when turning the requirement on fails", async () => {
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[app]} security={security(false, true)} />);
    const box = screen.getByRole<HTMLInputElement>("checkbox");
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Require the app for reviews" }));
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(box.checked).toBe(true);
  });

  it("says plainly when the database change is missing", () => {
    render(<AuthenticatorPanel screen="admin" signInWithApp apps={[app]} security={security(false, true, false)} />);
    expect(screen.getByText(/has not been applied yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Require the app for reviews" })).toBeNull();
  });
});
