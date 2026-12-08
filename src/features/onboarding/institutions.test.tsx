import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { InstitutionField } from "@/components/forms/institution-field";
import {
  COLLEGES,
  MONTREAL_HOSPITALS,
  UNIVERSITIES,
  institutionChoices,
} from "@/features/onboarding/institutions";

const options = (memberType: string) =>
  institutionChoices(memberType).groups.flatMap((g) => g.options);

describe("institution choices", () => {
  it("matches the school registry in the database", () => {
    const sql = readFileSync("supabase/migrations/20261105000001_student_verification.sql", "utf8");
    const rows = [...sql.matchAll(/^\s*\('[a-z0-9-]+', '((?:[^']|'')+)', .*'(university|cegep)', '/gm)];
    const names = (kind: string) =>
      rows.filter((r) => r[2] === kind).map((r) => r[1].replaceAll("''", "'"));
    expect(UNIVERSITIES).toEqual(names("university"));
    expect(COLLEGES).toEqual(names("cegep"));
  });

  it("offers schools to students, hospitals to workers and both to others", () => {
    expect(options("undergraduate_student")).toContain("Université de Montréal");
    expect(options("undergraduate_student")).not.toContain("Hôpital Jean-Talon");
    expect(options("healthcare_professional")).toContain("Hôpital Jean-Talon");
    expect(options("healthcare_professional")).not.toContain("McGill University");
    expect(options("researcher")).toEqual(
      expect.arrayContaining(["McGill University", "Hôpital Jean-Talon"]),
    );
  });

  it("has no duplicate or over-long hospital names", () => {
    expect(new Set(MONTREAL_HOSPITALS).size).toBe(MONTREAL_HOSPITALS.length);
    expect(MONTREAL_HOSPITALS.every((h) => h.length <= 120)).toBe(true);
  });
});

function Harness({ memberType, initial = "" }: { memberType: string; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <form aria-label="test">
      <InstitutionField name="institution" memberType={memberType} value={value} onChange={setValue} />
    </form>
  );
}
const submitted = () =>
  new FormData(screen.getByRole("form") as HTMLFormElement).get("institution");

describe("InstitutionField", () => {
  it("submits the hospital picked from the list", async () => {
    render(<Harness memberType="healthcare_professional" />);
    await userEvent.selectOptions(screen.getByLabelText("Hospital or organization"), "Hôpital Fleury");
    expect(submitted()).toBe("Hôpital Fleury");
  });

  it("lets a member type a place that is not listed", async () => {
    render(<Harness memberType="healthcare_professional" />);
    await userEvent.selectOptions(screen.getByLabelText("Hospital or organization"), "Not listed: type it");
    await userEvent.type(screen.getByLabelText("Name of your school or organization"), "CLSC Test");
    expect(submitted()).toBe("CLSC Test");
  });

  it("keeps an earlier free-text answer visible and editable", () => {
    render(<Harness memberType="graduate_student" initial="University of Somewhere" />);
    expect(screen.getByLabelText("Name of your school or organization")).toHaveValue("University of Somewhere");
  });
});
