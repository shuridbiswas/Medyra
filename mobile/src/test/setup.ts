/**
 * Test setup. Three rules shape what is mocked here:
 *
 * 1. Nothing in a test may reach the real Supabase project. There is no network stub, so a call
 *    that slips through fails loudly rather than reading or writing live data.
 * 2. Native modules are mocked only where the real one cannot run under Node. The theme, the
 *    validation, the option lists and the zod schemas are plain TypeScript and are tested as-is.
 * 3. Nothing here sets a credential. The environment is left empty on purpose, so a test that
 *    depends on one fails instead of quietly using a developer's own key.
 */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}));

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void store.delete(k)),
  };
});

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-font", () => ({
  useFonts: () => [true, null],
  isLoaded: () => true,
}));

jest.mock("expo-symbols", () => {
  const React = require("react");
  return { SymbolView: (props: Record<string, unknown>) => React.createElement("SymbolView", props) };
});

jest.mock("expo-image", () => {
  const React = require("react");
  return { Image: (props: Record<string, unknown>) => React.createElement("Image", props) };
});

jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })),
  MediaTypeOptions: { Images: "Images" },
}));

// React Native Testing Library unmounts after each test itself; only the mocks need resetting.
afterEach(() => {
  jest.clearAllMocks();
});
