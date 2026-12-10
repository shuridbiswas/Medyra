/**
 * jest-expo gives the React Native module mocks and the Metro-style transform. The
 * `transformIgnorePatterns` list is jest-expo's own, which has to name every package that ships
 * untranspiled source -- node_modules is otherwise skipped by the transform.
 */
module.exports = {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/src/test/setup.ts"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/test/**"],
};
