import { useFonts } from "expo-font";
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";

/**
 * Plus Jakarta Sans for headings, Inter for body: the brand faces, the same two the website
 * loads. Only the weights the type scale in `tokens.ts` actually names are bundled -- each one
 * is a file in the app, so an unused weight is dead weight on a phone.
 *
 * Returns false while loading. The app renders a plain splash until then rather than drawing
 * one frame in the system face and reflowing, which looks broken on a slow first launch.
 */
export function useBrandFonts(): boolean {
  const [loaded, error] = useFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  // A font that fails to load must not hold the app hostage: iOS falls back to the system face,
  // which is plainer than the brand but perfectly readable.
  return loaded || error !== null;
}
