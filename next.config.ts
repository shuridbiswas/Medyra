import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * Security headers for every response. They are conservative on purpose: nothing here blocks
 * Supabase, Sentry, Resend (server-side only) or the ProductBridge links.
 *
 * The Content-Security-Policy is a baseline only (audit F-04): it forbids framing (the modern form
 * of X-Frame-Options), plugins, and a <base> tag pointing elsewhere, none of which the site uses.
 * It does NOT restrict scripts, styles, images or connections yet; that needs per-request nonces
 * (Next's App Router inline scripts) and a Report-Only period, see ARCHITECTURE.md ("Risks").
 */
export const CONTENT_SECURITY_POLICY = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

const securityHeaders = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // Browsers ignore HSTS over plain http, so this is harmless on localhost and active on https.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];

// Anything that is not production (previews, the dev deployment) must stay out of search engines.
const noIndex =
  process.env.NEXT_PUBLIC_APP_ENV === "production" ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Student verification uploads (5 MB files) arrive through a server action.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // The member home used to live at /home. Keep old links and bookmarks working (query strings
  // such as ?category= are carried over).
  async redirects() {
    return [{ source: "/home", destination: "/", permanent: false }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [...securityHeaders, ...noIndex] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/**
 * Sentry is optional. Without SENTRY_AUTH_TOKEN the build simply skips source map upload, and
 * without a DSN the SDK never starts (see src/lib/monitoring/config.ts).
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  telemetry: false,
});
