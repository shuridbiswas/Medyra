import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { space } from "../../theme";
import { Avatar, Card, Chip, Text } from "../../components/ui";
import { VerificationChip } from "../../components/verification-chip";
import { FIELD_LABEL, MEMBER_TYPE_LABEL } from "../onboarding/options";
import type { DirectoryMember } from "./api";

/** One member in a list: the directory, connection requests, a connections list. */
export function MemberRow({
  member,
  action,
}: {
  member: DirectoryMember;
  action?: React.ReactNode;
}) {
  const name = [member.first_name, member.last_name].filter(Boolean).join(" ") || "Member";
  const role = MEMBER_TYPE_LABEL(member.member_type);
  const fields = (member.fields ?? []).slice(0, 2).map(FIELD_LABEL).filter(Boolean) as string[];

  return (
    <Card>
      <View style={styles.row}>
        <Link href={`/member/${member.username ?? ""}`} asChild>
          <Pressable
            style={styles.who}
            accessibilityRole="link"
            accessibilityLabel={`${name}, open profile`}
            disabled={!member.username}
          >
            <Avatar name={name} path={member.avatar_path} />
            <View style={styles.text}>
              <View style={styles.nameRow}>
                <Text variant="bodyStrong" tone="heading" numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
                <VerificationChip badge={member.badge} />
              </View>
              {member.headline ? (
                <Text variant="small" tone="muted" numberOfLines={2}>
                  {member.headline}
                </Text>
              ) : role ? (
                <Text variant="small" tone="muted">
                  {role}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Link>
        {action}
      </View>

      {fields.length > 0 || member.open_to_mentor || member.looking_for_mentorship ? (
        <View style={styles.chips}>
          {fields.map((field) => (
            <Chip key={field} label={field} />
          ))}
          {/*
            Both of these are flags the member ticked about themselves. The label carries
            "self-reported" because the chip is read as a claim about them either way, and only
            the badge from `verified_badges()` means anything was checked.
          */}
          {member.open_to_mentor ? <Chip label="Open to mentor (self-reported)" tone="brand" /> : null}
          {member.looking_for_mentorship ? <Chip label="Looking for a mentor (self-reported)" /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  who: { flexDirection: "row", alignItems: "center", gap: space.md, flex: 1 },
  text: { flex: 1, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
  name: { flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
});
