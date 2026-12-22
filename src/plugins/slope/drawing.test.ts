import { describe, expect, it } from "vitest";
import { cutOff, onEachOther, written } from "../shared/writing.fixture";
import { FBD_PANEL_H, FBD_PANEL_W, SMALL_SKETCH_H, SMALL_SKETCH_W, drawFbds, drawOneFbd, drawSketch, fbdScene, layoutFor } from "./drawing";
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

/** Slopes from flat to upright, with and without the pulley, pushed and pulled from every side. */
function* slopes(): Generator<SlopeParams> {
  for (const setup of ["block", "pulley"] as const)
    for (let angle = 0; angle <= 90; angle += 5)
      for (const mass of [2, 12.5])
        for (const [force, forceAngle] of [[0, 0], [40, 0], [40, 30], [40, -20], [40, 85]])
          for (const forceDir of ["up", "down"] as const)
            yield { ...DEFAULT_PARAMS, setup, angle, mass, force, forceAngle, forceDir, length: 4, start: 2 };
}

const named = (p: SlopeParams) => `${p.setup}, ${p.angle}°, ${p.mass} kg, ${p.force} N ${p.forceDir} at ${p.forceAngle}°`;

describe("on a phone", () => {
  it("the sketch writes every label whole, and none on another", () => {
    const wrong: string[] = [];
    for (const p of slopes())
      for (const v of [0, 3.21]) {
        const m = { ...startMotion(p), v };
        const labels = written((ctx) => drawSketch(ctx, p, m, forces(p, m), layoutFor(p, true), { screen: true, angleValue: true, forces: false, velocity: true, labels: "symbols", question: false }));
        expect(labels.length).toBeGreaterThan(1);
        for (const l of cutOff(labels, SMALL_SKETCH_W, SMALL_SKETCH_H)) wrong.push(`${named(p)}: "${l}" is cut off`);
        for (const l of onEachOther(labels)) wrong.push(`${named(p)}: ${l}`);
      }
    expect(wrong).toEqual([]);
  });
});

describe("the labels of the force diagrams", () => {
  // Two forces can point the same way: on a flat surface, for one, F_g and F_g cos θ do.
  it.each(["symbols", "words"] as const)("lie clear of each other on the page and big in front of the class: %s", (style) => {
    const wrong: string[] = [];
    for (const p of slopes()) {
      const m = startMotion(p);
      const f = forces(p, m);
      const look = { screen: true, labels: style, sizes: true };
      const { w, h } = fbdScene(p, "column");
      const page = written((ctx) => drawFbds(ctx, p, f, m, look, "column"));
      for (const l of [...cutOff(page, w, h), ...onEachOther(page)]) wrong.push(`${named(p)}: ${l}`);
      for (const pick of ["block", "resolved", "hanging"] as const) {
        const big = written((ctx) => drawOneFbd(ctx, p, f, m, { ...look, big: true }, pick));
        for (const l of [...cutOff(big, FBD_PANEL_W, FBD_PANEL_H), ...onEachOther(big)]) wrong.push(`${named(p)}, ${pick} big: ${l}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
