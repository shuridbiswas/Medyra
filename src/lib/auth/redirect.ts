/**
 * Safe post-login destinations. Only same-site paths under these prefixes are allowed,
 * so `?next=` can never send a member to another site (open redirect).
 */
const ALLOWED_PREFIXES = [
  "/onboarding",
  "/reset-password",
  "/profile",
  "/settings",
  "/search",
  "/network",
  "/notifications",
  "/saved",
  "/post",
  "/admin",
  // Every other signed-in area a deep link can point at (proxy.ts sends them to /login?next=).
  "/communities",
  "/forums",
  "/messages",
  "/mentorship",
  "/verification",
  "/careers",
  "/feedback",
] as const;

export function safeNextPath(
  next: string | null | undefined,
  fallback = "/",
): string {
  if (!next || typeof next !== "string") return fallback;
  // Reject protocol-relative ("//evil"), backslash tricks, schemes and control characters.
  if (
    !next.startsWith("/") ||
    next.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(next)
  ) {
    return fallback;
  }
  let url: URL;
  try {
    url = new URL(next, "http://medyra.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "http://medyra.invalid") return fallback;

  const { pathname } = url;
  const allowed =
    pathname === "/" ||
    ALLOWED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  // The query string is dropped on purpose: destinations never need it.
  return allowed ? pathname : fallback;
}

/**
 * Where a password sign-in goes next. A deep link (anything but the home page) goes through the
 * code page with `next`, because the pages' own gate (`requireUser`) sends a member to
 * /mfa/verify without it and the destination would be lost. The code page forwards straight on
 * when no code is needed (not configured, already confirmed, or a trusted device).
 */
export function afterSignInPath(destination: string, mode: "required" | "off"): string {
  if (destination === "/" || mode === "off") return destination;
  return `/mfa/verify?next=${encodeURIComponent(destination)}`;
}
