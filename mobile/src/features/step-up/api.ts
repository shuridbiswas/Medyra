import { accessToken, supabase, webUrl } from "../../lib/supabase";

/**
 * The second sign-in step, from a client that is not the website.
 *
 * The code never exists in this app: the web app emails it and keeps its digest in the database
 * (migration 20261209000002), and this app only forwards what the member types. The member's own
 * Supabase access token is the whole authorisation; it is sent to the Medyra web app and to
 * nowhere else.
 */
export type StepUpResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

const OFFLINE = "Could not reach Medyra. Check your connection and try again.";

/** Whether this sign-in still has to pass the step. False when the database does not require it. */
export async function stepUpNeeded(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("member_step_up_needed");
  // A failure here is not a reason to hold a member on the code screen: the database refuses
  // unconfirmed sessions on its own, so the worst case is an empty app, not an open one.
  if (error) return false;
  return data === true;
}

async function post<T extends object>(path: string, body?: object): Promise<StepUpResult<T>> {
  const token = await accessToken();
  if (!token || !webUrl) return { ok: false, error: "Sign in again." };
  try {
    const response = await fetch(`${webUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const payload: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = (payload as { error?: unknown }).error;
      return { ok: false, error: typeof error === "string" ? error : "Something went wrong." };
    }
    return { ok: true, ...(payload as T) };
  } catch {
    return { ok: false, error: OFFLINE };
  }
}

/** Asks for a fresh code. It goes to the member's own address; nothing about it comes back here. */
export const requestCode = () => post<{ sentTo: string; minutes: number }>("/api/auth/step-up/start");

/** Sends the typed code for checking. Success means the database now has the record. */
export const submitCode = (code: string) =>
  post("/api/auth/step-up/verify", { code: code.replace(/\s/g, "") });
