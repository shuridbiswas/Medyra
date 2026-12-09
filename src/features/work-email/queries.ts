import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring/report";

export type WorkEmailOrganization = { id: string; name: string; name_en: string | null; name_fr: string | null; kind: string };
export type MyWorkEmail = {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_name_en: string | null;
  organization_name_fr: string | null;
  email_domain: string;
  scope: "organization" | "network";
  confirmed_at: string;
  expires_at: string;
  revoked_at: string | null;
  is_current: boolean;
  is_expired: boolean;
};

const db = async () => (await createClient()) as unknown as SupabaseClient;

/** Organizations a member can pick: confirmed, with a confirmed work-email domain. Empty on any failure. */
export async function listWorkEmailOrganizations(): Promise<WorkEmailOrganization[]> {
  const { data, error } = await (await db()).rpc("work_email_organizations");
  if (error) {
    reportError("work_email.organizations", error);
    return [];
  }
  return (data ?? []) as WorkEmailOrganization[];
}

/** The signed-in member's own confirmations. The function reads the session; no id is passed in. */
export async function listMyWorkEmails(): Promise<MyWorkEmail[]> {
  const { data, error } = await (await db()).rpc("my_work_emails");
  if (error) {
    reportError("work_email.mine", error);
    return [];
  }
  return (data ?? []) as MyWorkEmail[];
}
