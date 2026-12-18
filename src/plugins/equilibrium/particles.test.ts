import { describe, expect, it } from "vitest";
import { REACTION_IDS, applyChange, createSim, stepSim } from "./equilibrium";
import { FLASH_LIFE, counts, createBox, stepBox, targetCounts } from "./particles";

const ROOM = { w: 680, h: 220 };
const FRAME = 1 / 60;

/** Run the model and the picture together, `seconds` of model time at a frame's step. */
function run(sim: ReturnType<typeof createSim>, box: ReturnType<typeof createBox>, seconds: number) {
  const ways = { forward: 0, reverse: 0 };
  for (let t = 0; t < seconds; t += FRAME) {
    stepSim(sim, FRAME);
    stepBox(box, sim, FRAME, FRAME, ROOM);
    for (const f of box.flashes) if (box.t - f.t < FRAME / 2) ways[f.way]++;
  }
  return ways;
}

describe("the particles follow the model", () => {
  it("starts with one particle per fixed amount of each substance", () => {
    for (const id of REACTION_IDS) {
      const sim = createSim(id);
      const box = createBox(sim, 3);
      const want = targetCounts(id, sim.state.n);
      want.forEach((n, i) => expect(counts(box, i)).toBe(n));
    }
  });

  it("keeps the counts within a particle or two of the amounts as it reacts", () => {
    for (const id of REACTION_IDS) {
      const sim = createSim(id);
      const box = createBox(sim, 5);
      run(sim, box, 12);
      const want = targetCounts(id, sim.state.n);
      want.forEach((n, i) => expect(Math.abs(counts(box, i) - n)).toBeLessThanOrEqual(2));
    }
  });

  it("follows a change: adding NO₂ adds NO₂ particles", () => {
    const sim = createSim("n2o4");
    const box = createBox(sim, 7);
    run(sim, box, 30);
    const before = counts(box, 1);
    applyChange(sim, { kind: "add", species: 1 });
    stepBox(box, sim, FRAME, 0, ROOM);
    expect(counts(box, 1)).toBeGreaterThan(before);
  });

  it("shows both reactions going on at equilibrium: it is dynamic", () => {
    const sim = createSim("n2o4");
    const box = createBox(sim, 9);
    run(sim, box, 60);
    const ways = run(sim, box, 20);
    expect(ways.forward).toBeGreaterThan(0);
    expect(ways.reverse).toBeGreaterThan(0);
  });

  it("keeps every particle inside and lets old flashes fade", () => {
    const sim = createSim("haber");
    const box = createBox(sim, 11);
    run(sim, box, 5);
    for (const p of box.particles) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
    for (const f of box.flashes) expect(box.t - f.t).toBeLessThan(FLASH_LIFE);
  });
});
