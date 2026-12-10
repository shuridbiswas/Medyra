import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../../theme";
import { Avatar, Card, Chip, Panel, Text } from "../../components/ui";
import { VerificationChip } from "../../components/verification-chip";
import { coverUrl } from "../../lib/storage-url";
import { CAREER_STAGE_LABEL, FIELD_LABEL, MEMBER_TYPE_LABEL } from "../onboarding/options";
import { educationRange, employmentLabel, experienceRange } from "./format";
import { fullName, type FullProfile } from "./api";

/**
 * A profile, as both the owner and another member see it. Which fields arrive is the database's
 * decision, not this component's: education, experience and skills are hidden by
 * `private.can_see_profile_details` when a member limits their profile, and the long-form text is
 * blanked by the same rule on the web.
 *
 * An empty list therefore means "nothing here, or not for you", and the note at the bottom says
 * so rather than implying the member has filled in nothing.
 */
export function ProfileView({ data, actions }: { data: FullProfile; actions?: React.ReactNode }) {
  const theme = useTheme();
  const { profile, badge } = data;
  const name = fullName(profile);
  const cover = coverUrl(profile.cover_path);
  const role = MEMBER_TYPE_LABEL(profile.member_type);
  const stage = CAREER_STAGE_LABEL(profile.career_stage);
  const fields = (profile.fields ?? []).map(FIELD_LABEL).filter(Boolean) as string[];
  const skills = data.skills.filter((s) => s.kind === "skill");
  const interests = data.skills.filter((s) => s.kind === "interest");
  const mentorshipAreas = data.skills.filter((s) => s.kind === "mentorship_area");
  const limited = profile.profile_visibility === "connections";

  return (
    <View style={styles.wrap}>
      <View style={[styles.cover, { backgroundColor: theme.color.placeholder }]}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.coverImage} contentFit="cover" transition={150} />
        ) : null}
      </View>

      <View style={styles.identity}>
        <Avatar name={name} path={profile.avatar_path} size="xl" />
        <View style={styles.nameBlock}>
          <View style={styles.nameRow}>
            <Text variant="title" tone="heading" style={styles.name}>
              {name}
            </Text>
            <VerificationChip badge={badge} />
          </View>
          {profile.username ? (
            <Text variant="small" tone="muted">
              @{profile.username}
            </Text>
          ) : null}
          {profile.headline ? <Text variant="body">{profile.headline}</Text> : null}
          <Text variant="small" tone="muted">
            {[role, stage].filter(Boolean).join(" · ")}
          </Text>
          <Text variant="tiny" tone="muted">
            {data.connectionCount} {data.connectionCount === 1 ? "connection" : "connections"}
          </Text>
        </View>
      </View>

      {actions}

      {fields.length > 0 ? (
        <View style={styles.chips}>
          {fields.map((field) => (
            <Chip key={field} label={field} tone="brand" />
          ))}
        </View>
      ) : null}

      {profile.bio ? (
        <Section title="About">
          <Text variant="body">{profile.bio}</Text>
        </Section>
      ) : null}

      {profile.institution || profile.qualification || profile.specialty ? (
        <Section title="Current">
          {profile.qualification ? <Row label="Studying or qualified as" value={profile.qualification} /> : null}
          {profile.institution ? <Row label="Institution or organization" value={profile.institution} /> : null}
          {profile.specialty ? <Row label="Specialty" value={profile.specialty} /> : null}
          <Text variant="tiny" tone="muted">
            Self-reported. Nothing on this card is verified.
          </Text>
        </Section>
      ) : null}

      {profile.professional_journey ? (
        <Section title="Professional journey">
          <Text variant="body">{profile.professional_journey}</Text>
        </Section>
      ) : null}

      {profile.career_aspirations ? (
        <Section title="Career aspirations">
          <Text variant="body">{profile.career_aspirations}</Text>
        </Section>
      ) : null}

      {data.education.length > 0 ? (
        <Section title="Education">
          {data.education.map((item) => (
            <View key={item.id} style={styles.entry}>
              <Text variant="bodyStrong" tone="heading">
                {item.qualification}
              </Text>
              <Text variant="small">{item.institution}</Text>
              <Text variant="tiny" tone="muted">
                {[educationRange(item.start_year, item.end_year, item.currently_studying), item.field_of_study]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {item.description ? (
                <Text variant="small" tone="muted">
                  {item.description}
                </Text>
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}

      {data.experience.length > 0 ? (
        <Section title="Experience">
          {data.experience.map((item) => (
            <View key={item.id} style={styles.entry}>
              <Text variant="bodyStrong" tone="heading">
                {item.title}
              </Text>
              <Text variant="small">{item.organization}</Text>
              <Text variant="tiny" tone="muted">
                {[experienceRange(item.start_date, item.end_date, item.is_current), employmentLabel(item.employment_type)]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {item.description ? (
                <Text variant="small" tone="muted">
                  {item.description}
                </Text>
              ) : null}
            </View>
          ))}
        </Section>
      ) : null}

      {skills.length > 0 || interests.length > 0 ? (
        <Section title="Skills and interests">
          {skills.length > 0 ? (
            <View style={styles.chips}>
              {skills.map((item) => (
                <Chip key={item.id} label={item.name} />
              ))}
            </View>
          ) : null}
          {interests.length > 0 ? (
            <>
              <Text variant="label" tone="muted">
                Interests
              </Text>
              <View style={styles.chips}>
                {interests.map((item) => (
                  <Chip key={item.id} label={item.name} />
                ))}
              </View>
            </>
          ) : null}
        </Section>
      ) : null}

      {profile.open_to_mentor || profile.looking_for_mentorship || mentorshipAreas.length > 0 ? (
        <Section title="Mentorship">
          {profile.open_to_mentor ? <Text variant="body">Open to mentoring others.</Text> : null}
          {profile.looking_for_mentorship ? <Text variant="body">Looking for a mentor.</Text> : null}
          {mentorshipAreas.length > 0 ? (
            <View style={styles.chips}>
              {mentorshipAreas.map((item) => (
                <Chip key={item.id} label={item.name} />
              ))}
            </View>
          ) : null}
          <Text variant="tiny" tone="muted">
            Self-reported. Medyra does not verify mentorship experience, and a mentor here is not a
            clinical supervisor.
          </Text>
        </Section>
      ) : null}

      {limited ? (
        <Panel>
          <Text variant="tiny" tone="muted">
            This member shows their full details to connections only. Anything missing above is
            hidden by that choice, not empty.
          </Text>
        </Panel>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <Text variant="heading" tone="heading">
        {title}
      </Text>
      {children}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="small" tone="muted">
        {label}
      </Text>
      <Text variant="small" style={styles.rowValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  cover: { height: 120, borderRadius: radius.lg, overflow: "hidden" },
  coverImage: { width: "100%", height: "100%" },
  identity: { flexDirection: "row", gap: space.lg, alignItems: "flex-start", marginTop: -space.xxl },
  nameBlock: { flex: 1, gap: 2, paddingTop: space.xxl },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  name: { flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  entry: { gap: 2, paddingTop: space.sm },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.lg },
  rowValue: { flexShrink: 1, textAlign: "right" },
});
