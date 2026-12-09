import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MyWorkEmail, WorkEmailOrganization } from "@/features/work-email/queries";

vi.mock("@/features/work-email/actions", () => ({
  sendWorkEmailCode: vi.fn(),
  confirmWorkEmailCode: vi.fn(),
  removeWorkEmail: vi.fn(),
}));

const { ConfirmCodeForm, MyWorkEmails, SendCodeForm } = await import("@/features/work-email/components/work-email-panels");

const org: WorkEmailOrganization = { id: "org-1", name: "Acme", name_en: "Acme Health Network", name_fr: "Réseau Santé Acme", kind: "healthcare_network" };
const other: WorkEmailOrganization = { id: "org-2", name: "Beta", name_en: null, name_fr: null, kind: "employer" };

const row = (over: Partial<MyWorkEmail> = {}): MyWorkEmail => ({
  id: "c1",
  organization_id: "org-1",
  organization_name: "Acme",
  organization_name_en: "Acme Health Network",
  organization_name_fr: "Réseau Santé Acme",
  email_domain: "acme-health.example",
  scope: "organization",
  confirmed_at: "2026-12-09T10:00:00Z",
  expires_at: "2027-12-09T10:00:00Z",
  revoked_at: null,
  is_current: true,
  is_expired: false,
  ...over,
});

describe("the send-a-code form", () => {
  it("asks for an organization and an address, and nothing else", () => {
    const { container } = render(<SendCodeForm organizations={[org, other]} lang="en" />);
    const fields = [...container.querySelectorAll("input:not([type=hidden]), select, textarea")].map((el) => el.getAttribute("name"));
    expect(fields).toEqual(["organizationId", "email"]);
    expect(container.querySelector("input[type=file], input[type=password]")).toBeNull();
    expect(screen.getByLabelText("Organization")).toBeRequired();
    expect(screen.getByLabelText("Your work email address")).toBeRequired();
    expect(screen.getByLabelText("Your work email address")).toHaveAttribute("type", "email");
  });

  it("lists the organizations in the member's language, with a fallback to the plain name", () => {
    const { rerender } = render(<SendCodeForm organizations={[org, other]} lang="en" />);
    const options = () => within(screen.getByLabelText(/Organi[sz]ation|Organisation/)).getAllByRole("option").map((o) => o.textContent);
    expect(options()).toEqual(["Choose your organization", "Acme Health Network (Health and social services network)", "Beta (Other employer)"]);
    rerender(<SendCodeForm organizations={[org, other]} lang="fr" />);
    expect(options()).toEqual(["Choisissez votre organisation", "Réseau Santé Acme (Réseau de santé et de services sociaux)", "Beta (Autre employeur)"]);
    expect(screen.getByRole("button", { name: "Envoyer le code" })).toBeInTheDocument();
    expect(document.querySelector("input[name=lang]")).toHaveValue("fr");
  });

  it("selects the organization a code was just requested for", () => {
    render(<SendCodeForm organizations={[org, other]} selected="org-2" lang="en" />);
    expect(screen.getByLabelText("Organization")).toHaveValue("org-2");
  });

  it("says personal providers and shared mailboxes do not work", () => {
    render(<SendCodeForm organizations={[org]} lang="en" />);
    expect(screen.getByText(/not a personal one such as Gmail or Yahoo/)).toBeInTheDocument();
    expect(screen.getByLabelText("Your work email address")).toHaveAccessibleDescription(/Shared mailboxes/);
  });
});

describe("the enter-the-code form", () => {
  it("asks for one numeric, one-time code for the chosen organization", () => {
    const { container } = render(<ConfirmCodeForm organization={org} lang="en" />);
    const fields = [...container.querySelectorAll("input:not([type=hidden]), select")].map((el) => el.getAttribute("name"));
    expect(fields).toEqual(["code"]);
    expect(container.querySelector("input[name=organizationId]")).toHaveValue("org-1");
    const code = screen.getByLabelText("8-digit code");
    expect(code).toBeRequired();
    expect(code).toHaveAttribute("inputmode", "numeric");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(screen.getByRole("heading", { name: /Enter the code · Acme Health Network/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm the code" })).toBeInTheDocument();
  });

  it("is available in French", () => {
    render(<ConfirmCodeForm organization={org} lang="fr" />);
    expect(screen.getByLabelText("Code à 8 chiffres")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmer le code" })).toBeInTheDocument();
  });
});

describe("the member's confirmations", () => {
  it("says what there is when nothing is confirmed", () => {
    render(<MyWorkEmails items={[]} lang="en" />);
    expect(screen.getByText("You have not confirmed a work email.")).toBeInTheDocument();
  });

  it("shows the organization, the domain and the dates, never an address, and offers removal", () => {
    const { container } = render(<MyWorkEmails items={[row()]} lang="en" />);
    expect(screen.getByText("Acme Health Network")).toBeInTheDocument();
    expect(screen.getByText(/acme-health\.example/)).toBeInTheDocument();
    expect(screen.getByText(/2026-12-09/)).toBeInTheDocument();
    expect(screen.getByText(/2027-12-09/)).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/@/);
    expect(screen.getByRole("button", { name: "Remove: acme-health.example" })).toBeInTheDocument();
    expect(container.querySelector("input[name=confirmationId]")).toHaveValue("c1");
  });

  it("distinguishes expired, needing a new check and removed, and offers removal only while it stands", () => {
    render(
      <MyWorkEmails
        lang="en"
        items={[
          row({ id: "a", is_current: false, is_expired: true }),
          row({ id: "b", is_current: false, is_expired: false }),
          row({ id: "c", is_current: false, revoked_at: "2026-12-10T10:00:00Z" }),
        ]}
      />,
    );
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByText("Needs a new check")).toBeInTheDocument();
    expect(screen.getByText(/no longer list this email domain as confirmed/)).toBeInTheDocument();
    expect(screen.getByText("Removed")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Remove:/ })).toHaveLength(2);
  });

  it("says a shared network domain names the network, not a hospital", () => {
    render(<MyWorkEmails items={[row({ scope: "network" })]} lang="en" />);
    expect(screen.getByText(/names the network, not a hospital or site/)).toBeInTheDocument();
  });

  it("is available in French", () => {
    render(<MyWorkEmails items={[row()]} lang="fr" />);
    expect(screen.getByText("Réseau Santé Acme")).toBeInTheDocument();
    expect(screen.getByText("Vos courriels de travail confirmés")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retirer/ })).toBeInTheDocument();
  });
});
