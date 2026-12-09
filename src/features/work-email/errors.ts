import { REFUSAL } from "@/features/work-email/content";

/**
 * The database refuses with a message of the form "work_email:<token>". The token picks a sentence in the
 * member's language; anything else (constraint names, internals) becomes one generic line, so nothing about
 * the schema or another member's data leaks into the page.
 */
export function refusalToken(error: { code?: string; message?: string } | null | undefined): string {
  const m = error?.message ?? "";
  const match = /work_email:([a-z_]+)/.exec(m);
  if (match && match[1] in REFUSAL) return match[1];
  if (error?.code === "42501" || /not allowed/i.test(m)) return "unavailable";
  return "generic";
}
