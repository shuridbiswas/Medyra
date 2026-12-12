import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".agents/**",
    ".claude/**",
    // The iOS app is React Native, not the DOM, and it has its own ESLint setup
    // (`cd mobile; npm run lint`, which uses Expo's config). Linting it with
    // eslint-config-next produces false positives -- `jsx-a11y/alt-text` on a React Native
    // <Image>, `react/no-unescaped-entities` suggesting `&apos;`, which an RN <Text> renders
    // as those literal characters -- and misses the React Native rules that do apply.
    // See docs/MOBILE_ARCHITECTURE.md.
    "mobile/**",
  ]),
]);

export default eslintConfig;
