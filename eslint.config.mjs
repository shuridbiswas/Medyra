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
  ]),
  {
    // The iOS app (see docs/MOBILE_IOS.md) is React Native, not the DOM. Every other rule here
    // is worth keeping on it, but `react/no-unescaped-entities` assumes HTML: its suggested fix
    // is to write `&apos;`, which a React Native <Text> renders literally as those characters
    // instead of an apostrophe. Following the rule would put visible markup in the UI.
    files: ["mobile/**/*.{ts,tsx}"],
    rules: { "react/no-unescaped-entities": "off" },
  },
]);

export default eslintConfig;
