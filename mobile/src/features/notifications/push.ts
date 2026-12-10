import { Platform } from "react-native";

/**
 * Groundwork for native push notifications. **Push is not enabled, and this module sends
 * nothing and stores nothing.**
 *
 * Why it stops short of working, rather than being left out: the device half of push (asking for
 * permission at the right moment, getting an Expo push token, handing it somewhere) is this app's
 * job, but the half that makes it safe is not. Two things are missing on the server, and until
 * both exist, registering a token would be worse than having no push at all:
 *
 * 1. **Server-validated registration.** A push token must be checked and stored by the server
 *    against the caller's verified session -- a token is a send-anything-to-this-device handle,
 *    and a plain client insert into a table would let any signed-in client write one for
 *    themselves with no check on where it came from. There is no table and no endpoint for this,
 *    and this app must not create an unvalidated write path to invent one.
 * 2. **A payload policy, enforced where the message is built.** Medyra's notification rows carry
 *    a type, an actor and an entity id and never any content, precisely so that nothing
 *    quotable leaks. A push payload appears on a lock screen, so the same rule has to hold
 *    there, and more strictly: never a post's text, never a message's text, never anything about
 *    a verification document, a report, or a private community's contents. That belongs in the
 *    sender, which does not exist yet.
 *
 * So `registerForPush` deliberately has nowhere to send the token and says so. When the server
 * side is built, the only change here is to post the token to that endpoint with the member's
 * access token; the permission flow below is already in the right shape.
 *
 * `expo-notifications` is intentionally **not** a dependency yet: adding it to the bundle would
 * put a notification service extension and a push entitlement into the build for a feature that
 * does nothing, and an app that asks iOS for notification permission and then never sends one is
 * a prompt spent for nothing.
 */

export type PushState =
  | { enabled: false; reason: string }
  | { enabled: true; token: string };

/** Where push stands today, for the Settings screen to state plainly. */
export const PUSH_STATUS = {
  available: false,
  /** Said to the member, in the app. It must stay true. */
  note:
    "Push notifications are not set up yet. Medyra will not send you a notification on this device, and nothing on your lock screen can come from Medyra. Check the app for new activity, or read your email.",
} as const;

/**
 * Asks for notification permission and returns a token to register.
 *
 * Not called from anywhere, and it refuses rather than prompting: see the note above. When push
 * is built, this is the one place that should ask, and it should be called from the moment the
 * member turns push on in Settings -- never at launch, never on the back of another prompt. A
 * permission dialog with no context in front of it is a dialog people decline once and for all.
 */
export async function registerForPush(): Promise<PushState> {
  if (Platform.OS === "web") {
    return { enabled: false, reason: "Push is not available in the web build." };
  }
  return {
    enabled: false,
    reason:
      "Push is not set up: there is no server endpoint to register a device token with, and no " +
      "sender to build a payload that keeps content out of it.",
  };
}

/**
 * What the server must do before this is turned on. Kept here, next to the code that would call
 * it, so the two cannot drift apart.
 *
 * - A `push_devices` table keyed by `(user_id, token)`, with **no client insert grant**: tokens
 *   are written only by a server route that takes the member from a verified Supabase access
 *   token, never from the request body, and validates the token's shape and its project.
 * - A row is removed on sign-out, on a `trusted_device_resets` event, and when Expo reports the
 *   token as no longer registered.
 * - The sender honours `notification_preferences`, skips blocked pairs and suspended members
 *   exactly as the notification triggers do, and builds the payload from the notification's
 *   **type** only -- no body text, no names beyond the actor's display name, nothing about
 *   verification, reports, messages or private community contents.
 * - Nothing about student verification is ever pushed. A verification decision is emailed and
 *   shown in the app; a lock screen is not a place for it.
 */
export const PUSH_SERVER_REQUIREMENTS = true as const;
