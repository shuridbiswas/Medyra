import { describe, expect, it } from "vitest";
import { fromAddress, isTransientError, replyToAddress, respectsPreference } from "@/lib/email/config";

const env = {
  EMAIL_FROM: "Medyra <no-reply@medyra.ca>",
  EMAIL_FROM_NOTIFICATIONS: "Medyra Notifications <notifications@medyra.ca>",
  EMAIL_REPLY_TO: "support@medyra.ca",
};

describe("email sender configuration", () => {
  it("sends account and security mail from the account sender", () => {
    expect(fromAddress("security", env)).toBe(env.EMAIL_FROM);
    expect(fromAddress("transactional", env)).toBe(env.EMAIL_FROM);
  });

  it("sends verification and activity mail from the notifications sender", () => {
    expect(fromAddress("verification", env)).toBe(env.EMAIL_FROM_NOTIFICATIONS);
    expect(fromAddress("activity", env)).toBe(env.EMAIL_FROM_NOTIFICATIONS);
  });

  it("falls back to the account sender, and to nothing when email is not configured", () => {
    expect(fromAddress("activity", { EMAIL_FROM: env.EMAIL_FROM })).toBe(env.EMAIL_FROM);
    expect(fromAddress("security", {})).toBeUndefined();
    expect(fromAddress("security", { EMAIL_FROM: "  " })).toBeUndefined();
  });

  it("accepts only a valid reply-to address", () => {
    expect(replyToAddress(env)).toBe("support@medyra.ca");
    expect(replyToAddress({ EMAIL_REPLY_TO: "nope" })).toBeUndefined();
    expect(replyToAddress({})).toBeUndefined();
  });

  it("lets members turn off only optional activity email", () => {
    expect(respectsPreference("activity")).toBe(true);
    for (const c of ["security", "transactional", "verification"] as const) expect(respectsPreference(c)).toBe(false);
  });

  it("treats only busy-service errors as worth retrying", () => {
    for (const n of ["rate_limit_exceeded", "application_error", "service_unavailable", "dns_lookup_failed"])
      expect(isTransientError(n)).toBe(true);
    for (const n of ["validation_error", "daily_quota_exceeded", "missing_api_key", undefined])
      expect(isTransientError(n)).toBe(false);
  });
});
