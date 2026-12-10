import { render } from "@testing-library/react-native";
import { ThemeProvider } from "../theme";
import { SafetyNotice } from "./safety-notice";
import { VerificationChip } from "./verification-chip";
import { Button, Chip, TextField } from "./ui";

/**
 * In React Native Testing Library 14 `render` is async and the queries hang off what it resolves
 * to, so every test awaits this and reads queries off the result rather than the module-level
 * `screen`. `override` is the only thing `ThemeProvider` takes an override for: the app itself
 * always follows the system appearance and has no in-app toggle.
 */
const wrap = (node: React.ReactElement, scheme: "light" | "dark" = "light") =>
  render(<ThemeProvider override={scheme}>{node}</ThemeProvider>);

/**
 * The badge is the one piece of UI that makes a claim about a person. It must say "Not Verified"
 * unless the database handed back an approved credential, and nothing a client does may change
 * that -- so this tests the only two states it has.
 */
describe("VerificationChip", () => {
  it("says Not Verified when there is no badge at all", async () => {
    const view = await wrap(<VerificationChip badge={null} />);
    expect(view.getByText("Not Verified")).toBeTruthy();
  });

  it("says Not Verified when the badge came back with no credentials", async () => {
    const view = await wrap(<VerificationChip badge={{ credentials: [] }} />);
    expect(view.getByText("Not Verified")).toBeTruthy();
  });

  it("says Verified only when a credential is present", async () => {
    const view = await wrap(
      <VerificationChip
        badge={{
          credentials: [
            {
              claim_type: "CURRENT_STUDENT",
              institution_name: "Université de Montréal",
              institution_name_en: "University of Montreal",
              institution_name_fr: "Université de Montréal",
              program_name: null,
              category: "nursing",
              category_label_en: "Nursing",
              category_label_fr: "Sciences infirmières",
              verification_method: "OFFICIAL_ATTESTATION_REVIEW",
              verified_at: "2026-09-01T00:00:00.000Z",
              expires_at: "2027-09-01T00:00:00.000Z",
            },
          ],
        }}
      />,
    );
    expect(view.getByText("Verified")).toBeTruthy();
    expect(view.queryByText("Not Verified")).toBeNull();
  });
});

/**
 * CLAUDE.md requires these statements to stay true and visible. If someone deletes a line to
 * tidy a screen, this fails.
 */
describe("SafetyNotice", () => {
  it("still says member posts are not verified medical advice", async () => {
    const view = await wrap(<SafetyNotice />);
    expect(view.getByText(/not verified medical advice/i)).toBeTruthy();
  });

  it("still says identities are not verified and posts are not auto-moderated", async () => {
    const view = await wrap(<SafetyNotice />);
    expect(view.getByText(/identities are not verified/i)).toBeTruthy();
    expect(view.getByText(/not automatically moderated/i)).toBeTruthy();
  });

  it("still warns against identifiable patient information", async () => {
    const view = await wrap(<SafetyNotice />);
    expect(view.getByText(/identifiable patient information/i)).toBeTruthy();
  });
});

describe("Button", () => {
  it("is reachable by its label and reports itself as a button", async () => {
    const view = await wrap(<Button label="Save changes" onPress={() => {}} />);
    const button = view.getByRole("button", { name: "Save changes" });
    expect(button).toBeTruthy();
  });

  it("reports itself as disabled while busy, so it is not tapped twice", async () => {
    const view = await wrap(<Button label="Save changes" busy onPress={() => {}} />);
    expect(view.getByRole("button", { name: "Save changes" }).props.accessibilityState).toMatchObject(
      { disabled: true, busy: true },
    );
  });
});

describe("TextField", () => {
  it("labels the input, so VoiceOver announces what it is for", async () => {
    const view = await wrap(<TextField label="Headline" value="" onChangeText={() => {}} />);
    expect(view.getByLabelText("Headline")).toBeTruthy();
  });

  it("shows an error where a screen reader will reach it", async () => {
    const view = await wrap(
      <TextField label="Headline" value="" onChangeText={() => {}} error="Use at least 3 characters." />,
    );
    expect(view.getByText("Use at least 3 characters.")).toBeTruthy();
  });

  it("shows the counter when one is given", async () => {
    const view = await wrap(
      <TextField
        label="About you"
        value="hello"
        onChangeText={() => {}}
        counter={{ value: 5, max: 1000 }}
      />,
    );
    expect(view.getByText(/5\s*\/\s*1000/)).toBeTruthy();
  });
});

describe("Chip", () => {
  it("renders its label in both appearances", async () => {
    for (const scheme of ["light", "dark"] as const) {
      const view = await wrap(<Chip label="Nursing" />, scheme);
      expect(view.getByText("Nursing")).toBeTruthy();
      await view.unmount();
    }
  });
});
