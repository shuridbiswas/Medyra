import { useCallback, useState } from "react";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../src/theme";
import {
  Avatar,
  Button,
  EmptyState,
  Loading,
  Panel,
  Screen,
  Segmented,
  Text,
  Icon,
  NOTIFICATION_ICONS,
} from "../src/components/ui";
import { RelativeTime } from "../src/components/relative-time";
import { useSession } from "../src/lib/session";
import {
  communityTarget,
  describe,
  fetchNotifications,
  livesOnWebsite,
  markAllRead,
  markRead,
  targetOf,
  type NotificationRow,
} from "../src/features/notifications/api";
import { PUSH_STATUS } from "../src/features/notifications/push";
import { fetchMyRequests } from "../src/features/student-verification/api";
import { STATUS_LABEL } from "../src/features/student-verification/content";
import { isOpen, type RequestStatus } from "../src/features/student-verification/machine";

const WEB = "https://medyra.ca";

/**
 * The notification inbox.
 *
 * Rows carry a type, an actor and an entity id and never any text from the content they are
 * about, so every sentence here is written from the type -- there is nothing to quote, by design.
 * A tap marks that row read and opens it where the app has a screen; where it does not
 * (messaging, the forum, mentorship) the row still reads correctly and offers the website rather
 * than doing nothing.
 *
 * The verification line at the top is **not** a notification: there is no notification type for
 * verification, because decisions are emailed. It is the member's own open request, read from
 * `student_verification_requests`, and it is labelled as a status so it is not mistaken for one.
 */
export default function Notifications() {
  const session = useSession();
  const theme = useTheme();
  const router = useRouter();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [verification, setVerification] = useState<{ id: string; status: RequestStatus } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const [notifications, requests] = await Promise.all([
      fetchNotifications(viewerId),
      fetchMyRequests(viewerId),
    ]);
    setRows(notifications);
    const open = requests.find((r) => isOpen(r.status as RequestStatus));
    setVerification(open ? { id: open.id, status: open.status as RequestStatus } : null);
    setLoading(false);
  }, [viewerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member" || !viewerId) return <Redirect href="/" />;
  const me = viewerId;

  const unread = rows.filter((r) => r.read_at === null);
  const shown = filter === "unread" ? unread : rows;

  async function open(row: NotificationRow) {
    if (row.read_at === null) {
      setRows((previous) =>
        previous.map((r) => (r.id === row.id ? { ...r, read_at: new Date().toISOString() } : r)),
      );
      await markRead(row.id, me);
    }
    const direct = targetOf(row);
    if (direct) {
      router.push(direct as never);
      return;
    }
    const community = await communityTarget(row);
    if (community) router.push(community as never);
  }

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <View style={styles.header}>
        <Text variant="title" tone="heading" style={styles.grow}>
          Notifications
        </Text>
        {unread.length > 0 ? (
          <Button
            label="Mark all read"
            variant="quiet"
            haptic={false}
            onPress={async () => {
              const now = new Date().toISOString();
              setRows((previous) => previous.map((r) => ({ ...r, read_at: r.read_at ?? now })));
              await markAllRead(me);
            }}
          />
        ) : null}
      </View>

      {verification ? (
        <Panel tone="tint">
          <Text variant="label" tone="onTint">
            Your verification request
          </Text>
          <Text variant="small" tone="onTint">
            {STATUS_LABEL[verification.status].en}. Decisions are sent to you by email as well.
          </Text>
          <Button
            label="Open your request"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: "/verification/request/[id]",
                params: { id: verification.id },
              })
            }
          />
        </Panel>
      ) : null}

      <Segmented
        label="Show"
        options={[
          { value: "all", label: "All" },
          { value: "unread", label: unread.length > 0 ? `Unread (${unread.length})` : "Unread" },
        ]}
        value={filter}
        onChange={(value) => setFilter(value as "all" | "unread")}
      />

      {loading ? (
        <Loading />
      ) : shown.length === 0 ? (
        <EmptyState
          title={filter === "unread" ? "Nothing unread" : "No notifications yet"}
          body={
            filter === "unread"
              ? "You are up to date."
              : "When somebody connects with you, comments on your post, or there is news from a community, it appears here."
          }
        />
      ) : (
        <View style={styles.list}>
          {shown.map((row) => {
            const name =
              [row.actor?.first_name, row.actor?.last_name].filter(Boolean).join(" ") || "Medyra";
            const elsewhere = livesOnWebsite(row);
            return (
              <Pressable
                key={row.id}
                onPress={() => void open(row)}
                accessibilityRole="button"
                accessibilityLabel={describe(row)}
                style={[
                  styles.row,
                  {
                    backgroundColor:
                      row.read_at === null ? theme.color.tint : theme.color.surface,
                    borderColor: theme.color.border,
                  },
                ]}
              >
                <View>
                  <Avatar name={name} path={row.actor?.avatar_path ?? null} size="sm" />
                  {/*
                    What kind of notification this is, badged on the avatar. The sentence already
                    says it, so this adds nothing new -- it makes a long inbox scannable, and it
                    gives anonymous forum notifications, which have no actor at all, something to
                    show besides the fallback initial.
                  */}
                  {NOTIFICATION_ICONS[row.type as keyof typeof NOTIFICATION_ICONS] ? (
                    <View
                      style={[
                        styles.kind,
                        { backgroundColor: theme.color.surface, borderColor: theme.color.border },
                      ]}
                    >
                      <Icon
                        {...NOTIFICATION_ICONS[row.type as keyof typeof NOTIFICATION_ICONS]}
                        size="xs"
                        color={theme.color.accent}
                      />
                    </View>
                  ) : null}
                </View>
                <View style={styles.grow}>
                  <Text variant="small" tone={row.read_at === null ? "heading" : undefined}>
                    {describe(row)}
                  </Text>
                  <RelativeTime iso={row.created_at} />
                  {elsewhere ? (
                    <Text variant="tiny" tone="muted">
                      This part of Medyra is on the website.
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      <Panel>
        <Text variant="label" tone="heading">
          Push notifications
        </Text>
        <Text variant="tiny" tone="muted">
          {PUSH_STATUS.note}
        </Text>
      </Panel>

      <Button
        label="Open notifications on the website"
        variant="quiet"
        haptic={false}
        onPress={() => void Linking.openURL(`${WEB}/notifications`)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  grow: { flex: 1, gap: 2 },
  kind: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { gap: space.sm },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
