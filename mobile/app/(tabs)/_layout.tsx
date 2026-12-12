import { Redirect } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useSession } from "../../src/lib/session";
import { Loading } from "../../src/components/ui";

/**
 * The signed-in app. `NativeTabs` renders the real UIKit tab bar, which is what gives the app
 * the iOS 26 liquid-glass treatment, the correct selection behaviour and a tab bar that minimises
 * as a list scrolls -- none of which a JavaScript tab bar reproduces convincingly.
 *
 * The tabs are static, as they must be: adding or removing one at runtime remounts the navigator
 * and loses every screen's state.
 *
 * Five tabs, which is the most iOS shows before it folds the rest into "More". Notifications are
 * therefore not a tab: they are the bell on Home, where the unread count lives.
 *
 * The search tab deliberately does NOT set `role="search"`. The role is the more native thing --
 * iOS 26 gives a search tab its own placement -- but that placement overrides where the tab sits
 * in this list, and no iOS build has been produced to see it. The stated order wins until it can
 * be looked at on a device.
 */
export default function TabsLayout() {
  const session = useSession();

  if (session.state === "loading") return <Loading label="Loading Medyra" />;
  if (session.state === "signed-out") return <Redirect href="/welcome" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "onboarding-pending") return <Redirect href="/onboarding" />;

  return (
    <NativeTabs minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="communities">
        <NativeTabs.Trigger.Icon
          sf={{
            default: "bubble.left.and.bubble.right",
            selected: "bubble.left.and.bubble.right.fill",
          }}
          md="forum"
        />
        <NativeTabs.Trigger.Label>Communities</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="post">
        <NativeTabs.Trigger.Icon
          sf={{ default: "square.and.pencil", selected: "square.and.pencil" }}
          md="edit"
        />
        <NativeTabs.Trigger.Label>Post</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="network">
        <NativeTabs.Trigger.Icon
          sf={{ default: "magnifyingglass", selected: "magnifyingglass" }}
          md="search"
        />
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon sf={{ default: "person", selected: "person.fill" }} md="person" />
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
