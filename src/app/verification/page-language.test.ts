import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Audit F-10: the verification pages offer French (`?lang=fr`), but <html lang="en"> is fixed in the
// root layout, so a screen reader read the French text with English pronunciation (WCAG 3.1.2).
// Every page here that chooses a language must declare it on its <main>.
function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pages(full);
    return name === "page.tsx" ? [full] : [];
  });
}

describe("verification pages declare the language they render in", () => {
  const withLanguage = pages(import.meta.dirname).filter((file) => /parseLang\(/.test(readFileSync(file, "utf8")));

  it("finds the bilingual pages", () => {
    expect(withLanguage.length).toBeGreaterThanOrEqual(5);
  });

  it.each(withLanguage.map((file) => [path.relative(import.meta.dirname, file), file]))("%s", (_name, file) => {
    expect(readFileSync(file, "utf8")).toMatch(/<main id="main" lang=\{lang\}/);
  });
});
