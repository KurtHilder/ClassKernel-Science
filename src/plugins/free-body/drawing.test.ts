import { describe, expect, it } from "vitest";
import { dotRadius, sideOffset } from "./drawing";

describe("the free-body dot", () => {
  it("is the usual size with one force each way", () => {
    expect(dotRadius(1)).toBe(6);
  });

  it("grows so that forces drawn side by side all leave it, clear of its edge", () => {
    for (const n of [2, 3, 4]) {
      const r = dotRadius(n);
      expect(r).toBeGreaterThan(6);
      for (let k = 0; k < n; k++) expect(Math.abs(sideOffset(k, n))).toBeLessThanOrEqual(r - 3);
    }
    // Two forces the same way (tension and friction on one block): a dot a little bigger, not a blob.
    expect(dotRadius(2)).toBeLessThan(12);
  });
});
