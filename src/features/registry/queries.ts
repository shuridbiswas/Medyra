import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring/report";
import type {
  AdminDomain,
  AdminOrganization,
  AdminRequest,
  AdminSite,
  AdminSource,
  MyOrganizationRequest,
  StewardshipItem,
} from "@/features/registry/types";

/**
 * Reads for the registry. The tables are newer than the generated database types, so the client is
 * used untyped and each result is given its row type. Members read only their own suggestions
 * (row level security plus column grants). Everything staff-only goes through a database function that
 * checks the reviewer itself, so a page that forgot its own check would still get an error, not data.
 */
const db = async () => (await createClient()) as unknown as SupabaseClient;

async function rpcRows<T>(name: string, args: Record<string, unknown>): Promise<T[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    reportError(`registry.${name}`, error);
    return [];
  }
  return (data ?? []) as T[];
}

export async function listMyOrganizationRequests(userId: string): Promise<MyOrganizationRequest[]> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("organization_requests")
    .select("id, name, kind, website, status, decline_reason, created_at, resolved_at")
    .eq("requester_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    reportError("registry.my_requests", error);
    return [];
  }
  return (data ?? []) as MyOrganizationRequest[];
}

export const listAdminRequests = (status: string) => rpcRows<AdminRequest>("registry_admin_requests", { p_status: status, p_limit: 100 });
export const listAdminOrganizations = (status: string | null, search: string | null) =>
  rpcRows<AdminOrganization>("registry_admin_organizations", { p_status: status, p_search: search, p_limit: 200 });
export const listAdminDomains = (organizationId: string) => rpcRows<AdminDomain>("registry_admin_domains", { p_organization: organizationId });
export const listAdminSites = (organizationId: string) => rpcRows<AdminSite>("registry_admin_sites", { p_organization: organizationId });
export const listAdminSources = () => rpcRows<AdminSource>("registry_admin_sources", { p_limit: 200 });
export const listStewardshipDue = (includeUnreviewed: boolean) =>
  rpcRows<StewardshipItem>("registry_stewardship_due", { p_include_unreviewed: includeUnreviewed });
