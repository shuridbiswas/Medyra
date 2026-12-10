/**
 * Configuration, and the guard that keeps this build away from production.
 *
 * `docs/MOBILE_IOS.md` §2: the second sign-in step is now recorded in the database, and this app
 * can pass it through the web app's step-up endpoints -- which is what `webUrl` is for. The
 * allowlist stays until the flow has been exercised against a real device and project, because
 * nothing here has been run on iOS yet. The guard is deliberately an allowlist
 * of one project ref, mirroring `SEED_ALLOWED_PROJECT_REF` in `scripts/seed/`: an allowlist
 * fails closed when someone forgets to set it, whereas a denylist of production refs fails open.
 *
 * Only `EXPO_PUBLIC_*` variables reach the bundle, and everything in a mobile bundle is public.
 * Never put a server-only secret here — not the Supabase secret key, not `VERIFICATION_WRITER_KEY`.
 */
export type Config = {
  supabaseUrl: string;
  supabaseKey: string;
  projectRef: string;
  /** Where the Next.js app is served. The second sign-in step goes through its endpoints. */
  webUrl: string;
};

export type ConfigResult =
  | { ok: true; config: Config }
  | { ok: false; reason: string };

/** `https://abcdefgh.supabase.co` -> `abcdefgh`. Null when the host is not a Supabase one. */
export function projectRefOf(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    const match = /^([a-z0-9]{20})\.supabase\.(co|in)$/.exec(host);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Where the app may send a sign-in code.
 *
 * https anywhere; plain http only on this machine or a private network, because testing on a real
 * phone means reaching the dev server at something like http://192.168.1.20:3000 and there is no
 * certificate for that. A code crossing a home or office LAN in development is a different risk
 * from one crossing the internet, and this build is pinned to the development project anyway.
 * Anything else -- a public host over http -- is refused.
 */
export function isAllowedWebUrl(url: string): boolean {
  if (/^https:\/\/[^\s]+$/.test(url)) return true;
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  // RFC 1918 and link-local: 10/8, 172.16/12, 192.168/16, 169.254/16.
  const privateIp =
    /^http:\/\/(10(\.\d{1,3}){3}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|192\.168(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2})(:\d+)?$/;
  return local.test(url) || privateIp.test(url);
}

export function readConfig(env: Record<string, string | undefined> = process.env): ConfigResult {
  const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const allowed = env.EXPO_PUBLIC_ALLOWED_PROJECT_REF;
  const webUrl = env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, "");

  if (!supabaseUrl || !supabaseKey) {
    return { ok: false, reason: "Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env.local (see .env.example)." };
  }
  if (!allowed) {
    return { ok: false, reason: "Set EXPO_PUBLIC_ALLOWED_PROJECT_REF to the development project ref. This app refuses to run without it, so that it cannot be pointed at production by accident." };
  }
  const ref = projectRefOf(supabaseUrl);
  if (!ref) {
    return { ok: false, reason: "EXPO_PUBLIC_SUPABASE_URL does not look like a Supabase project URL." };
  }
  if (ref !== allowed) {
    return { ok: false, reason: `This build is allowed to talk only to project ${allowed}, but EXPO_PUBLIC_SUPABASE_URL points at ${ref}. Refusing to start.` };
  }
  if (supabaseKey.startsWith("sb_secret") || supabaseKey.includes("service_role")) {
    return { ok: false, reason: "That looks like a secret or service_role key. Only the publishable key may ever be in a mobile build. Refusing to start." };
  }
  // Required, not optional: without it this app cannot pass the second sign-in step, and would
  // sign members in only to leave them unable to do anything once the step is required.
  if (!webUrl) {
    return { ok: false, reason: "Set EXPO_PUBLIC_WEB_URL to the Medyra web app's address. The second sign-in step goes through it, and without it this app cannot complete a sign-in." };
  }
  if (!isAllowedWebUrl(webUrl)) {
    return { ok: false, reason: "EXPO_PUBLIC_WEB_URL must be https, or http on your own machine or local network for development. A sign-in code must never travel over the open internet in plain text." };
  }
  return { ok: true, config: { supabaseUrl, supabaseKey, projectRef: ref, webUrl } };
}
