import { describe, expect, it } from "vitest";
import { written } from "../shared/writing.fixture";
import { GRAPH_H, drawGraph } from "./drawing";
import { emission, frequencyOf, photocurrent } from "./photons";

const look = { screen: true, values: true, extend: false, gradient: false, question: false };

/** The current–intensity graph: its line and dot in µA, and what is written. */
function graph(intensity: number, battery: number, wavelength: number, workFunction: number) {
  const s = { frequency: frequencyOf(wavelength), workFunction, intensity, battery, metalName: "Metal", compare: null };
  let path: number[][] = [];
  let curve: number[][] = [];
  let dot: number[] = [];
  const spy = (ctx: CanvasRenderingContext2D) =>
    new Proxy(ctx, {
      get: (c, key) => {
        if (key === "beginPath") return () => (path = []);
        if (key === "moveTo" || key === "lineTo") return (x: number, y: number) => path.push([x, y]);
        if (key === "stroke") return () => void (Number(Reflect.get(c, "lineWidth")) === 3 && (curve = path));
        if (key === "arc") return (x: number, y: number) => (dot = [x, y]);
        return Reflect.get(c, key);
      },
      set: (c, key, v) => Reflect.set(c, key, v),
    });
  const words = written((ctx) => drawGraph(spy(ctx), "i-i", s, "eV", look)).map((l) => l.words).join("|");
  // The scale runs from 0 at the bottom (GRAPH_H − 70) to 10 µA at the top (60).
  const uA = (y: number) => (10 * (GRAPH_H - 70 - y)) / (GRAPH_H - 130);
  return { from: uA(curve[0][1]), to: uA(curve[curve.length - 1][1]), now: uA(dot[1]), words };
}

describe("current against intensity, with the battery", () => {
  // 500 nm on caesium: V_s = 0,375 V.
  it("is the ammeter's current: nothing once every electron is turned back", () => {
    for (const intensity of [0, 30, 100]) {
      const g = graph(intensity, -1, 500, 2.1);
      expect([g.from, g.to, g.now]).toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9), expect.closeTo(0, 9)]);
      expect(g.words).toContain("every electron is turned back: no current at any intensity");
      expect(g.words).toContain("10");
    }
  });
  it("is a straight line through the origin, less steep, when some are turned back", () => {
    const e = emission(frequencyOf(500), 2.1);
    for (const battery of [-0.2, -0.05, 0, 1.5])
      for (const intensity of [10, 60, 100]) {
        const g = graph(intensity, battery, 500, 2.1);
        expect(g.from).toBeCloseTo(0, 9);
        expect(g.to).toBeCloseTo(photocurrent(100, e, battery) * 1e6, 9);
        expect(g.now).toBeCloseTo(photocurrent(intensity, e, battery) * 1e6, 9);
        expect(g.words).toContain("more photons a second");
      }
    expect(graph(50, -0.2, 500, 2.1).to).toBeLessThan(9);
  });
});
