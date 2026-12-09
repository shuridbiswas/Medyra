// @vitest-environment node
import { describe, expect, it } from "vitest";
import { emailHost, normalizeHostname } from "@/features/registry/hostname";
import {
  LOOK_ALIKES,
  LOOK_ALIKE_ADDRESSES,
  REGISTERED_HOST,
  SAME_HOST,
  SAME_HOST_ADDRESSES,
} from "@/features/registry/spoof-cases";

describe("normalizeHostname", () => {
  it("returns one lower-case spelling for every casing of the same host", () => {
    for (const host of SAME_HOST) expect(normalizeHostname(host)).toBe(REGISTERED_HOST);
  });

  it.each(LOOK_ALIKES.map((c) => [c.why, c.input] as const))("never produces the registered host from: %s", (_why, input) => {
    expect(normalizeHostname(input)).not.toBe(REGISTERED_HOST);
  });

  it("refuses what is not a plain host at all", () => {
    for (const input of ["keystone.example.", ".keystone.example", "*.keystone.example", "keystone.example:443", "192.0.2.1", "localhost", "", " keystone.example"]) {
      expect(normalizeHostname(input), JSON.stringify(input)).toBeNull();
    }
    for (const input of [null, undefined, 42, {}, ["keystone.example"]]) expect(normalizeHostname(input)).toBeNull();
  });

  it("checks for ASCII before lower-casing, so the Kelvin sign cannot pass as a k", () => {
    expect("Keystone.example".toLowerCase()).toBe("keystone.example"); // the trap
    expect(normalizeHostname("Keystone.example")).toBeNull();
  });

  it("accepts a well-formed international host only in punycode, and that is a different host", () => {
    expect(normalizeHostname("xn--bcher-kva.example")).toBe("xn--bcher-kva.example");
    expect(normalizeHostname("bücher.example")).toBeNull();
    expect(normalizeHostname("xn--bcher-kva.example")).not.toBe("bucher.example");
  });

  it("bounds the length of a host and of each label", () => {
    expect(normalizeHostname(`${"a".repeat(63)}.example`)).not.toBeNull();
    expect(normalizeHostname(`${"a".repeat(64)}.example`)).toBeNull();
    expect(normalizeHostname(`${"a.".repeat(130)}example`)).toBeNull();
  });
});

describe("emailHost", () => {
  it("reads the host of a plain address", () => {
    for (const address of SAME_HOST_ADDRESSES) expect(emailHost(address), address).toBe(REGISTERED_HOST);
  });

  it.each(LOOK_ALIKE_ADDRESSES.map((c) => [c.why, c.input] as const))("never produces the registered host from: %s", (_why, input) => {
    expect(emailHost(input)).not.toBe(REGISTERED_HOST);
  });

  it("returns null for anything that is not exactly one local part, one @ and one valid host", () => {
    for (const input of ["a@b@keystone.example", "@keystone.example", "student@", "student", "student@keystone.example.", "a b@keystone.example"]) {
      expect(emailHost(input), input).toBeNull();
    }
    expect(emailHost(undefined)).toBeNull();
  });
});
