import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  NOTICE_LABEL,
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  REPORT_TARGETS,
  reportReasonLabel,
} from "./options";

const migration = (name: string) =>
  readFileSync(join(__dirname, "..", "..", "..", "..", "supabase", "migrations", name), "utf8");

/**
 * Reporting has to line up with the database in two places -- the reason values and the target
 * types -- because a value this app invents is refused at insert time, and a refused report at
 * the moment somebody is being harassed is the worst possible failure.
 */
describe("report reasons", () => {
  it("matches the web's list exactly", () => {
    const web = readFileSync(
      join(__dirname, "..", "..", "..", "..", "src", "features", "safety", "options.ts"),
      "utf8",
    );
    for (const reason of REPORT_REASONS) {
      expect(web).toContain(`value: "${reason.value}"`);
      expect(web).toContain(reason.label);
    }
  });

  it("matches the reports_reason_valid constraint", () => {
    const sql = migration("20261102000001_safety_and_moderation.sql");
    const start = sql.indexOf("reports_reason_valid");
    expect(start).toBeGreaterThan(-1);
    const window = sql.slice(start, start + 600);
    for (const reason of REPORT_REASONS) {
      expect(window).toContain(`'${reason.value}'`);
    }
  });

  it("includes the ones this product specifically needs", () => {
    const values = REPORT_REASONS.map((r) => r.value);
    // Patient privacy and someone at risk are the two that matter most in a healthcare network
    // and are easy to leave out of a generic list.
    expect(values).toContain("patient_privacy");
    expect(values).toContain("safety_concern");
    expect(values).toContain("medical_misinformation");
    expect(values).toContain("impersonation");
  });

  it("labels an unknown reason as itself rather than throwing", () => {
    expect(reportReasonLabel("harassment")).toBe("Harassment or bullying");
    expect(reportReasonLabel("something_new")).toBe("something_new");
  });

  it("keeps the details limit the database enforces", () => {
    expect(REPORT_DETAILS_MAX).toBe(1000);
  });
});

describe("report targets", () => {
  it("offers only types submit_report handles", () => {
    const sql = migration("20261104000001_messaging_and_mentorship.sql");
    for (const target of Object.keys(REPORT_TARGETS)) {
      expect(sql).toContain(`p_target_type = '${target}'`);
    }
  });

  it("offers only what the app can actually show", () => {
    // The function also accepts question, answer, reply, community, message and mentor. Those
    // have no screen here, so offering them would send a report about something the member was
    // never looking at.
    expect(Object.keys(REPORT_TARGETS).sort()).toEqual(["comment", "post", "profile"]);
  });
});

describe("member notices", () => {
  it("names every kind the database can send", () => {
    const sql = migration("20261102000001_safety_and_moderation.sql");
    const start = sql.indexOf("member_notices_kind_valid");
    const window = sql.slice(start, start + 300);
    for (const kind of Object.keys(NOTICE_LABEL)) {
      expect(window).toContain(`'${kind}'`);
    }
  });
});
