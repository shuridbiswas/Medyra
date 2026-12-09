import type { OrganizationKind, RequestStatus } from "@/features/registry/content";

/** What a member can read of their own suggestion (the columns the database grants them). */
export type MyOrganizationRequest = {
  id: string;
  name: string;
  kind: OrganizationKind;
  website: string | null;
  status: RequestStatus;
  decline_reason: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type EntryStatus = "unconfirmed" | "confirmed" | "inactive";

export type AdminRequest = {
  id: string;
  requester_id: string;
  name: string;
  kind: OrganizationKind;
  website: string | null;
  status: RequestStatus;
  decline_reason: string | null;
  resolved_organization_id: string | null;
  created_at: string;
  resolved_at: string | null;
  same_name_open: number;
};

export type AdminOrganization = {
  id: string;
  slug: string;
  kind: OrganizationKind;
  name: string;
  name_en: string | null;
  name_fr: string | null;
  aliases: string[];
  parent_id: string | null;
  municipality: string | null;
  official_url: string | null;
  suggested_url: string | null;
  status: EntryStatus;
  source_id: string | null;
  source_url: string | null;
  reviewed_at: string | null;
  review_due_at: string | null;
  overdue: boolean;
  steward_note: string | null;
  academic_institution_id: string | null;
  domain_count: number;
};

export type AdminDomain = {
  id: string;
  hostname: string;
  purpose: "school_email" | "work_email";
  populations: string[];
  is_shared: boolean;
  population_note: string | null;
  status: EntryStatus;
  source_id: string | null;
  reviewed_at: string | null;
  review_due_at: string | null;
  overdue: boolean;
};

export type AdminSite = {
  id: string;
  kind: string;
  name: string;
  municipality: string | null;
  region: string | null;
  status: EntryStatus;
  source_id: string | null;
  reviewed_at: string | null;
  review_due_at: string | null;
  overdue: boolean;
};

export type AdminSource = {
  id: string;
  publisher: string;
  url: string;
  supported_fact: string;
  readiness: string;
  retrieved_on: string | null;
  status: EntryStatus;
  checked_by: string | null;
  checked_at: string | null;
  review_due_at: string | null;
  overdue: boolean;
};

export type StewardshipItem = {
  entity: "source" | "organization" | "site" | "domain" | "method";
  id: string;
  label: string;
  status: string;
  due_at: string | null;
  reason: "overdue" | "source_overdue" | "no_source" | "unreviewed";
  blocks_use: boolean;
};
