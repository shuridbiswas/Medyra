"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { requireMember } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/monitoring/report";
import { sendToAddress } from "@/lib/email/send";
import { workEmailCodeEmail } from "@/lib/email/templates";
import { parseLang, type Lang } from "@/features/student-verification/content";
import { NOTICE, REFUSAL } from "@/features/work-email/content";
import { generateWorkCode, isWorkEmailHashConfigured, workAddressHash, workCodeHash } from "@/features/work-email/crypto";
import { refusalToken } from "@/features/work-email/errors";
import { normalizeWorkAddress, workEmailProblem } from "@/features/work-email/rules";
import { confirmSchema, removeSchema, startSchema } from "@/features/work-email/schemas";

/**
 * Member steps for confirming a work email. Every action starts with requireMember(); the member is always the
 * verified session user, never an id from the form. The two steps that create and consume a code go through
 * database functions that need the server-only writer key, so a member calling the database directly cannot
 * choose a code they know. A step ends with a redirect carrying a short notice or error back to the page; the
 * address and the code are never put in a URL.
 */
const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

const PATH = "/verification/work-email";

function back(lang: Lang, kind: "notice" | "error", message: string, organizationId?: string): never {
  const q = new URLSearchParams();
  if (organizationId) q.set("org", organizationId);
  q.set(kind, message.slice(0, 240));
  if (lang === "fr") q.set("lang", "fr");
  revalidatePath("/verification", "layout");
  redirect(`${PATH}?${q.toString()}`);
}

const refusal = (token: string, lang: Lang) => (REFUSAL[token] ?? REFUSAL.generic)[lang];

async function guard(lang: Lang, organizationId?: string) {
  const { user } = await requireMember();
  const limited = await checkRateLimit("verification", user.id);
  if (!limited.ok) back(lang, "error", limited.message, organizationId);
  return user;
}

/** The trusted writer: the server-only key, and the publishable key through a session-less client. */
function writer(): { client: SupabaseClient; key: string } | null {
  const key = process.env.VERIFICATION_WRITER_KEY;
  if (!key || key.length < 32 || !isWorkEmailHashConfigured()) return null;
  const client = createAnonClient();
  return client ? { client: client as unknown as SupabaseClient, key } : null;
}

export async function sendWorkEmailCode(formData: FormData): Promise<void> {
  const lang = parseLang(str(formData, "lang"));
  const parsed = startSchema.safeParse({ organizationId: str(formData, "organizationId"), email: str(formData, "email") });
  const user = await guard(lang, parsed.success ? parsed.data.organizationId : undefined);
  if (!parsed.success) back(lang, "error", refusal("malformed", lang));
  const { organizationId } = parsed.data;
  const address = normalizeWorkAddress(parsed.data.email);

  // Quick, friendly checks. The database applies the same rules again and the registry decides the rest.
  const problem = workEmailProblem(address);
  if (problem) back(lang, "error", refusal(problem, lang), organizationId);

  const w = writer();
  if (!w) back(lang, "error", refusal("off", lang), organizationId);

  const code = generateWorkCode();
  const addressHash = workAddressHash(address);
  const { error } = await w.client.rpc("work_email_start", {
    p_secret: w.key,
    p_user: user.id,
    p_organization: organizationId,
    p_address: address,
    p_address_hash: addressHash,
    p_code_hash: workCodeHash(user.id, organizationId, code),
  });
  if (error) {
    const token = refusalToken(error);
    if (token === "generic") reportError("work_email.start", error);
    back(lang, "error", refusal(token, lang), organizationId);
  }

  // The organization's name comes from the registry, never from the form.
  const name = await organizationName(organizationId, lang);
  const sent = await sendToAddress(address, workEmailCodeEmail({ code, minutes: 15, organization: name }), user.id, "security");
  if (sent.status !== "sent") back(lang, "error", refusal("send_failed", lang), organizationId);
  back(lang, "notice", NOTICE.sent[lang], organizationId);
}

async function organizationName(organizationId: string, lang: Lang): Promise<string> {
  const { data } = await ((await createClient()) as unknown as SupabaseClient).rpc("work_email_organizations");
  const rows = (data ?? []) as { id: string; name: string; name_en: string | null; name_fr: string | null }[];
  const found = rows.find((r) => r.id === organizationId);
  if (!found) return "";
  return (lang === "fr" ? found.name_fr : found.name_en) ?? found.name;
}

export async function confirmWorkEmailCode(formData: FormData): Promise<void> {
  const lang = parseLang(str(formData, "lang"));
  const orgField = str(formData, "organizationId");
  const parsed = confirmSchema.safeParse({ organizationId: orgField, code: str(formData, "code").replace(/\s/g, "") });
  const user = await guard(lang, parsed.success ? parsed.data.organizationId : undefined);
  if (!parsed.success) back(lang, "error", refusal("wrong", lang), /^[0-9a-f-]{36}$/i.test(orgField) ? orgField : undefined);
  const { organizationId, code } = parsed.data;

  const w = writer();
  if (!w) back(lang, "error", refusal("off", lang), organizationId);

  const { data, error } = await w.client.rpc("work_email_confirm", {
    p_secret: w.key,
    p_user: user.id,
    p_organization: organizationId,
    p_code_hash: workCodeHash(user.id, organizationId, code),
  });
  if (error) {
    const token = refusalToken(error);
    if (token === "generic") reportError("work_email.confirm", error);
    back(lang, "error", refusal(token, lang), organizationId);
  }
  if (data !== "ok") back(lang, "error", refusal(String(data), lang), organizationId);
  back(lang, "notice", NOTICE.confirmed[lang]);
}

export async function removeWorkEmail(formData: FormData): Promise<void> {
  const lang = parseLang(str(formData, "lang"));
  await guard(lang);
  const parsed = removeSchema.safeParse({ confirmationId: str(formData, "confirmationId") });
  if (!parsed.success) back(lang, "error", refusal("generic", lang));
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { error } = await supabase.rpc("work_email_remove", { p_confirmation: parsed.data.confirmationId });
  if (error) {
    reportError("work_email.remove", error);
    back(lang, "error", refusal("generic", lang));
  }
  back(lang, "notice", NOTICE.removed[lang]);
}
