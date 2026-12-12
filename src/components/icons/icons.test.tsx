import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeIcon, ICON_FILES, LikedIcon } from "@/components/icons";

const dir = path.join(process.cwd(), "public", "icons");

describe("the Medyra icon set", () => {
  // A mask whose file is missing paints nothing at all: no error, just a gap.
  it("has a file for every icon", () => {
    expect(ICON_FILES.filter((f) => !existsSync(path.join(dir, `${f}.png`)))).toEqual([]);
  });

  it("ships no file that no icon uses", () => {
    const unused = readdirSync(dir).filter((f) => !ICON_FILES.includes(f.replace(/\.png$/, "")));
    expect(unused).toEqual([]);
  });

  it("is a decorative svg that takes its colour and size from the page", () => {
    const { container } = render(<HomeIcon className="size-5 text-maroon-700" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("fill", "currentColor");
    expect(svg).toHaveClass("icon-mask", "size-5", "text-maroon-700");
    expect(svg.style.getPropertyValue("--icon")).toBe('url("/icons/home.png")');
  });

  it("keeps on and off states apart", () => {
    const { container } = render(<LikedIcon />);
    expect(container.querySelector("svg")).toHaveAttribute("data-icon", "liked");
  });
});
