import { supabaseUrl } from "./supabase";

/**
 * Public storage URLs for the two image buckets, built the same way as `src/lib/storage-url.ts`
 * on the web. Both buckets are public and paths are unguessable (`<user id>/<uuid>.<ext>`), so
 * no signing is involved; only the project URL, which is already in the bundle, is used.
 */
export function storageUrl(bucket: "avatars" | "covers", path: string | null): string | null {
  if (!path || !supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export const avatarUrl = (path: string | null) => storageUrl("avatars", path);
export const coverUrl = (path: string | null) => storageUrl("covers", path);
