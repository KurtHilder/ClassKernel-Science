import { describe, expect, it } from "vitest";
import { cutOff, onEachOther, written } from "../shared/writing.fixture";
import { CollParams, EXAMPLES, plan, stateAt } from "./collisions";
import { SMALL_GRAPH_H, SMALL_GRAPH_W, SMALL_SKETCH_H, SMALL_SKETCH_W, drawGraphs, drawSketch } from "./drawing";

/** The examples, and trolleys whose masses are long to write, together at the picture's edge. */
const RUNS: Array<[string, CollParams]> = [
  ...EXAMPLES.map((e): [string, CollParams] => [e.id, e.params]),
  ["heavy, to the right", { kind: "stick", massA: 100000, massB: 80000, uA: 50, uB: 49, vAGiven: 0, contactTime: 0.1 }],
  ["heavy, to the left", { kind: "stick", massA: 100000, massB: 80000, uA: -49, uB: -50, vAGiven: 0, contactTime: 0.1 }],
];
const MOMENTS = [0, 0.1, 0.2, 0.3, 0.4, 0.42, 0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

describe("on a phone", () => {
  it.each(RUNS)("the sketch writes every label whole, and none on another: %s", (_, p) => {
    const pl = plan(p);
    for (const share of MOMENTS)
      for (const question of [false, true]) {
        const s = stateAt(pl, share * pl.tEnd);
        const labels = written((ctx) => drawSketch(ctx, p, pl, s, { screen: true, question, sign: 1, small: true }));
        expect({ share, cut: cutOff(labels, SMALL_SKETCH_W, SMALL_SKETCH_H), over: onEachOther(labels) }).toEqual({ share, cut: [], over: [] });
      }
  });

  it.each(RUNS)("so do the three graphs: %s", (_, p) => {
    const pl = plan(p);
    for (const held of [null, { dp: 3.6, dt: pl.dt / 2, label: "Δt = 0,05 s" }]) {
      const labels = written((ctx) => drawGraphs(ctx, p, pl, pl.tEnd, held, { screen: true, values: true, sign: 1, average: true, small: true }));
      expect({ cut: cutOff(labels, SMALL_GRAPH_W, SMALL_GRAPH_H), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
    }
  });
});
