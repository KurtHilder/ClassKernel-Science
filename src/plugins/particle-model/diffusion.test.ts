import { describe, expect, it } from "vitest";
import { createDiffusion, farShare, gasSpeed, inkSpread, lift, ringAt, setTemperature, stepDiffusion, waterViscosity } from "./diffusion";

/** Seconds until the share on the far side first reaches this. */
function timeTo(setup: "gases" | "ink", temperature: number, share: number, seed = 1): number {
  const sim = createDiffusion(setup, temperature, seed);
  lift(sim);
  while (sim.t < 600) {
    stepDiffusion(sim, 0.25);
    if (farShare(sim) >= share) return sim.t;
  }
  return Infinity;
}

describe("the numbers", () => {
  it("water gets runnier as it warms, so ink spreads much faster in hot water", () => {
    expect(waterViscosity(25) * 1000).toBeCloseTo(0.89, 2);
    expect(waterViscosity(100)).toBeLessThan(waterViscosity(0) / 5);
    expect(inkSpread(100) / inkSpread(0)).toBeGreaterThan(6);
  });

  it("lighter or hotter gas particles move faster", () => {
    expect(gasSpeed(25, 17)).toBeGreaterThan(gasSpeed(25, 36.5));
    expect(gasSpeed(25, 17) / gasSpeed(25, 36.5)).toBeCloseTo(Math.sqrt(36.5 / 17), 6);
    expect(gasSpeed(100, 29)).toBeGreaterThan(gasSpeed(0, 29));
  });
});

describe("two gases and a partition", () => {
  it("stays apart until the partition is lifted, then mixes towards half and half", () => {
    const sim = createDiffusion("gases", 25, 1);
    stepDiffusion(sim, 5);
    expect(farShare(sim)).toBe(0);
    lift(sim);
    for (let i = 0; i < 240; i++) stepDiffusion(sim, 0.5);
    expect(farShare(sim)).toBeGreaterThan(0.35);
    expect(farShare(sim)).toBeLessThan(0.65);
    expect(sim.history.length).toBeGreaterThan(100);
  });

  it("mixes faster when hotter", () => {
    expect(timeTo("gases", 100, 0.25)).toBeLessThan(timeTo("gases", 0, 0.25));
  });

  it("a new temperature speeds up every particle at once", () => {
    const sim = createDiffusion("gases", 0, 2);
    const before = Math.hypot(sim.movers[0].vx, sim.movers[0].vy);
    setTemperature(sim, 100);
    expect(Math.hypot(sim.movers[0].vx, sim.movers[0].vy) / before).toBeCloseTo(Math.sqrt(373.15 / 273.15), 6);
  });
});

describe("ink in water", () => {
  it("spreads down from the drop, much faster in hot water", () => {
    const cold = timeTo("ink", 5, 0.2);
    const hot = timeTo("ink", 90, 0.2);
    expect(hot).toBeLessThan(cold / 3);
  });
});

describe("NH₃ and HCl in a tube", () => {
  it("forms the white ring nearer the HCl end, because NH₃ particles are lighter and faster", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sim = createDiffusion("tube", 25, seed);
      while (ringAt(sim) === null && sim.t < 300) stepDiffusion(sim, 0.25);
      const ring = ringAt(sim);
      expect(ring).not.toBeNull();
      // From the NH₃ end: more than halfway along.
      expect(ring!).toBeGreaterThan(0.52);
    }
  });
});
