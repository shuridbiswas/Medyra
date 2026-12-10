import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useSession } from "../../src/lib/session";
import { Loading } from "../../src/components/ui";
import { unreadCount } from "../../src/features/notifications/api";

/**
 * The signed-in app. `NativeTabs` renders the real UIKit tab bar, which is what gives the app
 * the iOS 26 liquid-glass treatment, the correct selection behaviour and a tab bar that minimises
 * as a list scrolls -- none of which a JavaScript tab bar reproduces convincingly.
 *
 * The tabs are static, as they must be: adding or removing one at runtime remounts the navigator
 * and loses every screen's state.
 */
export default function TabsLayout() {
  const session = useSession();
  const [unread, setUnread] = useState(0);

  const memberId = session.state === "member" ? session.user.id : null;

  useEffect(() => {
    if (!memberId) return;
    let active = true;
    void unreadCount(memberId).then((n) => {
      if (active) setUnread(n);
    });
    return () => {
      active = false;
    };
  }, [memberId]);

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

      <NativeTabs.Trigger name="network">
        <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} md="people" />
        <NativeTabs.Trigger.Label>Network</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="communities">
        <NativeTabs.Trigger.Icon
          sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }}
          md="forum"
        />
        <NativeTabs.Trigger.Label>Communities</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="notifications">
        <NativeTabs.Trigger.Icon sf={{ default: "bell", selected: "bell.fill" }} md="notifications" />
        <NativeTabs.Trigger.Label>Alerts</NativeTabs.Trigger.Label>
        {unread > 0 ? (
          <NativeTabs.Trigger.Badge>{unread > 99 ? "99+" : String(unread)}</NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon sf={{ default: "person", selected: "person.fill" }} md="person" />
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
