import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Loading, Screen } from "../src/components/ui";
import { useSession } from "../src/lib/session";
import { Composer } from "../src/features/feed/composer";

/**
 * Editing a post, or writing one from inside a community. Presented as a form sheet by the root
 * stack, which is what iOS does for a short task started from somewhere else: it keeps what the
 * member was reading visible underneath and dismisses with a swipe.
 *
 * Writing a post from nothing is the Post tab, not this sheet, and the form itself is shared.
 */
export default function Compose() {
  const session = useSession();
  const router = useRouter();
  const { id, community } = useLocalSearchParams<{ id?: string; community?: string }>();
  const editing = typeof id === "string" && id.length > 0;

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;

  return (
    <Screen keyboard>
      <Composer
        viewerId={session.user.id}
        {...(editing ? { editingId: id } : {})}
        {...(!editing && typeof community === "string" && community.length > 0
          ? { fixedCommunityId: community }
          : {})}
        onDone={() => router.back()}
        onCancel={() => router.back()}
      />
    </Screen>
  );
}
