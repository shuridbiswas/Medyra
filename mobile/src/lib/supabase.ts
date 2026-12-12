import "react-native-url-polyfill/auto";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupportedStorage } from "@supabase/supabase-js";
import { readConfig } from "./env";

/**
 * The one place a Supabase client is created, mirroring the rule in `src/lib/supabase/` on the
 * web. Only the publishable key is ever used.
 *
 * Session storage: `expo-secure-store` keeps values in the iOS keychain, but warns above 2048
 * bytes per entry and a Supabase session carrying a JWT routinely exceeds that. So the session
 * is split across numbered entries with a count entry beside them. Writing a shorter session
 * than last time must delete the entries that are now past the end, or a later read would
 * stitch a fresh session onto a stale tail and produce a token that parses but is wrong.
 *
 * On web (`npm run web`, useful for a quick look from a machine without Xcode) SecureStore does
 * not exist, so AsyncStorage stands in. That path is for development only: it is not secure
 * storage, and the real app is iOS.
 */
const CHUNK = 1800;
const countKey = (key: string) => `${key}.count`;
const partKey = (key: string, index: number) => `${key}.${index}`;

const secureStorage: SupportedStorage = {
  async getItem(key) {
    const rawCount = await SecureStore.getItemAsync(countKey(key));
    if (rawCount === null) return null;
    const count = Number.parseInt(rawCount, 10);
    if (!Number.isInteger(count) || count < 1) return null;

    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = await SecureStore.getItemAsync(partKey(key, i));
      // A missing part means the stored value is torn; treat the whole thing as absent rather
      // than returning a truncated session that would fail in a confusing way later.
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },

  async setItem(key, value) {
    const previous = await SecureStore.getItemAsync(countKey(key));
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK) chunks.push(value.slice(i, i + CHUNK));
    if (chunks.length === 0) chunks.push("");

    for (let i = 0; i < chunks.length; i += 1) {
      await SecureStore.setItemAsync(partKey(key, i), chunks[i] ?? "");
    }
    await SecureStore.setItemAsync(countKey(key), String(chunks.length));

    const old = previous === null ? 0 : Number.parseInt(previous, 10);
    for (let i = chunks.length; i < old; i += 1) {
      await SecureStore.deleteItemAsync(partKey(key, i));
    }
  },

  async removeItem(key) {
    const rawCount = await SecureStore.getItemAsync(countKey(key));
    const count = rawCount === null ? 0 : Number.parseInt(rawCount, 10);
    for (let i = 0; i < count; i += 1) {
      await SecureStore.deleteItemAsync(partKey(key, i));
    }
    await SecureStore.deleteItemAsync(countKey(key));
  },
};

const storage: SupportedStorage = Platform.OS === "web" ? AsyncStorage : secureStorage;

const result = readConfig();

/** Null when configuration is missing or refused; the UI shows `configError` instead of signing in. */
export const supabase = result.ok
  ? createClient(result.config.supabaseUrl, result.config.supabaseKey, {
      auth: {
        storage,
        autoRefreshToken: true,
        persistSession: true,
        // There is no browser URL to read a session out of in a native app.
        detectSessionInUrl: false,
      },
    })
  : null;

/**
 * The client, for code that only runs on a signed-in screen.
 *
 * `supabase` above is nullable because configuration can be missing or refused. But
 * `app/_layout.tsx` checks `configError` and renders the error screen *instead of* the navigator,
 * so no screen -- and nothing a screen calls -- can reach this with a null client. Feature code
 * uses this rather than repeating the same unreachable guard in every function.
 *
 * It throws rather than returning null so a mistake is loud in development instead of becoming a
 * screen that silently shows nothing.
 */
export function db() {
  if (!supabase) throw new Error("Supabase is not configured; this should be unreachable from a screen.");
  return supabase;
}

export const configError = result.ok ? null : result.reason;
export const projectRef = result.ok ? result.config.projectRef : null;
/** The project URL, for building public storage URLs. */
export const supabaseUrl = result.ok ? result.config.supabaseUrl : null;
/** The web app, which is the only place that may hold a sign-in code or the writer key. */
export const webUrl = result.ok ? result.config.webUrl : null;

/** The caller's own access token, for the web app's step-up endpoints. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
