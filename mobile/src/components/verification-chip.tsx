import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Host, BottomSheet, RNHostView } from "@expo/ui";
import { radius, space, useTheme } from "../theme";
import { Text } from "./ui/text";
import {
  credentialTitle,
  institutionName,
  methodLabel,
  type MemberBadge,
} from "../features/verification/api";

/**
 * The one verification badge in the app, matching `src/components/verification-chip.tsx` on the
 * web: a blue "Verified" pill when the member has at least one valid credential, otherwise a
 * grey "Not Verified". The credentials come from `verified_badges()`; nothing on the device can
 * change what this shows.
 *
 * Tapping a blue pill opens a sheet saying exactly what was verified -- the claim, the
 * institution, the method and the date -- and repeats the scope limit, because "Verified" on its
 * own invites a reader to assume far more than student status.
 *
 * Do not add a second badge here (professional licence, employer, work email). None of those has
 * a verification process behind it today.
 */
export function VerificationChip({ badge }: { badge?: MemberBadge | null }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const credentials = badge?.credentials ?? [];

  if (credentials.length === 0) {
    return (
      <View
        style={[styles.pill, { backgroundColor: theme.color.sand, borderColor: theme.color.border }]}
      >
        <Text variant="tiny" tone="muted">
          Not Verified
        </Text>
      </View>
    );
  }

  // Deliberately not a brand colour: verification is a fact about the account, not a Medyra
  // flourish, and the website uses blue for the same reason.
  const blueFill = theme.scheme === "dark" ? "#1e3a5f" : "#dbeafe";
  const blueText = theme.scheme === "dark" ? "#bfdbfe" : "#1e40af";
  const first = credentials[0];

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Verified: ${first ? credentialTitle(first) : "credential"}. Shows what was verified.`}
        style={[styles.pill, { backgroundColor: blueFill, borderColor: blueFill }]}
      >
        <Text variant="tiny" style={{ color: blueText }}>
          Verified
        </Text>
      </Pressable>

      <Host style={styles.host}>
        <BottomSheet isPresented={open} onDismiss={() => setOpen(false)}>
          {/*
            A sheet's children land in a SwiftUI `Group`, so React Native content has to be
            hosted rather than handed over bare: unwrapped, it has no intrinsic size and
            stretches to fill instead of reporting its height -- and with no `snapPoints` this
            sheet is `fitToContents`, so its height is exactly what that measurement returns.
            `vertical` hugs the content's height while the width still fills.
          */}
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.sheet, { backgroundColor: theme.color.surface }]}>
              <Text variant="heading" tone="heading">
                What was verified
              </Text>
              {credentials.map((c) => (
                <View
                  key={`${c.institution_name}-${c.claim_type}-${c.program_name ?? ""}`}
                  style={styles.group}
                >
                  <Row label="Credential" value={credentialTitle(c)} strong />
                  <Row label="Institution" value={institutionName(c)} />
                  <Row label="Verification method" value={methodLabel(c.verification_method)} />
                  <Row label="Last verified" value={c.verified_at?.slice(0, 10) ?? "Unknown"} />
                </View>
              ))}
              <Text variant="small" tone="muted">
                Credential scope: student status, not professional licensure.
              </Text>
            </View>
          </RNHostView>
        </BottomSheet>
      </Host>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant={strong ? "bodyStrong" : "small"} tone="heading" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    alignSelf: "center",
  },
  // The sheet host must not intercept touches when nothing is presented.
  host: { position: "absolute", width: 0, height: 0 },
  sheet: { padding: space.xl, gap: space.lg },
  group: { gap: space.xs },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.lg },
  value: { flexShrink: 1, textAlign: "right" },
});
