import { useCallback, useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { space } from "../../src/theme";
import {
  Avatar,
  Button,
  Card,
  Loading,
  Panel,
  Screen,
  Text,
  TextField,
} from "../../src/components/ui";
import { useSession } from "../../src/lib/session";
import { pickImage } from "../../src/lib/image";
import { AVATAR_MAX_BYTES } from "../../src/features/onboarding/schemas";
import {
  fetchOwnProfile,
  fullName,
  saveImage,
  saveProfile,
  type EditableProfile,
} from "../../src/features/profile/api";

/** 5 MB, the `covers` bucket's own limit. */
const COVER_MAX_BYTES = 5 * 1024 * 1024;

const EMPTY: EditableProfile = {
  first_name: "",
  last_name: "",
  headline: "",
  bio: "",
  institution: "",
  qualification: "",
  specialty: "",
  professional_journey: "",
  career_aspirations: "",
  looking_for_mentorship: false,
  open_to_mentor: false,
};

/**
 * Editing your own profile. Only the columns the database grants `update` on are sent, scoped to
 * the signed-in id; row level security checks it again.
 *
 * The username is shown but not editable: changing one is not built on either platform yet, and
 * the profile address depends on it.
 *
 * Education, experience and skills are not editable here yet -- they are lists with their own
 * per-row limits and forms, and a half-built editor for them would be worse than none. They are
 * read-only on the profile and edited on the website; docs/MOBILE_ARCHITECTURE.md records that.
 */
export default function EditProfile() {
  const session = useSession();
  const router = useRouter();
  const [values, setValues] = useState<EditableProfile>(EMPTY);
  const [username, setUsername] = useState<string | null>(null);
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const viewerId = session.state === "member" ? session.user.id : null;

  const load = useCallback(async () => {
    if (!viewerId) return;
    const data = await fetchOwnProfile(viewerId);
    if (data) {
      const p = data.profile;
      setValues({
        first_name: p.first_name ?? "",
        last_name: p.last_name ?? "",
        headline: p.headline ?? "",
        bio: p.bio ?? "",
        institution: p.institution ?? "",
        qualification: p.qualification ?? "",
        specialty: p.specialty ?? "",
        professional_journey: p.professional_journey ?? "",
        career_aspirations: p.career_aspirations ?? "",
        looking_for_mentorship: p.looking_for_mentorship ?? false,
        open_to_mentor: p.open_to_mentor ?? false,
      });
      setUsername(p.username);
      setAvatarPath(p.avatar_path);
      setCoverPath(p.cover_path);
    }
    setLoading(false);
  }, [viewerId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (session.state === "loading" || loading) return <Loading label="Loading your profile" />;
  if (session.state !== "member") return <Redirect href="/" />;
  const me = session.user.id;

  const set = <K extends keyof EditableProfile>(key: K, value: EditableProfile[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setSaved(false);
  };

  async function changeImage(bucket: "avatars" | "covers") {
    setMessage(null);
    const result = await pickImage({
      aspect: bucket === "avatars" ? [1, 1] : [3, 1],
      maxBytes: bucket === "avatars" ? AVATAR_MAX_BYTES : COVER_MAX_BYTES,
    });
    if (result === null) return;
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setBusy(true);
    const outcome = await saveImage({
      userId: me,
      bucket,
      bytes: result.bytes,
      contentType: result.contentType,
      extension: result.extension,
      previousPath: bucket === "avatars" ? avatarPath : coverPath,
    });
    setBusy(false);
    if (!outcome.ok) {
      setMessage(outcome.message);
      return;
    }
    await load();
    setMessage(bucket === "avatars" ? "Photo updated." : "Cover updated.");
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await saveProfile(me, values);
    setBusy(false);
    if (result.ok) {
      setSaved(true);
      router.back();
    } else {
      setMessage(result.message);
    }
  }

  return (
    <Screen keyboard>
      <Card>
        <Text variant="heading" tone="heading">
          Photos
        </Text>
        <View style={styles.photoRow}>
          <Avatar name={fullName({ first_name: values.first_name, last_name: values.last_name })} path={avatarPath} size="lg" />
          <View style={styles.photoActions}>
            <Button label="Change photo" variant="secondary" onPress={() => void changeImage("avatars")} />
            <Button label="Change cover" variant="quiet" haptic={false} onPress={() => void changeImage("covers")} />
          </View>
        </View>
        <Text variant="tiny" tone="muted">
          JPEG, PNG or WebP. Photo up to 2 MB, cover up to 5 MB. Your photos are visible to any
          signed-in member.
        </Text>
      </Card>

      <TextField label="First name" value={values.first_name} onChangeText={(v) => set("first_name", v)} maxLength={60} />
      <TextField label="Last name" value={values.last_name} onChangeText={(v) => set("last_name", v)} maxLength={60} />

      {username ? (
        <Panel>
          <Text variant="label" tone="heading">
            Username
          </Text>
          <Text variant="body">@{username}</Text>
          <Text variant="tiny" tone="muted">
            Usernames cannot be changed yet, on the app or the website.
          </Text>
        </Panel>
      ) : null}

      <TextField
        label="Headline"
        value={values.headline}
        onChangeText={(v) => set("headline", v)}
        maxLength={120}
        counter={{ value: values.headline.length, max: 120 }}
      />
      <TextField
        label="About you"
        value={values.bio}
        onChangeText={(v) => set("bio", v)}
        multiline
        maxLength={1000}
        counter={{ value: values.bio.length, max: 1000 }}
      />

      <TextField label="Institution or organization" value={values.institution} onChangeText={(v) => set("institution", v)} maxLength={120} />
      <TextField label="Education or qualification" value={values.qualification} onChangeText={(v) => set("qualification", v)} maxLength={120} />
      <TextField label="Specialty" value={values.specialty} onChangeText={(v) => set("specialty", v)} maxLength={120} hint="Optional." />

      <TextField
        label="Professional journey"
        value={values.professional_journey}
        onChangeText={(v) => set("professional_journey", v)}
        multiline
        maxLength={2000}
        counter={{ value: values.professional_journey.length, max: 2000 }}
        hint="How you got here. Optional."
      />
      <TextField
        label="Career aspirations"
        value={values.career_aspirations}
        onChangeText={(v) => set("career_aspirations", v)}
        multiline
        maxLength={1000}
        counter={{ value: values.career_aspirations.length, max: 1000 }}
        hint="Where you are heading. Optional."
      />

      <Card>
        <Text variant="heading" tone="heading">
          Mentorship
        </Text>
        <Button
          label={values.open_to_mentor ? "Open to mentoring others" : "Not currently mentoring"}
          variant={values.open_to_mentor ? "primary" : "secondary"}
          onPress={() => set("open_to_mentor", !values.open_to_mentor)}
          accessibilityRole="switch"
          accessibilityState={{ checked: values.open_to_mentor }}
        />
        <Button
          label={values.looking_for_mentorship ? "Looking for a mentor" : "Not looking for a mentor"}
          variant={values.looking_for_mentorship ? "primary" : "secondary"}
          onPress={() => set("looking_for_mentorship", !values.looking_for_mentorship)}
          accessibilityRole="switch"
          accessibilityState={{ checked: values.looking_for_mentorship }}
        />
        <Text variant="tiny" tone="muted">
          These are self-reported and shown to other members as such. Medyra does not verify
          mentorship experience, and a mentor here is not a clinical supervisor.
        </Text>
      </Card>

      <Panel>
        <Text variant="tiny" tone="muted">
          Education, experience and skills are shown on your profile but are edited on the Medyra
          website for now.
        </Text>
      </Panel>

      {message ? (
        <Text variant="small" tone={saved ? "muted" : "danger"} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}

      <Button label="Save changes" block busy={busy} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: "row", gap: space.lg, alignItems: "center" },
  photoActions: { flex: 1, gap: space.sm },
});
