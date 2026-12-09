"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireMember } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";
import { parseLang, text, type Lang } from "@/features/student-verification/content";
import { friendlyDbError } from "@/features/student-verification/errors";
import { t } from "@/features/registry/content";
import { organizationRequestSchema, uuid } from "@/features/registry/schemas";

/**
 * Member side of the missing-organization route. Both actions start with requireMember(); the member
 * is always the verified session user, never an id from the form. The writes are database functions
 * that check membership again, apply the daily and waiting limits, and write the audit row. Neither
 * action issues a claim or touches the registry itself.
 */
const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

function back(lang: Lang, kind: "notice" | "error", message: string): never {
  const q = new URLSearchParams();
  q.set(kind, message.slice(0, 200));
  if (lang === "fr") q.set("lang", "fr");
  revalidatePath("/verification/organization");
  redirect(`/verification/organization?${q.toString()}`);
}

async function guard(lang: Lang) {
  const { user } = await requireMember();
  const limited = await checkRateLimit("verification", user.id);
  if (!limited.ok) back(lang, "error", limited.message);
  return user;
}

const db = async () => (await createClient()) as unknown as SupabaseClient;

export async function submitOrganizationRequest(formData: FormData): Promise<void> {
  const lang = parseLang(str(formData, "lang"));
  await guard(lang);
  const parsed = organizationRequestSchema.safeParse({
    name: str(formData, "name"),
    kind: str(formData, "kind"),
    website: str(formData, "website"),
  });
  if (!parsed.success) back(lang, "error", text(t.fieldsError, lang));
  const supabase = await db();
  const { error } = await supabase.rpc("submit_organization_request", {
    p_name: parsed.data.name,
    p_kind: parsed.data.kind,
    p_website: parsed.data.website ?? null,
  });
  if (error) {
    reportError("registry.submit_request", error);
    back(lang, "error", friendlyDbError(error));
  }
  back(lang, "notice", text(t.sent, lang));
}

export async function withdrawOrganizationRequest(formData: FormData): Promise<void> {
  const lang = parseLang(str(formData, "lang"));
  await guard(lang);
  const id = uuid.safeParse(str(formData, "requestId"));
  if (!id.success) back(lang, "error", text(t.fieldsError, lang));
  const supabase = await db();
  const { error } = await supabase.rpc("withdraw_organization_request", { p_request: id.data });
  if (error) {
    reportError("registry.withdraw_request", error);
    back(lang, "error", friendlyDbError(error));
  }
  back(lang, "notice", text(t.withdrawn, lang));
}
