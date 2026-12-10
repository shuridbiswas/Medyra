import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

/**
 * The app's view of who is signed in. This is the native counterpart of `requireMember()` on the
 * web, and it is deliberately *not* equivalent: see `docs/MOBILE_IOS.md` §2. The web gate also
 * enforces the emailed second step through cookies, which a native client cannot participate in,
 * so `state === "member"` here means "signed in and onboarded", never "passed a second step".
 * Do not present it as the latter.
 *
 * Every piece of state is written from an asynchronous callback, never synchronously in an
 * effect body, and the loading state is derived rather than stored. That keeps one render per
 * change instead of a cascade, and it is why `profileFor` exists.
 */
export type MemberProfile = {
  id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  headline: string | null;
  avatar_path: string | null;
  onboarding_completed: boolean;
};

type SessionState =
  | { state: "loading" }
  | { state: "signed-out" }
  | { state: "onboarding-pending"; user: User }
  | { state: "member"; user: User; profile: MemberProfile };

type Ctx = SessionState & { reload: () => void };

const SessionContext = createContext<Ctx>({ state: "loading", reload: () => {} });

const PROFILE_COLUMNS =
  "id, username, first_name, last_name, headline, avatar_path, onboarding_completed";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  // With no client there is nothing to wait for, so start resolved rather than hang on "loading".
  const [sessionResolved, setSessionResolved] = useState(() => supabase === null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  /** The user id `profile` belongs to, so "still loading" can be derived by comparison. */
  const [profileFor, setProfileFor] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  // Supabase only refreshes tokens while the app is in the foreground; without this a session
  // can look valid and then fail on the first request after the app is reopened.
  useEffect(() => {
    // Captured locally: the listener runs long after this effect, and the narrowing of the
    // imported binding does not reach into the callback.
    const client = supabase;
    if (!client) return;
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    });
    client.auth.startAutoRefresh();
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setSessionResolved(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionResolved(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const client = supabase;
    const userId = session?.user.id ?? null;
    if (!client || !userId) return;
    let active = true;
    void client
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        setProfile((data as MemberProfile | null) ?? null);
        setProfileFor(userId);
      });
    return () => {
      active = false;
    };
  }, [session?.user.id, reloadCount]);

  const value = useMemo<Ctx>(() => {
    const reload = () => setReloadCount((n) => n + 1);
    if (!sessionResolved) return { state: "loading", reload };
    if (!session) return { state: "signed-out", reload };
    // A session whose profile has not arrived yet, or belongs to whoever was signed in before.
    if (profileFor !== session.user.id) return { state: "loading", reload };
    if (!profile?.onboarding_completed) {
      return { state: "onboarding-pending", user: session.user, reload };
    }
    return { state: "member", user: session.user, profile, reload };
  }, [sessionResolved, session, profile, profileFor]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
