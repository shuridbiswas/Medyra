import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportError } from "@/lib/monitoring/report";

/**
 * Removes the files a deleted account left behind (the database queues them) and returns how many
 * are still stored, or null if that could not be checked. Needs an administrator session.
 */
export async function removeQueuedFiles(supabase: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await supabase.from("storage_deletions").select("bucket_id, name").limit(1000);
    if (error) throw error;
    const buckets = new Map<string, string[]>();
    for (const row of (data ?? []) as { bucket_id: string; name: string }[]) {
      buckets.set(row.bucket_id, [...(buckets.get(row.bucket_id) ?? []), row.name]);
    }
    for (const [bucket, names] of buckets) {
      const removed = await supabase.storage.from(bucket).remove(names);
      if (removed.error) reportError("storage.remove_queued", removed.error);
    }
    // The database only forgets a file once its object is gone, so this count is the truth.
    const left = await supabase.rpc("clear_storage_deletions");
    if (left.error) throw left.error;
    return Number(left.data ?? 0);
  } catch (error) {
    reportError("storage.cleanup", error);
    return null;
  }
}
