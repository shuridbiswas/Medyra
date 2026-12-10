import { z } from "zod";

/**
 * The web app's `src/lib/validation.ts`, copied rather than imported: Metro would have to watch
 * the repository root and resolve the web's `@/` aliases to share the file, which drags Next.js
 * resolution into a React Native bundle. `src/features/onboarding/schemas.test.ts` pins the
 * messages so the two copies cannot drift silently.
 */
const noMarkup = /^[^<>]*$/;

export const requiredText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label}.`)
    .max(max, `Use ${max} characters or fewer.`)
    .regex(noMarkup, "Remove < and > characters.");

/** Empty input becomes undefined, so optional fields can be cleared. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .regex(noMarkup, "Remove < and > characters.")
    .transform((v) => (v === "" ? undefined : v))
    .optional();
