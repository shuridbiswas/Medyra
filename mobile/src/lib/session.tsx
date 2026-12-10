import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { stepUpNeeded } from "../features/step-up/api";

/**
 * The app's view of who is signed in, and what they still have to do.
 *
 * `state === "member"` means signed in, past the second step, and onboarded. The second step is
 * the one the database records (migration 20261209000001): until this session has that record,
 * row level security treats it as not a member, so there is no point showing the app. That is why
 * "step-up-required" comes before everything but sign-in.
 *
 * Reading your own profile is still allowed without the step, which is why the profile can be
 * fetched alongside the check rather than after it.
 *
 * Every piece of state is written from an asynchronous callback, never synchronously in an effect
 * body, and the loading state is derived rather than stored.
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
  | { state: "step-up-required"; user: User }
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
  const [stepUp, setStepUp] = useState(false);
  /** The user id `profile` and `stepUp` belong to, so "still loading" can be derived. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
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
    void Promise.all([
      client.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle(),
      stepUpNeeded(),
    ]).then(([{ data }, needed]) => {
      if (!active) return;
      setProfile((data as MemberProfile | null) ?? null);
      setStepUp(needed);
      setLoadedFor(userId);
    });
    return () => {
      active = false;
    };
  }, [session?.user.id, reloadCount]);

  const value = useMemo<Ctx>(() => {
    const reload = () => setReloadCount((n) => n + 1);
    if (!sessionResolved) return { state: "loading", reload };
    if (!session) return { state: "signed-out", reload };
    // Nothing has arrived yet for this member, or what we have belongs to whoever was here before.
    if (loadedFor !== session.user.id) return { state: "loading", reload };
    if (stepUp) return { state: "step-up-required", user: session.user, reload };
    if (!profile?.onboarding_completed) {
      return { state: "onboarding-pending", user: session.user, reload };
    }
    return { state: "member", user: session.user, profile, reload };
  }, [sessionResolved, session, profile, stepUp, loadedFor]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
