import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  sendEmailCode: vi.fn(),
  verifyEmailCode: vi.fn(),
  verifyAppCode: vi.fn(),
  reauthenticate: vi.fn(),
  signOutOtherDevices: vi.fn(),
  signOutEverywhere: vi.fn(),
}));
vi.mock("@/features/security/actions", () => actions);

const { AppCodeForm, EmailCodeForm, ReauthForm } = await import("@/features/security/components/code-forms");
const { AuthenticatorCard } = await import("@/features/security/components/authenticator-card");
const { SessionsPanel } = await import("@/features/security/components/sessions-panel");

beforeEach(() => {
  vi.clearAllMocks();
  actions.sendEmailCode.mockResolvedValue({ ok: true, sentTo: "a•••n@example.com", minutes: 10 });
  actions.verifyEmailCode.mockResolvedValue({ status: "idle" });
  actions.signOutOtherDevices.mockResolvedValue({ ok: true });
});

describe("AuthenticatorCard", () => {
  it("leads to the page that sets up the app, and says which step sign-in uses", () => {
    const view = render(<AuthenticatorCard linked={false} href="/settings/authenticator" />);
    expect(screen.getByRole("link", { name: "Set up an authenticator app" })).toHaveAttribute("href", "/settings/authenticator");
    expect(screen.getByText(/emails you a code/i)).toBeInTheDocument();
    view.unmount();
    render(<AuthenticatorCard linked href="/admin/security" />);
    expect(screen.getByText(/asks for a code from your phone app/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage your authenticator app" })).toHaveAttribute("href", "/admin/security");
  });
});

describe("remembering this device", () => {
  it("is offered, unticked, only when the account may use it, on both code screens", async () => {
    const view = render(<AppCodeForm canTrust />);
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: /don't ask again on this device for 30 days/i });
    expect(box.checked).toBe(false);
    expect(box).toHaveAttribute("name", "trust");
    view.unmount();
    const emailed = render(<EmailCodeForm canTrust />);
    expect(screen.getByRole("checkbox", { name: /for 30 days/i })).toBeInTheDocument();
    emailed.unmount();
    render(<AppCodeForm />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("AppCodeForm", () => {
  it("emails nothing unless the member asks for an email instead", async () => {
    render(<AppCodeForm next="/network" />);
    expect(screen.getByLabelText(/6-digit code from the app/i)).toBeInTheDocument();
    expect(actions.sendEmailCode).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /email me a code instead/i }));
    await waitFor(() => expect(actions.sendEmailCode).toHaveBeenCalledTimes(1));
  });
});

describe("EmailCodeForm", () => {
  /**
   * The automatic first send runs inside startTransition, and "Send a new code" is disabled while a
   * send is in flight. The "We emailed..." text appears as soon as setSent renders, which can be a
   * tick before the transition finishes, so the button is sometimes still disabled at that moment
   * (measured: 6 of 25 renders). userEvent does not dispatch to a disabled element, so clicking
   * then is silently swallowed and the resend never happens. Wait for the button the way a person
   * would: until it can actually be pressed.
   */
  const clickResend = async (user: ReturnType<typeof userEvent.setup>) => {
    const button = screen.getByRole("button", { name: /send a new code/i });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
  };

  it("emails a code as soon as it opens, exactly once, and says where it went", async () => {
    render(<EmailCodeForm next="/network" />);
    expect(await screen.findByText(/we emailed a 6-digit code to a•••n@example\.com/i)).toBeInTheDocument();
    expect(screen.getByText(/works for 10 minutes/i)).toBeInTheDocument();
    expect(actions.sendEmailCode).toHaveBeenCalledTimes(1);
  });

  it("collects a numeric one-time code and keeps the return address", async () => {
    render(<EmailCodeForm next="/network" />);
    const input = screen.getByLabelText(/6-digit code/i);
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("maxlength", "6");
    expect(document.querySelector("input[name=next]")).toHaveValue("/network");
    await screen.findByText(/we emailed/i);
  });

  it("shows why a code could not be sent, without exposing anything else", async () => {
    actions.sendEmailCode.mockResolvedValue({ ok: false, error: "We couldn't send the email right now. Please try again in a few minutes." });
    render(<EmailCodeForm />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't send the email/i);
    expect(screen.queryByText(/we emailed a 6-digit code/i)).not.toBeInTheDocument();
  });

  it("can send a new code and confirms it", async () => {
    const user = userEvent.setup();
    render(<EmailCodeForm />);
    await screen.findByText(/we emailed/i);
    await clickResend(user);
    expect(actions.sendEmailCode).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/a new code is on its way/i)).toBeInTheDocument();
  });

  it("shows the cooldown message when a new code is asked for too soon", async () => {
    const user = userEvent.setup();
    render(<EmailCodeForm />);
    await screen.findByText(/we emailed/i);
    actions.sendEmailCode.mockResolvedValue({ ok: false, error: "A code was just sent. Please wait a minute before asking for another." });
    await clickResend(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(/wait a minute/i);
  });

  it("submits the entered code to the verification action", async () => {
    const user = userEvent.setup();
    render(<EmailCodeForm next="/network" />);
    await screen.findByText(/we emailed/i);
    await user.type(screen.getByLabelText(/6-digit code/i), "482910");
    await user.click(screen.getByRole("button", { name: /confirm/i }));
    await waitFor(() => expect(actions.verifyEmailCode).toHaveBeenCalled());
    const formData = actions.verifyEmailCode.mock.calls[0][1] as FormData;
    expect(formData.get("code")).toBe("482910");
    expect(formData.get("next")).toBe("/network");
  });

  it("shows a wrong-code error from the server", async () => {
    const user = userEvent.setup();
    actions.verifyEmailCode.mockResolvedValue({ status: "error", message: "That code didn't work. Check the newest email and try again." });
    render(<EmailCodeForm />);
    await screen.findByText(/we emailed/i);
    await user.type(screen.getByLabelText(/6-digit code/i), "000000");
    await user.click(screen.getByRole("button", { name: /confirm/i }));
    expect(await screen.findByText(/didn't work/i)).toBeInTheDocument();
  });
});

describe("ReauthForm", () => {
  it("asks for the password with the right autocomplete token and keeps the return address", () => {
    render(<ReauthForm next="/settings/security" />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(document.querySelector("input[name=next]")).toHaveValue("/settings/security");
  });
});

describe("SessionsPanel", () => {
  it("signs out other devices and says so", async () => {
    const user = userEvent.setup();
    render(<SessionsPanel />);
    await user.click(screen.getByRole("button", { name: /sign out other devices/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/every other device was signed out/i);
  });

  it("is honest that individual devices are not listed", () => {
    render(<SessionsPanel />);
    expect(screen.getByText(/list of devices isn't available/i)).toBeInTheDocument();
  });

  it("can sign out everywhere", async () => {
    const user = userEvent.setup();
    render(<SessionsPanel />);
    await user.click(screen.getByRole("button", { name: /sign out everywhere/i }));
    expect(actions.signOutEverywhere).toHaveBeenCalled();
  });
});
