import { Redirect, useRouter } from "expo-router";
import { Loading, Screen, Text } from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { Composer } from "../../src/features/feed/composer";

/**
 * Writing a post, as a tab rather than a sheet.
 *
 * A sheet was the obvious choice and it is the wrong one here: `NativeTabs` declares `tabPress`
 * with `canPreventDefault: false`, so a tab cannot intercept its own selection to present
 * something else -- the tab would switch underneath the sheet either way. A real screen is also
 * the better answer: a half-written post survives a look at the feed and comes back intact,
 * which a dismissed sheet does not.
 */
export default function PostTab() {
  const session = useSession();
  const router = useRouter();

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;

  return (
    <Screen keyboard>
      <Text variant="title" tone="heading">
        New post
      </Text>
      <Composer
        viewerId={session.user.id}
        chooseDestination
        // Posting leaves the composer empty and shows the member the feed, which is where the
        // post now is.
        onDone={() => router.navigate("/(tabs)")}
      />
    </Screen>
  );
}
