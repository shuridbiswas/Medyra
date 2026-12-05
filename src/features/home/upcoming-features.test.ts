// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FUTURE_MODULES, UPCOMING_FEATURES } from "@/features/home/content";

/**
 * Pins the "Coming to Medyra" rail against the routes that actually exist, so the list cannot go
 * stale again when the next module ships. The test reads `src/app/` rather than a hand-written
 * list of built modules: a duplicated list would need updating by the same person who forgot to
 * update the rail, which is how this drifted in the first place.
 *
 * A module is treated as **not built** when its top-level route renders `ModulePage`, the shared
 * placeholder. Anything else that renders is a real feature.
 */
const APP = path.join(process.cwd(), "src", "app");
const pageOf = (route: string) => path.join(APP, route, "page.tsx");
const listed = UPCOMING_FEATURES.map((f) => f.module as string);

/** Top-level routes whose page is not the shared placeholder. */
function builtRoutes(): string[] {
  return readdirSync(APP, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => existsSync(pageOf(name)))
    .filter((name) => !readFileSync(pageOf(name), "utf8").includes("ModulePage"));
}

describe("the right rail promises only what is not built", () => {
  it("pairs every listed module with its placeholder copy, and leaves no orphan copy behind", () => {
    expect(listed.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual(Object.keys(FUTURE_MODULES).sort());
  });

  it("names no module whose route is really built", () => {
    const built = builtRoutes();
    expect(built).toContain("communities"); // guards the detector itself
    expect(built).toContain("mentorship");

    for (const route of built) {
      expect(
        listed,
        `src/app/${route}/page.tsx is a real feature, so it must not be described as planned.`,
      ).not.toContain(route);
      expect(
        Object.keys(FUTURE_MODULES),
        `FUTURE_MODULES still holds placeholder copy for the shipped module "${route}". Delete it.`,
      ).not.toContain(route);
    }
  });

  it("keeps the honesty note on the card", () => {
    const rail = readFileSync(
      path.join(process.cwd(), "src", "features", "home", "components", "right-sidebar.tsx"),
      "utf8",
    );
    expect(rail).toContain("Planned. Not available yet.");
  });
});
