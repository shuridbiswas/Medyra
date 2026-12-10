// The iOS app's own ESLint setup. The repository root's config ignores `mobile/**` on purpose:
// eslint-config-next's DOM rules produce false positives here (jsx-a11y on a React Native
// <Image>) and miss the React Native rules that do apply. See docs/MOBILE_ARCHITECTURE.md.
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["node_modules/**", ".expo/**", "dist/**", "expo-env.d.ts"],
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // Flags the standard load-on-mount effect, because the loader sets a "loading" flag
      // before its first await. There is no API-free way to fetch on mount without it, the
      // extra render is one cheap pass, and every loader here is already keyed on its inputs
      // through useCallback. Turned off deliberately rather than worked around with a
      // Promise.resolve() trick that would hide the pattern from the next reader.
      "react-hooks/set-state-in-effect": "off",
      // Assumes HTML. Its fix is to write `&apos;` / `&quot;`, which a React Native <Text>
      // renders as those literal characters -- following the rule would put visible markup in
      // the UI. An apostrophe in a string is fine here.
      "react/no-unescaped-entities": "off",
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "src/test/**"],
    rules: {
      // Jest module mocks have to be require()d: the factory runs before ES imports resolve.
      "@typescript-eslint/no-require-imports": "off",
      "no-undef": "off",
    },
  },
]);
