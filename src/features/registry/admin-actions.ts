"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";
import { friendlyDbError } from "@/features/student-verification/errors";
import {
  addDomainSchema,
  addOrganizationSchema,
  addSourceSchema,
  resolveRequestSchema,
  reviewSchema,
  uuid,
} from "@/features/registry/schemas";

/**
 * Steward actions. Each one starts with requireAdmin() (a 404 for everyone else and a confirmed
 * sign-in), parses the form with zod, and then calls one database function. The functions check the
 * reviewer again (including the authenticator-app rule when it is on) and write the audit row in the
 * same transaction, so nothing here decides anything: it only asks. A host or a source a form sends is
 * never trusted until a person confirms it through registry_review.
 */
const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const db = async () => (await createClient()) as unknown as SupabaseClient;

type Where = { tab?: string; org?: string };

function done(where: Where, kind: "notice" | "error", message: string): never {
  const q = new URLSearchParams();
  if (where.tab) q.set("tab", where.tab);
  if (where.org) q.set("org", where.org);
  q.set(kind, message.slice(0, 200));
  revalidatePath("/admin/registry");
  redirect(`/admin/registry?${q.toString()}`);
}

async function guard(where: Where) {
  const { user } = await requireAdmin();
  const limited = await checkRateLimit("api", user.id);
  if (!limited.ok) done(where, "error", limited.message);
  return user;
}

async function call(name: string, args: Record<string, unknown>, where: Where, success: string): Promise<never> {
  const supabase = await db();
  const { error } = await supabase.rpc(name, args);
  if (error) {
    reportError(`registry.${name}`, error);
    done(where, "error", friendlyDbError(error));
  }
  done(where, "notice", success);
}

const whereOf = (fd: FormData, tab: string): Where => {
  const org = uuid.safeParse(str(fd, "org"));
  return { tab, org: org.success ? org.data : undefined };
};
function invalid(where: Where): never {
  return done(where, "error", "Please check the form fields.");
}
const lines = (value: string) =>
  value
    .split(/\r?\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);

export async function resolveRequest(formData: FormData): Promise<void> {
  const where: Where = { tab: "requests" };
  await guard(where);
  const parsed = resolveRequestSchema.safeParse({
    action: str(formData, "action"),
    requestId: str(formData, "requestId"),
    organizationId: str(formData, "organizationId"),
    reason: str(formData, "reason"),
    applyToSameName: str(formData, "applyToSameName") === "on",
  });
  if (!parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "resolve_organization_request",
    {
      p_request: p.requestId,
      p_action: p.action,
      p_organization: p.action === "merge" ? p.organizationId : null,
      p_reason: p.action === "decline" ? p.reason : null,
      p_apply_to_same_name: p.applyToSameName,
    },
    where,
    p.action === "create" ? "Added to the registry as unconfirmed." : p.action === "merge" ? "Merged with the existing entry." : "Declined.",
  );
}

export async function addSource(formData: FormData): Promise<void> {
  const where = whereOf(formData, "sources");
  await guard(where);
  const parsed = addSourceSchema.safeParse({
    publisher: str(formData, "publisher"),
    url: str(formData, "url"),
    fact: str(formData, "fact"),
    readiness: str(formData, "readiness") || "DISCOVERED",
    retrievedOn: str(formData, "retrievedOn"),
  });
  if (!parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "registry_add_source",
    { p_publisher: p.publisher, p_url: p.url, p_fact: p.fact, p_readiness: p.readiness, p_retrieved_on: p.retrievedOn ?? null },
    where,
    "Source added as unconfirmed.",
  );
}

export async function addOrganization(formData: FormData): Promise<void> {
  const where = whereOf(formData, "organizations");
  await guard(where);
  const parsed = addOrganizationSchema.safeParse({
    kind: str(formData, "kind"),
    name: str(formData, "name"),
    nameEn: str(formData, "nameEn"),
    nameFr: str(formData, "nameFr"),
    aliases: lines(str(formData, "aliases")),
    parentId: str(formData, "parentId"),
    municipality: str(formData, "municipality"),
    officialUrl: str(formData, "officialUrl"),
    note: str(formData, "note"),
  });
  if (!parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "registry_add_organization",
    {
      p_kind: p.kind, p_name: p.name, p_name_en: p.nameEn ?? null, p_name_fr: p.nameFr ?? null, p_aliases: p.aliases,
      p_parent: p.parentId ?? null, p_municipality: p.municipality ?? null, p_official_url: p.officialUrl ?? null, p_note: p.note ?? null,
    },
    where,
    "Organization added as unconfirmed.",
  );
}

export async function editOrganization(formData: FormData): Promise<void> {
  const where = whereOf(formData, "organizations");
  await guard(where);
  const id = uuid.safeParse(str(formData, "org"));
  const parsed = addOrganizationSchema.safeParse({
    kind: str(formData, "kind") || "employer",
    name: str(formData, "name"),
    nameEn: str(formData, "nameEn"),
    nameFr: str(formData, "nameFr"),
    aliases: lines(str(formData, "aliases")),
    parentId: str(formData, "parentId"),
    municipality: str(formData, "municipality"),
    officialUrl: str(formData, "officialUrl"),
    note: str(formData, "note"),
  });
  if (!id.success || !parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "registry_edit_organization",
    {
      p_id: id.data, p_name: p.name, p_name_en: p.nameEn ?? null, p_name_fr: p.nameFr ?? null, p_aliases: p.aliases,
      p_parent: p.parentId ?? null, p_municipality: p.municipality ?? null, p_official_url: p.officialUrl ?? null, p_note: p.note ?? null,
    },
    where,
    "Saved. An edited entry goes back to unconfirmed until it is checked again.",
  );
}

export async function addDomain(formData: FormData): Promise<void> {
  const where = whereOf(formData, "organizations");
  await guard(where);
  const parsed = addDomainSchema.safeParse({
    organizationId: str(formData, "org"),
    hostname: str(formData, "hostname"),
    purpose: str(formData, "purpose"),
    populations: formData.getAll("populations").filter((v): v is string => typeof v === "string"),
    note: str(formData, "note"),
  });
  if (!parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "registry_add_domain",
    { p_organization: p.organizationId, p_hostname: p.hostname, p_purpose: p.purpose, p_populations: p.populations, p_note: p.note ?? null },
    where,
    "Host added as unconfirmed. It matches nothing until a person confirms it.",
  );
}

export async function setDomainShared(formData: FormData): Promise<void> {
  const where = whereOf(formData, "organizations");
  await guard(where);
  const id = uuid.safeParse(str(formData, "domainId"));
  if (!id.success) invalid(where);
  await call(
    "registry_set_domain_shared",
    { p_domain: id.data, p_shared: str(formData, "shared") === "true" },
    where,
    "Saved.",
  );
}

export async function addSite(formData: FormData): Promise<void> {
  const where = whereOf(formData, "organizations");
  await guard(where);
  const org = uuid.safeParse(str(formData, "org"));
  const name = str(formData, "name").trim();
  const kind = str(formData, "kind");
  if (!org.success || name.length < 2 || name.length > 200 || !["campus", "facility", "clinic", "office"].includes(kind)) invalid(where);
  await call(
    "registry_add_site",
    {
      p_organization: org.data, p_kind: kind, p_name: name,
      p_municipality: str(formData, "municipality").trim() || null, p_region: str(formData, "region").trim() || null,
    },
    where,
    "Site added as unconfirmed.",
  );
}

/** Confirm, renew or retire one entry. The tab to return to comes from the form, the rules from the database. */
export async function reviewEntry(formData: FormData): Promise<void> {
  const where = whereOf(formData, str(formData, "tab") || "due");
  await guard(where);
  const parsed = reviewSchema.safeParse({
    entity: str(formData, "entity"),
    id: str(formData, "id"),
    outcome: str(formData, "outcome"),
    sourceId: str(formData, "sourceId"),
    days: str(formData, "days") || "180",
  });
  if (!parsed.success) invalid(where);
  const p = parsed.data;
  await call(
    "registry_review",
    { p_entity: p.entity, p_id: p.id, p_outcome: p.outcome, p_source: p.sourceId ?? null, p_days: p.days },
    where,
    p.outcome === "deactivate" ? "Retired. It stops counting at once." : p.outcome === "confirm" ? "Confirmed." : "Renewed.",
  );
}

export async function linkMethodSource(formData: FormData): Promise<void> {
  const where = whereOf(formData, "due");
  await guard(where);
  const institution = uuid.safeParse(str(formData, "institutionId"));
  const source = uuid.safeParse(str(formData, "sourceId"));
  const method = str(formData, "method");
  if (!institution.success || !source.success || !/^[A-Z_]{5,40}$/.test(method)) invalid(where);
  await call(
    "registry_link_method_source",
    { p_institution: institution.data, p_method: method, p_source: source.data },
    where,
    "Linked. The method now closes for new requests when this source passes its review date.",
  );
}
