import { describe, expect, it } from "vitest";
import { Box, count, createBox, liquidTop, neighbours, reconcile, stepBox, wanted } from "./particles";
import { STATE_BOX, States, createStates, setSquash, stepStates } from "./states";

/** Run a box (or the three) for a while, a frame at a time, as the screen does. */
function run(box: Box, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) stepBox(box, 1 / 60);
}
function runStates(st: States, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) stepStates(st, 1 / 60);
}

const shape = { w: 240, h: 320, r: 10, cols: 7, rows: 7 };

describe("the particles follow the model", () => {
  it("counts each state from the fractions melted and boiled", () => {
    expect(wanted(49, 0, 0)).toEqual({ solid: 49, liquid: 0, gas: 0 });
    expect(wanted(49, 0.5, 0)).toEqual({ solid: 24, liquid: 25, gas: 0 });
    expect(wanted(49, 1, 0.5)).toEqual({ solid: 0, liquid: 24, gas: 25 });
    expect(wanted(49, 1, 1)).toEqual({ solid: 0, liquid: 0, gas: 49 });
  });

  it("melts from the edges of the solid, boils from the top of the liquid, and back again", () => {
    const box = createBox(shape, "solid", 260, 1);
    reconcile(box, wanted(49, 0.3, 0));
    expect(count(box, "liquid")).toBe(15);
    // The middle of the block is still solid.
    const middle = 3 + 3 * 7;
    expect(box.dots.some((d) => d.role === "solid" && d.site === middle)).toBe(true);
    reconcile(box, wanted(49, 1, 0));
    run(box, 2);
    expect(count(box, "liquid")).toBe(49);
    const top = liquidTop(box);
    reconcile(box, wanted(49, 1, 0.2));
    expect(count(box, "gas")).toBe(10);
    // The particles that boiled came from the top of the liquid.
    expect(box.dots.filter((d) => d.role === "gas").every((d) => d.y < top + 4 * box.r)).toBe(true);
    reconcile(box, wanted(49, 0.5, 0));
    expect(count(box, "gas")).toBe(0);
    expect(count(box, "solid")).toBe(24);
  });

  it("keeps every particle inside the box, and a liquid pooled at the bottom", () => {
    const box = createBox(shape, "liquid", 298, 2);
    run(box, 3);
    for (const d of box.dots) {
      expect(d.x).toBeGreaterThanOrEqual(box.r - 1e-6);
      expect(d.x).toBeLessThanOrEqual(box.w - box.r + 1e-6);
      expect(d.y).toBeLessThanOrEqual(box.h - box.r + 1e-6);
    }
    expect(liquidTop(box)).toBeGreaterThan(box.h * 0.5);
  });
});

describe("the three states", () => {
  it("has neighbours pulling on each other in a solid and a liquid, none in a gas", () => {
    const st = createStates(3);
    runStates(st, 1);
    // In the solid, each particle's neighbours in the pattern: 7 × 6 across and 8 × 5 down.
    expect(neighbours(st.boxes.solid)).toHaveLength(82);
    expect(neighbours(st.boxes.liquid).length).toBeGreaterThan(20);
    expect(neighbours(st.boxes.gas)).toHaveLength(0);
  });

  it("squashes the gas to half its height; the solid and liquid can't be squashed", () => {
    const st = createStates(4);
    setSquash(st, true);
    runStates(st, 4);
    expect(st.boxes.gas.lid).toBeCloseTo(STATE_BOX.h / 2, 0);
    // The lid comes down onto the solid and the liquid, and stops there.
    for (const name of ["solid", "liquid"] as const) {
      const box = st.boxes[name];
      const top = Math.min(...box.dots.map((d) => d.y - box.r));
      expect(box.lid).toBeLessThanOrEqual(top + 1);
      expect(box.lid).toBeGreaterThan(top - 6);
    }
    setSquash(st, false);
    runStates(st, 4);
    expect(st.boxes.gas.lid).toBeCloseTo(0, 0);
  });
});
