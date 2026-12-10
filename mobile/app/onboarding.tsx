import { useState } from "react";
import { Redirect } from "expo-router";
import { StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "../src/theme";
import {
  Avatar,
  Button,
  ChipChoice,
  Loading,
  Panel,
  Screen,
  Text,
  TextField,
} from "../src/components/ui";
import { useSession, signOut } from "../src/lib/session";
import { pickImage } from "../src/lib/image";
import {
  CAREER_STAGES,
  FIELDS,
  MEMBER_TYPES,
  PURPOSES,
} from "../src/features/onboarding/options";
import {
  AVATAR_MAX_BYTES,
  STEP_TITLES,
  emptyDraft,
  validateStep,
  type FieldErrors,
  type OnboardingDraft,
} from "../src/features/onboarding/schemas";
import { completeOnboarding } from "../src/features/onboarding/api";

const LAST = STEP_TITLES.length - 1;

/**
 * The five-step wizard, the same five steps and the same rules as the website's onboarding.
 * Nothing is written until the last step: a member who abandons it halfway has an account with no
 * profile, which is exactly the state they were already in.
 *
 * Fields are controlled, like the web's forms, because React 19 resets an uncontrolled form after
 * a submit and a failed save would silently discard everything typed.
 */
export default function Onboarding() {
  const session = useSession();
  const theme = useTheme();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>(emptyDraft);
  const [avatar, setAvatar] = useState<{
    bytes: Uint8Array;
    contentType: string;
    extension: string;
  } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session.state === "signed-out") return <Redirect href="/welcome" />;
  if (session.state === "step-up-required") return <Redirect href="/step-up" />;
  if (session.state === "loading") return <Loading label="Loading your account" />;
  if (session.state === "member") return <Redirect href="/(tabs)" />;

  // Captured here, not read inside the handlers below: a hoisted function declaration does not
  // see the narrowing the guards above established.
  const userId = session.user.id;
  const reload = session.reload;

  const set = <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  const toggle = (key: "fields" | "purposes", value: string, max: number) => {
    setDraft((previous) => {
      const current = previous[key];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : current.length >= max
          ? current
          : [...current, value];
      return { ...previous, [key]: next };
    });
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  async function next() {
    const found = validateStep(step, draft);
    if (found) {
      setErrors(found);
      return;
    }
    setErrors({});
    if (step < LAST) {
      setStep(step + 1);
      return;
    }

    setBusy(true);
    setMessage(null);
    const result = await completeOnboarding({
      userId,
      draft,
      avatar,
    });
    setBusy(false);
    if (result.ok) {
      // The profile row now says onboarding_completed; re-reading it opens the app.
      reload();
      return;
    }
    if (result.field) setErrors({ [result.field]: result.message });
    else setMessage(result.message);
  }

  async function choosePhoto() {
    setErrors((previous) => ({ ...previous, avatar: undefined }));
    const result = await pickImage({ aspect: [1, 1], maxBytes: AVATAR_MAX_BYTES });
    if (result === null) return;
    if (!result.ok) {
      setErrors((previous) => ({ ...previous, avatar: result.message }));
      return;
    }
    setAvatar({ bytes: result.bytes, contentType: result.contentType, extension: result.extension });
  }

  return (
    <Screen keyboard>
      <View style={styles.progress} accessibilityRole="progressbar" accessibilityValue={{ now: step + 1, min: 1, max: STEP_TITLES.length }}>
        {STEP_TITLES.map((title, index) => (
          <View
            key={title}
            style={[
              styles.tick,
              {
                backgroundColor: index <= step ? theme.color.primary : theme.color.border,
              },
            ]}
          />
        ))}
      </View>
      <Text variant="tiny" tone="muted">
        Step {step + 1} of {STEP_TITLES.length}
      </Text>
      <Text variant="title" tone="heading">
        {STEP_TITLES[step]}
      </Text>

      {step === 0 ? (
        <View style={styles.block}>
          <Text variant="body" tone="muted">
            This decides what Medyra suggests to you. You can change it later.
          </Text>
          {MEMBER_TYPES.map((option) => {
            const on = draft.memberType === option.value;
            return (
              <Button
                key={option.value}
                label={option.label}
                variant={on ? "primary" : "secondary"}
                block
                haptic={false}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityHint={option.hint}
                onPress={() => set("memberType", option.value)}
              />
            );
          })}
          {errors.memberType ? <Text variant="small" tone="danger">{errors.memberType}</Text> : null}
        </View>
      ) : null}

      {step === 1 ? (
        <View style={styles.block}>
          <Text variant="body" tone="muted">
            Choose up to five. These are the fields your feed and the member directory use.
          </Text>
          <ChipChoice
            options={FIELDS}
            selected={draft.fields}
            onSelect={(value) => toggle("fields", value, 5)}
            multiple
            label="Fields"
          />
          {errors.fields ? <Text variant="small" tone="danger">{errors.fields}</Text> : null}
        </View>
      ) : null}

      {step === 2 ? (
        <View style={styles.block}>
          <TextField
            label="Institution or organization"
            value={draft.institution}
            onChangeText={(v) => set("institution", v)}
            error={errors.institution}
            placeholder="Université de Montréal"
            maxLength={120}
          />
          <TextField
            label="Current education or qualification"
            value={draft.qualification}
            onChangeText={(v) => set("qualification", v)}
            error={errors.qualification}
            placeholder="BSc Nursing, 3rd year"
            maxLength={120}
          />
          <TextField
            label="Specialty"
            value={draft.specialty}
            onChangeText={(v) => set("specialty", v)}
            error={errors.specialty}
            hint="Optional."
            maxLength={120}
          />
          <View style={styles.block}>
            <Text variant="label" tone="heading">
              Career stage
            </Text>
            <ChipChoice
              options={CAREER_STAGES}
              selected={draft.careerStage ? [draft.careerStage] : []}
              onSelect={(value) => set("careerStage", value)}
              label="Career stage"
            />
            {errors.careerStage ? <Text variant="small" tone="danger">{errors.careerStage}</Text> : null}
          </View>
          <Panel>
            <Text variant="tiny" tone="muted">
              Medyra does not ask where you live. Nothing here is verified -- it is what you tell
              other members about yourself.
            </Text>
          </Panel>
        </View>
      ) : null}

      {step === 3 ? (
        <View style={styles.block}>
          <Text variant="body" tone="muted">
            Choose everything that applies. Only you can see these answers.
          </Text>
          <ChipChoice
            options={PURPOSES}
            selected={draft.purposes}
            onSelect={(value) => toggle("purposes", value, 7)}
            multiple
            label="Reasons for joining"
          />
          {errors.purposes ? <Text variant="small" tone="danger">{errors.purposes}</Text> : null}
        </View>
      ) : null}

      {step === 4 ? (
        <View style={styles.block}>
          <View style={styles.photoRow}>
            <Avatar name={draft.headline || "?"} path={null} size="lg" />
            <View style={styles.photoText}>
              <Button
                label={avatar ? "Choose a different photo" : "Add a photo"}
                variant="secondary"
                onPress={choosePhoto}
              />
              <Text variant="tiny" tone="muted">
                {avatar ? "Ready to upload." : "Optional. JPEG, PNG or WebP, under 2 MB."}
              </Text>
            </View>
          </View>
          {errors.avatar ? <Text variant="small" tone="danger">{errors.avatar}</Text> : null}

          <TextField
            label="Username"
            value={draft.username}
            onChangeText={(v) => set("username", v.toLowerCase())}
            error={errors.username}
            hint="Letters, numbers and underscores. This is your profile address and cannot be changed yet."
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
          />
          <TextField
            label="Headline"
            value={draft.headline}
            onChangeText={(v) => set("headline", v)}
            error={errors.headline}
            placeholder="Nursing student, interested in community health"
            maxLength={120}
            counter={{ value: draft.headline.length, max: 120 }}
          />
          <TextField
            label="About you"
            value={draft.bio}
            onChangeText={(v) => set("bio", v)}
            error={errors.bio}
            hint="Optional. Visible to other members."
            multiline
            maxLength={1000}
            counter={{ value: draft.bio.length, max: 1000 }}
          />
        </View>
      ) : null}

      {message ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {step > 0 ? (
          <Button label="Back" variant="quiet" haptic={false} onPress={() => setStep(step - 1)} />
        ) : (
          <Button label="Sign out" variant="quiet" haptic={false} onPress={signOut} />
        )}
        <Button
          label={step === LAST ? "Finish" : "Continue"}
          busy={busy}
          onPress={next}
          style={styles.grow}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: "row", gap: space.xs },
  tick: { flex: 1, height: 4, borderRadius: radius.pill },
  block: { gap: space.md },
  photoRow: { flexDirection: "row", gap: space.lg, alignItems: "center" },
  photoText: { flex: 1, gap: space.xs },
  actions: { flexDirection: "row", gap: space.md, alignItems: "center" },
  grow: { flex: 1 },
});
