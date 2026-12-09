import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AdminOrganization, AdminRequest, MyOrganizationRequest, StewardshipItem } from "@/features/registry/types";

vi.mock("@/features/registry/actions", () => ({ submitOrganizationRequest: vi.fn(), withdrawOrganizationRequest: vi.fn() }));
vi.mock("@/features/registry/admin-actions", () => ({
  addDomain: vi.fn(), addOrganization: vi.fn(), addSite: vi.fn(), addSource: vi.fn(), editOrganization: vi.fn(),
  linkMethodSource: vi.fn(), resolveRequest: vi.fn(), reviewEntry: vi.fn(), setDomainShared: vi.fn(),
}));

const { MissingOrganizationForm, MyOrganizationRequests } = await import("@/features/registry/components/missing-organization");
const { DuePanel, RequestsPanel } = await import("@/features/registry/components/admin-panels");

const mine = (over: Partial<MyOrganizationRequest> = {}): MyOrganizationRequest => ({
  id: "r1", name: "Fictional Clinic", kind: "clinic_or_pharmacy", website: null, status: "submitted",
  decline_reason: null, created_at: "2026-12-09T10:00:00Z", resolved_at: null, ...over,
});

describe("the missing-organization form", () => {
  it("asks for a name, a kind and an optional website, and nothing else", () => {
    const { container } = render(<MissingOrganizationForm lang="en" />);
    const fields = [...container.querySelectorAll("input:not([type=hidden]), select, textarea")].map((el) => el.getAttribute("name"));
    expect(fields).toEqual(["name", "kind", "website"]);
    expect(container.querySelector("input[type=file]")).toBeNull();
    expect(screen.getByLabelText("Organization name")).toBeRequired();
    expect(screen.getByLabelText("Public website (optional)")).not.toBeRequired();
  });

  it("offers every kind and is available in French", () => {
    render(<MissingOrganizationForm lang="fr" />);
    expect(within(screen.getByLabelText("Type d'organisme")).getAllByRole("option").length).toBe(13);
    expect(screen.getByRole("button", { name: "Envoyer la suggestion" })).toBeInTheDocument();
    expect(document.querySelector("input[name=lang]")).toHaveValue("fr");
  });
});

describe("a member's own suggestions", () => {
  it("shows the status in plain words, says it verifies nothing, and offers withdrawal only while it waits", () => {
    render(<MyOrganizationRequests lang="en" requests={[mine(), mine({ id: "r2", name: "Done Clinic", status: "created" })]} />);
    expect(screen.getByText("Waiting for review")).toBeInTheDocument();
    expect(screen.getByText("Added to our list for review")).toBeInTheDocument();
    expect(screen.getByText(/does not verify anything about you yet/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Withdraw" })).toHaveLength(1);
  });

  it("shows the reason from the fixed list when a suggestion was declined", () => {
    render(<MyOrganizationRequests lang="fr" requests={[mine({ status: "declined", decline_reason: "out_of_scope" })]} />);
    expect(screen.getByText("Non ajoutée")).toBeInTheDocument();
    expect(screen.getByText(/hors de la communauté de la santé/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retirer" })).toBeNull();
  });

  it("ignores a reason that is not on the list instead of printing it", () => {
    render(<MyOrganizationRequests lang="en" requests={[mine({ status: "declined", decline_reason: "<b>secret</b>" })]} />);
    expect(screen.queryByText(/secret/)).toBeNull();
  });

  it("says so when there is nothing", () => {
    render(<MyOrganizationRequests lang="en" requests={[]} />);
    expect(screen.getByText("You have not suggested an organization.")).toBeInTheDocument();
  });
});

describe("steward screens", () => {
  const request = (over: Partial<AdminRequest> = {}): AdminRequest => ({
    id: "r1", requester_id: "m1", name: "Fictional Clinic", kind: "employer", website: "https://clinic.example",
    status: "submitted", decline_reason: null, resolved_organization_id: null, created_at: "2026-12-09T10:00:00Z",
    resolved_at: null, same_name_open: 3, ...over,
  });
  const organization = { id: "o1", name: "Existing Org", status: "confirmed" } as AdminOrganization;

  it("shows a member-typed website as text, never as a link", () => {
    const { container } = render(<RequestsPanel requests={[request()]} organizations={[organization]} />);
    expect(container.textContent).toContain("https://clinic.example");
    expect(container.querySelector("a")).toBeNull();
    expect(screen.getByText(/3 open with this name and kind/)).toBeInTheDocument();
  });

  it("offers the three outcomes, and a decline offers only the fixed reasons", () => {
    render(<RequestsPanel requests={[request()]} organizations={[organization]} />);
    expect(screen.getByRole("button", { name: "Add as unconfirmed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Merge" })).toBeInTheDocument();
    const reasons = within(screen.getByLabelText(/Decline, with a reason/)).getAllByRole("option");
    expect(reasons).toHaveLength(6); // the prompt plus five reasons
  });

  it("explains an overdue entry and that it already stopped counting", () => {
    const items: StewardshipItem[] = [
      { entity: "domain", id: "d1", label: "keystone.example", status: "confirmed", due_at: "2026-11-01T00:00:00Z", reason: "overdue", blocks_use: true },
      { entity: "method", id: "i1", label: "Université Laval: REGISTRAR_CONFIRMATION", status: "documented", due_at: null, reason: "no_source", blocks_use: false },
    ];
    render(<DuePanel items={items} sources={[]} includeUnreviewed={false} />);
    expect(screen.getByText("closed for use")).toBeInTheDocument();
    expect(screen.getByText(/no longer counts for anything until it is renewed/)).toBeInTheDocument();
    expect(screen.getByText(/has no source link in the registry/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Renew" })).toBeInTheDocument();
  });
});
