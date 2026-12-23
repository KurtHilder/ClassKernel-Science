import { describe, expect, it } from "vitest";
import { cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { APP_H, APP_W, Across, END_VIEW, SMALL_APP_H, SMALL_APP_W, SMALL_END_VIEW, SMALL_GRAPH_H, SMALL_GRAPH_W, drawApparatus, drawGraphs, takesSmallScene } from "./drawing";
import { DEFAULT_PARAMS, GenParams, driveOmega, outputEmf, peakEmf, sample, startAngle } from "./generator";

const KINDS = ["ac", "dc"] as const;

/** A sweep of `seconds` at 60 samples a second. */
function sweep(p: GenParams, seconds: number) {
  const omega = driveOmega(p);
  return Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => sample(p, i / 60, startAngle(p) + (omega * i) / 60, omega));
}

describe("on a phone", () => {
  it.each(KINDS)("the generator and the view along its axis write every label whole, and none on another: %s", (kind) => {
    for (const clockwise of [true, false])
      for (let turned = 0; turned < 360; turned += 7.5) {
        const p = { ...DEFAULT_PARAMS, kind, clockwise };
        const theta = (turned * Math.PI) / 180;
        const omega = driveOmega(p);
        const labels = written((ctx) => drawApparatus(ctx, p, theta, omega, outputEmf(p, theta, omega), peakEmf(p), { screen: true, current: true, normal: true, small: true }));
        expect({ turned, cut: cutOff(labels, SMALL_APP_W, SMALL_APP_H), over: onEachOther(labels) }).toEqual({ turned, cut: [], over: [] });
      }
  });

  it("no line runs through the angle's label: its arc, the normal, the coil or the crank", () => {
    const p = DEFAULT_PARAMS;
    const omega = driveOmega(p);
    const { cx, cy } = SMALL_END_VIEW;
    for (let turned = 0; turned < 360; turned += 7.5) {
      const theta = (turned * Math.PI) / 180;
      const labels = written((ctx) => drawApparatus(ctx, p, theta, omega, outputEmf(p, theta, omega), peakEmf(p), { screen: true, current: true, normal: true, small: true }));
      const corners = labels.find((l) => l.words.startsWith("θ = "))!.corners.map(([x, y]) => [x - cx, y - cy]);
      // All of it is on one side of the normal and the crank, and on one side of the coil.
      const clear = (angle: number) => {
        const beside = corners.map(([x, y]) => x * Math.sin(angle) + y * Math.cos(angle));
        return Math.max(Math.min(...beside), -Math.max(...beside));
      };
      expect({ turned, line: clear(theta) > 3, coil: clear(theta + Math.PI / 2) > 3 }).toEqual({ turned, line: true, coil: true });
      // And it is outside the arc, whose radius is 39 units in the small scene.
      const nearest = [0, 1].map((i) => Math.max(0, Math.min(...corners.map((c) => c[i])), -Math.max(...corners.map((c) => c[i]))));
      expect(Math.hypot(nearest[0], nearest[1]), `at ${turned}°`).toBeGreaterThan(41);
    }
  });

  it.each([
    ["a second", { kind: "time", window: 1 }, 1, {}],
    ["8 seconds, with more marks than there is room for", { kind: "time", window: 8 }, 8, { speed: 5 }],
    ["two turns", { kind: "angle", span: 720, clockwise: true, heldClockwise: true }, 2, {}],
    ["a field too weak to see", { kind: "time", window: 2 }, 2, { field: 0.0001, area: 0.01 }],
    ["a strong one", { kind: "time", window: 2 }, 2, { field: 5, area: 1, turns: 5000 }],
  ] as Array<[string, Across, number, Partial<GenParams>]>)("so do the three graphs: %s", (_, across, seconds, patch) => {
    const p = { ...DEFAULT_PARAMS, ...patch };
    const w = Math.abs(driveOmega(p));
    const peaks = { flux: p.field * p.area, rate: p.field * p.area * w, emf: peakEmf(p) };
    const labels = written((ctx) => drawGraphs(ctx, across, 0, sweep(p, seconds), null, peaks, { screen: true, values: true, markers: true, small: true }, SMALL_GRAPH_H, SMALL_GRAPH_W));
    expect(labels.length).toBeGreaterThan(20);
    expect({ cut: cutOff(labels, SMALL_GRAPH_W, SMALL_GRAPH_H), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
  });
});

describe("which scene is drawn", () => {
  const box = (clientWidth: number, clientHeight: number) => ({ clientWidth, clientHeight });

  it("on the page: the small one on a phone only, however narrow the box", () => {
    expect(takesSmallScene(true, false, box(336, 600))).toBe(true);
    expect(takesSmallScene(false, false, box(336, 600))).toBe(false);
    expect(takesSmallScene(false, false, box(900, 420))).toBe(false);
  });

  it("in teacher mode: also in a narrow box that is taller than it is wide", () => {
    expect(takesSmallScene(true, true, box(370, 664))).toBe(true);
    // Windows of 1 366 × 768, 911 × 512, 900 × 700 and 1 440 × 900.
    expect([box(559, 684), box(310, 378), box(508, 249), box(593, 816)].map((b) => takesSmallScene(false, true, b))).toEqual([true, true, false, false]);
    expect(takesSmallScene(false, true, null)).toBe(false);
  });
});

describe("on a laptop, in teacher mode and in the saved figure", () => {
  it.each([
    ["on the page", { screen: true }],
    ["in teacher mode", { screen: true, big: true }],
    ["saved", { screen: false }],
  ])("no line or letter is under the angle's label, at any angle: %s", (_, look) => {
    const p = DEFAULT_PARAMS;
    const { cx, cy } = END_VIEW;
    for (let turned = 0; turned < 360; turned += 2.5) {
      const theta = (turned * Math.PI) / 180;
      const labels = written((ctx) => drawApparatus(ctx, p, theta, driveOmega(p), 1, peakEmf(p), { ...look, current: true, normal: true }));
      const label = labels.find((l) => l.words.startsWith("θ = "))!;
      const corners = label.corners.map(([x, y]) => [x - cx, y - cy]);
      // All of it is on one side of the normal and the crank, on one side of the coil, and outside the arc.
      const clear = (angle: number) => {
        const beside = corners.map(([x, y]) => x * Math.sin(angle) + y * Math.cos(angle));
        return Math.max(Math.min(...beside), -Math.max(...beside));
      };
      const nearest = [0, 1].map((i) => Math.max(0, Math.min(...corners.map((c) => c[i])), -Math.max(...corners.map((c) => c[i]))));
      expect({ turned, line: clear(theta) > 3, coil: clear(theta + Math.PI / 2) > 3, arc: Math.hypot(nearest[0], nearest[1]) > 32 }).toEqual({ turned, line: true, coil: true, arc: true });
      expect({ turned, over: onEachOther(labels).filter((pair) => pair.includes("θ")) }).toEqual({ turned, over: [] });
      expect(cutOff([label], APP_W, APP_H)).toEqual([]);
    }
  });
});

describe.each([["laptop", false], ["phone", true]] as const)("the letters on a %s", (_, small) => {
  it.each(KINDS)("P, Q, the poles' names and the field's name lie apart, and the coil never crosses S: %s", (kind) => {
    const p = { ...DEFAULT_PARAMS, kind };
    for (let turned = 0; turned < 360; turned += 5) {
      const theta = (turned * Math.PI) / 180;
      const { labels, lines } = drawn((ctx) => drawApparatus(ctx, p, theta, driveOmega(p), 1, peakEmf(p), { screen: true, current: true, normal: true, small }));
      expect({ turned, over: onEachOther(labels) }).toEqual({ turned, over: [] });
      // On a phone the generator is the same drawing, moved: this only knows where its lines are before the move.
      if (!small) expect({ turned, crossed: struck(labels.filter((l) => l.words === "S" && l.size === 30), lines, 0) }).toEqual({ turned, crossed: [] });
    }
  });
});
