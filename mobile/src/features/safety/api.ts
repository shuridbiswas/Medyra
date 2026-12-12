import { db } from "../../lib/supabase";
import { REPORT_DETAILS_MAX, type ReportReason, type ReportTarget } from "./options";

/**
 * Reporting, muting and the notices a member has been sent.
 *
 * A report is created **only** by `public.submit_report`, a `security definer` function: members
 * have no insert grant on `reports`. The function takes the reporter from `auth.uid()`, finds the
 * target's owner itself, refuses self-reports and content that is gone, keeps a 300-character
 * snapshot so staff can see what was reported even if it is edited afterwards, and limits a
 * reporter to 10 reports an hour. None of that is re-implemented here, and none of it could be
 * bypassed from here.
 *
 * Blocking lives in `network/api.ts` (`blockMember`), which is where the profile screen needs it.
 * Muting is separate and weaker: a mute hides someone's content from the muter without affecting
 * anything either of them can do.
 */
export type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

/**
 * Sends a report.
 *
 * The messages the function raises are written for members ("That content is no longer
 * available.", "You cannot report your own content.", the rate limit), so they are passed
 * through; anything else becomes one generic sentence rather than a PostgREST code.
 *
 * Never tell the reporter what happened next. A report is not a decision, there is no automated
 * moderation, and a confirmation that promised action would be false.
 */
export async function submitReport(input: {
  target: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details: string;
}): Promise<Result<string>> {
  const details = input.details.trim();
  if (details.length > REPORT_DETAILS_MAX) {
    return { ok: false, message: `Please keep the details under ${REPORT_DETAILS_MAX} characters.` };
  }
  const { data, error } = await db().rpc("submit_report", {
    p_target_type: input.target,
    p_target_id: input.targetId,
    p_reason: input.reason,
    p_details: details.length > 0 ? details : null,
  });
  if (error) {
    const message = error.message ?? "";
    if (/no longer available|your own content|too quickly/i.test(message)) {
      return { ok: false, message };
    }
    return { ok: false, message: "Your report could not be sent. Please try again." };
  }
  return { ok: true, value: typeof data === "string" ? data : "" };
}

/**
 * Mute or unmute. Private to the muter, like a block: nobody is told, and it changes nothing
 * about what either of them may do.
 */
export async function setMuted(
  viewerId: string,
  otherId: string,
  muted: boolean,
): Promise<Result> {
  if (muted) {
    const { error } = await db()
      .from("member_mutes")
      .insert({ muter_id: viewerId, muted_id: otherId });
    if (error && error.code !== "23505") {
      return { ok: false, message: "That could not be done." };
    }
    return { ok: true, value: undefined };
  }
  const { error } = await db()
    .from("member_mutes")
    .delete()
    .eq("muter_id", viewerId)
    .eq("muted_id", otherId);
  return error
    ? { ok: false, message: "That could not be done." }
    : { ok: true, value: undefined };
}

export async function isMuted(viewerId: string, otherId: string): Promise<boolean> {
  const { data } = await db()
    .from("member_mutes")
    .select("muter_id")
    .eq("muter_id", viewerId)
    .eq("muted_id", otherId)
    .maybeSingle();
  return data !== null;
}

export type MemberNotice = {
  id: string;
  kind: string;
  message: string;
  created_at: string;
};

/**
 * Notices sent to this member by moderation: a warning, a removal, a suspension, a restoration,
 * an appeal decision.
 *
 * These are the member-facing record and are deliberately separate from `moderation_actions`,
 * which is internal. They are readable but not writable, and they are shown in full -- a member
 * is entitled to read what they were told.
 */
export async function fetchMyNotices(viewerId: string): Promise<MemberNotice[]> {
  const { data } = await db()
    .from("member_notices")
    .select("id, kind, message, created_at")
    .eq("member_id", viewerId)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as unknown as MemberNotice[];
}

export type MyReport = {
  id: string;
  target_type: string;
  reason: string;
  status: string;
  created_at: string;
};

/**
 * The reports this member has sent.
 *
 * Shown so a member can see a report was received and not have to send it again. The status is
 * the report's own workflow state, with no claim about an outcome: no automated moderation
 * exists, and the screen says so.
 */
export async function fetchMyReports(viewerId: string): Promise<MyReport[]> {
  const { data } = await db()
    .from("reports")
    .select("id, target_type, reason, status, created_at")
    .eq("reporter_id", viewerId)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as unknown as MyReport[];
}

/**
 * Requests the account be deleted.
 *
 * The insert grant covers only `(user_id, kind)`; the status and the timing are the server's. The
 * web requires a recent sign-in before this, and the app cannot check `last_sign_in_at` against
 * its own policy as reliably, so the screen states the whole process plainly and the server still
 * decides: a request, a 30-day wait, then an administrator executes it.
 *
 * A duplicate (23505) means a request is already in; that is success, not an error.
 */
export async function requestAccountDeletion(viewerId: string): Promise<Result> {
  const { error } = await db()
    .from("data_requests")
    .insert({ user_id: viewerId, kind: "deletion" });
  if (error && error.code !== "23505") {
    return { ok: false, message: "Your request could not be recorded. Please try again." };
  }
  return { ok: true, value: undefined };
}

export type DataRequest = { id: string; kind: string; status: string; requested_at: string };

/**
 * The member's own export and deletion requests, so the screen reflects reality.
 *
 * The timestamp column is `requested_at`, not the `created_at` most tables here use. Asking for
 * `created_at` makes PostgREST answer 400, and because the error was being dropped the screen
 * showed "no deletion requested" to a member whose deletion was already in -- offering them the
 * button a second time, where the unique index would then refuse it as a generic failure.
 */
export async function fetchDataRequests(viewerId: string): Promise<DataRequest[]> {
  const { data } = await db()
    .from("data_requests")
    .select("id, kind, status, requested_at")
    .eq("user_id", viewerId)
    .order("requested_at", { ascending: false })
    .limit(20);
  return (data ?? []) as unknown as DataRequest[];
}
