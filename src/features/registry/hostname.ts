/**
 * The one spelling of a host the registry stores and matches. This mirrors the database functions
 * `private.normalize_hostname` and `private.email_host` (migration 20261120000001); both sides run
 * the same table of look-alikes in `spoof-cases.ts`, so they cannot drift apart without a test failing.
 *
 * What is accepted: printable ASCII, dot-separated labels, a letters-only final label, any case.
 * Everything else returns null, and null never matches anything:
 *   - a trailing dot, a leading dot, a port, a wildcard, an IP address, whitespace or control characters;
 *   - any non-ASCII character (checked before lower-casing, because some letters lower-case to ASCII);
 *   - international names must arrive already converted to punycode (`xn--`), which then simply fails to
 *     equal the host it imitates.
 * Matching is exact. `mail.school.example` is not `school.example`; each host is listed on its own.
 */
const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const PRINTABLE_ASCII = /^[ -~]+$/;

export function normalizeHostname(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 253) return null;
  if (!PRINTABLE_ASCII.test(input)) return null;
  const lower = input.toLowerCase();
  return HOST.test(lower) ? lower : null;
}

/** The host of one plain address ("name@host"), or null. Exactly one @, no spaces or control characters. */
export function emailHost(address: unknown): string | null {
  if (typeof address !== "string" || address.length > 254) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(address)) return null;
  const parts = address.split("@");
  if (parts.length !== 2) return null;
  const [local, host] = parts;
  if (local.length === 0 || local.length > 64) return null;
  return normalizeHostname(host);
}
