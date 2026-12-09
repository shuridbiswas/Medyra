import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring/report";
import { OPEN_STATUSES, type RequestStatus } from "@/features/student-verification/machine";

/** What the home page reminds an unverified student of, depending on where they stand. */
export type Nudge =
  | { kind: "unverified" }
  | { kind: "waiting" }
  | { kind: "unfinished" | "more_info"; requestId: string };

type Member = { id: string; member_type: string | null; career_stage: string | null };

// Student verification is the only verification there is, so nobody else is asked to verify.
const isStudent = (m: Member) =>
  m.member_type === "undergraduate_student" || m.member_type === "graduate_student" || m.career_stage === "student";

/**
 * Null means "show nothing": not a student, already verified, or we could not check. The badge
 * treats a failed check as Not Verified; a reminder must not, or it could nag a verified member.
 */
export async function getVerificationNudge(member: Member): Promise<Nudge | null> {
  if (!isStudent(member)) return null;
  try {
    const supabase = (await createClient()) as unknown as SupabaseClient;
    const [badges, requests] = await Promise.all([
      supabase.rpc("verified_badges", { p_users: [member.id] }),
      supabase
        .from("student_verification_requests")
        .select("id, status")
        .eq("user_id", member.id)
        .in("status", [...OPEN_STATUSES])
        .order("created_at", { ascending: false }),
    ]);
    const failure = badges.error ?? requests.error;
    if (failure) {
      reportError("student_verification.nudge", failure);
      return null;
    }
    if (((badges.data ?? []) as unknown[]).length > 0) return null;

    const open = (requests.data ?? []) as { id: string; status: RequestStatus }[];
    const returned = open.find((r) => r.status === "MORE_INFORMATION_REQUIRED");
    if (returned) return { kind: "more_info", requestId: returned.id };
    if (open.some((r) => r.status === "SUBMITTED" || r.status === "UNDER_REVIEW")) return { kind: "waiting" };
    return open[0] ? { kind: "unfinished", requestId: open[0].id } : { kind: "unverified" };
  } catch (error) {
    reportError("student_verification.nudge", error);
    return null;
  }
}
