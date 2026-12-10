import { useCallback, useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../../src/theme";
import { Avatar, Button, EmptyState, Loading, Panel, Screen, Text } from "../../src/components/ui";
import { RelativeTime } from "../../src/components/relative-time";
import { useSession } from "../../src/lib/session";
import {
  describe,
  fetchNotifications,
  markAllRead,
  targetOf,
  type NotificationRow,
} from "../../src/features/notifications/api";

/**
 * The notification inbox. Rows carry a type, an actor and an entity id and never any text from
 * the content they are about, so every sentence here is written from the type -- there is nothing
 * to quote.
 */
export default function Notifications() {
  const session = useSession();
  const theme = useTheme();
  const router = useRouter();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    setLoading(true);
    setRows(await fetchNotifications(viewerId));
    setLoading(false);
  }, [viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading") return <Loading />;
  if (session.state !== "member") return <Redirect href="/" />;
  const me = session.user.id;
  const unread = rows.filter((row) => row.read_at === null).length;

  return (
    <Screen onRefresh={() => void load()} refreshing={loading}>
      <View style={styles.header}>
        <Text variant="title" tone="heading">
          Notifications
        </Text>
        {unread > 0 ? (
          <Button
            label="Mark all read"
            variant="quiet"
            haptic={false}
            onPress={async () => {
              await markAllRead(me);
              await load();
            }}
          />
        ) : null}
      </View>

      {loading && rows.length === 0 ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nothing yet"
          body="Connection requests, comments on your posts and replies will show up here."
        />
      ) : (
        rows.map((row) => {
          const target = targetOf(row);
          const name =
            [row.actor?.first_name, row.actor?.last_name].filter(Boolean).join(" ") || "Medyra";
          return (
            <Pressable
              key={row.id}
              disabled={target === null}
              onPress={() => target && router.push(target)}
              accessibilityRole={target ? "link" : "text"}
              accessibilityLabel={describe(row)}
              style={[
                styles.row,
                {
                  backgroundColor: row.read_at === null ? theme.color.tint : theme.color.surface,
                  borderColor: row.read_at === null ? theme.color.tintBorder : theme.color.border,
                },
              ]}
            >
              <Avatar name={name} path={row.actor?.avatar_path ?? null} size="sm" />
              <View style={styles.rowText}>
                <Text variant="small">{describe(row)}</Text>
                <RelativeTime iso={row.created_at} />
              </View>
            </Pressable>
          );
        })
      )}

      <Panel>
        <Text variant="tiny" tone="muted">
          Medyra does not send push notifications or notification emails yet. This list is the only
          place they appear.
        </Text>
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
});
