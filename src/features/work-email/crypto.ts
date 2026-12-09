import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { WORK_CODE_LENGTH } from "@/features/work-email/length";

/**
 * Keyed digests for the work-email step. The database stores only these: never an address or a code.
 * Uses VERIFICATION_SECRET when set, otherwise TWO_FACTOR_SECRET (the same choice as the school-email step);
 * with neither, the step stays off. Each digest carries its own purpose label, so a digest made for one
 * purpose can never stand in for another.
 */
const secret = () => process.env.VERIFICATION_SECRET || process.env.TWO_FACTOR_SECRET || null;
export const isWorkEmailHashConfigured = () => Boolean(secret());

function mac(purpose: string, ...parts: string[]): string {
  const key = secret();
  if (!key) throw new Error("verification_secret_missing");
  return createHmac("sha256", key).update([`work-email:${purpose}`, ...parts].join("\u0000")).digest("hex");
}

/** One digest per address, whatever organization it is used for, so one address confirms one account. */
export const workAddressHash = (address: string) => mac("address", address.trim().toLowerCase());
/** Tied to the member and the organization, so a code copied to another account does not match. */
export const workCodeHash = (userId: string, organizationId: string, code: string) => mac("code", userId, organizationId, code);

export const generateWorkCode = () => String(randomInt(0, 10 ** WORK_CODE_LENGTH)).padStart(WORK_CODE_LENGTH, "0");
