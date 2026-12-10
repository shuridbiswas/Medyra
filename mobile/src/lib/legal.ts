/**
 * Mirrors `src/lib/legal.ts` on the web. The "-draft" suffix stays until a lawyer has approved
 * the documents; the consent rows this app writes must carry the same version string as the ones
 * the website writes, or the two platforms would record consent to different things.
 *
 * `legal.test.ts` is not able to read the web file at runtime, so this is checked by review: if
 * `POLICY_VERSION` changes there, change it here in the same commit.
 */
export const POLICY_VERSION = "2026-11-draft";

export const POLICY_URL = {
  terms: "https://medyra.ca/terms",
  privacy: "https://medyra.ca/privacy",
  guidelines: "https://medyra.ca/community-guidelines",
} as const;
