/**
 * jest-expo gives the React Native module mocks and the Metro-style transform. The
 * `transformIgnorePatterns` list is jest-expo's own, which has to name every package that ships
 * untranspiled source -- node_modules is otherwise skipped by the transform.
 *
 * Reanimated 4 ships its own resolver rather than a mock: under Jest there is no UI thread, so
 * it swaps the worklet-backed modules for their web implementations. Without it, importing
 * anything that touches `useAnimatedStyle` fails at require time with an error about
 * `loadUnpackersWithCode`, which does not name Reanimated at all.
 */
module.exports = {
  preset: "jest-expo",
  resolver: "react-native-reanimated/jest/resolver",
  setupFilesAfterEnv: ["<rootDir>/src/test/setup.ts"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/test/**"],
};
