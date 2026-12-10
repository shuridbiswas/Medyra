import { Redirect } from "expo-router";
import { useSession } from "../src/lib/session";
import { Loading } from "../src/components/ui";

/**
 * The entry gate, in the same order as the web's routing and `proxy.ts`: a signed-in, onboarded
 * member who has passed the second step lands on the feed; a session that still owes the step
 * goes to the code screen; someone mid-onboarding is sent to finish it; everyone else sees the
 * welcome screen.
 *
 * This is a convenience, not a control. Every read and write behind it is checked again by row
 * level security, which is what actually decides what a session can see.
 */
export default function Index() {
  const session = useSession();

  if (session.state === "loading") return <Loading label="Signing you in" />;
  if (session.state === "signed-out") return <Redirect href="/welcome" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;
  return <Redirect href="/(tabs)" />;
}
