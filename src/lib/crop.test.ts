// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MAX_ZOOM, centred, cropRect, moveCrop } from "@/lib/crop";

const wide = { width: 1000, height: 500 };

describe("picture cropping", () => {
  it("starts with the largest centred area of the frame's shape", () => {
    expect(cropRect(wide, 1, centred(wide))).toEqual({ x: 250, y: 0, width: 500, height: 500 });
    const tall = { width: 600, height: 900 };
    expect(cropRect(tall, 3, centred(tall))).toEqual({ x: 0, y: 350, width: 600, height: 200 });
  });

  it("resizes around the same centre", () => {
    expect(cropRect(wide, 1, { ...centred(wide), zoom: 2 })).toEqual({ x: 375, y: 125, width: 250, height: 250 });
  });

  it("never leaves the picture, however far it is dragged or resized", () => {
    const left = moveCrop(wide, 1, centred(wide), -9999, -9999);
    expect(cropRect(wide, 1, left)).toEqual({ x: 0, y: 0, width: 500, height: 500 });
    // Dragging back responds at once instead of first undoing the overshoot.
    expect(cropRect(wide, 1, moveCrop(wide, 1, left, 10, 0)).x).toBe(10);
    expect(cropRect(wide, 1, { zoom: 99, x: 5000, y: 5000 }).width).toBe(500 / MAX_ZOOM);
    expect(cropRect(wide, 1, { zoom: 0.1, x: 500, y: 250 }).width).toBe(500);
  });
});
