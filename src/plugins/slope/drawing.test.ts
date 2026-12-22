import { describe, expect, it } from "vitest";
import { drawSketch, layoutFor } from "./drawing";
import { BLOCK_LENGTH, DEFAULT_PARAMS, SlopeParams, forces, startMotion } from "./slope";

/** How the sketch writes the block's mass: turned how far, how wide, and how long the block is drawn. */
function massWritten(patch: Partial<SlopeParams>) {
  const p: SlopeParams = { ...DEFAULT_PARAMS, mass: 5, length: 4, start: 2, ...patch };
  const m = startMotion(p);
  const L = layoutFor(p);
  const found: Array<{ turned: number; width: number }> = [];
  const turns = [0];
  const canvas: Record<string | symbol, unknown> = {
    font: "",
    save: () => turns.push(turns[turns.length - 1]),
    restore: () => turns.pop(),
    rotate: (by: number) => (turns[turns.length - 1] += by),
    // Bold Arial's letters are a little over half as wide as they are high.
    measureText: (s: string) => ({ width: 0.55 * s.length * Number(/(\d+(\.\d+)?)px/.exec(String(canvas.font))?.[1]) }),
    fillText: (s: string) => {
      if (/^[\d,]+ kg$/.test(s)) found.push({ turned: Math.round((turns[turns.length - 1] * 180) / Math.PI), width: (canvas.measureText as (s: string) => { width: number })(s).width });
    },
  };
  const ctx = new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : () => undefined), set: (c, key, v) => ((c[key] = v), true) }) as unknown as CanvasRenderingContext2D;
  drawSketch(ctx, p, m, forces(p, m), L, { screen: true, angleValue: true, forces: false, velocity: false, labels: "symbols", question: false });
  expect(found).toHaveLength(1);
  return { ...found[0], block: BLOCK_LENGTH * L.scale };
}

describe("the block's mass in the sketch", () => {
  it.each([0, 30, 60])("is level on a slope of %i°", (angle) => {
    expect(massWritten({ angle }).turned).toBe(0);
  });

  it.each([5, 12.5, 100])("at 90° is written along the block, which is too narrow for it: %d kg", (mass) => {
    const { turned, width, block } = massWritten({ angle: 90, mass });
    expect(turned).toBe(-90);
    expect(width).toBeLessThan(block);
  });

  it("stays level at 90° where the block is drawn big enough, on a short slope", () => {
    expect(massWritten({ angle: 90, length: 1, start: 0.5 }).turned).toBe(0);
  });
});
