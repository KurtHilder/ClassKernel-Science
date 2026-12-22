import { describe, expect, it } from "vitest";
import { cutOff, onEachOther, written } from "../shared/writing.fixture";
import { Held, SMALL_GRAPHS_H, SMALL_GRAPHS_W, SMALL_SCENE_H, SMALL_SCENE_W, drawGraphs, drawScene } from "./drawing";
import { DEFAULT_PARAMS, RateParams, SOLIDS, Sim, Solid, createSim, stepSim } from "./rates";

const CASES: Array<[string, Partial<RateParams>]> = [
  ["a metal in acid", {}],
  ["powder in hot, concentrated acid, with a catalyst", { surface: "powder", temperature: 100, concentration: 2, catalyst: true }],
  ...(Object.keys(SOLIDS) as Solid[]).map((solid): [string, Partial<RateParams>] => [`hydrogen peroxide: ${solid}`, { reaction: "peroxide", solid }]),
];

/** The same reaction after `seconds`. */
function after(patch: Partial<RateParams>, seconds: number): Sim {
  const sim = createSim({ ...DEFAULT_PARAMS, ...patch }, 4);
  for (let i = 0; i < seconds * 60; i++) stepSim(sim, 1 / 60);
  return sim;
}

const kept = (sim: Sim): Held => ({ label: "a kept run", gas: sim.gas, particles: sim.startAcid, ...sim.params });

describe("on a phone", () => {
  it.each(CASES)("the beaker and its key write every label whole, and none on another: %s", (_, patch) => {
    for (const seconds of [0, 12]) {
      const labels = written((ctx) => drawScene(ctx, after(patch, seconds), { screen: true, small: true }));
      expect(labels.map((l) => l.words)).toContain("Key");
      expect({ seconds, cut: cutOff(labels, SMALL_SCENE_W, SMALL_SCENE_H), over: onEachOther(labels) }).toEqual({ seconds, cut: [], over: [] });
    }
  });

  it.each(CASES)("so do its two graphs: %s", (_, patch) => {
    for (const seconds of [0, 12, 45])
      for (const question of [false, true]) {
        const sim = after(patch, seconds);
        const labels = written((ctx) => drawGraphs(ctx, sim, seconds ? kept(sim) : null, { screen: true, values: true, histogram: true, question, small: true }));
        expect(labels.map((l) => l.words)).toContain("Gas formed against time");
        expect({ seconds, question, cut: cutOff(labels, SMALL_GRAPHS_W, SMALL_GRAPHS_H), over: onEachOther(labels) }).toEqual({ seconds, question, cut: [], over: [] });
      }
  });
});
