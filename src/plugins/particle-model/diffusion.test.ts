import { describe, expect, it } from "vitest";
import { DiffusionSim, createDiffusion, farShare, gasRate, gasSpeed, inkSpread, lift, rerun, ringAt, setTemperature, stepDiffusion, waterViscosity } from "./diffusion";

/** Seconds until the share on the far side first reaches this. */
function timeTo(setup: "gases" | "ink", temperature: number, share: number, seed = 1): number {
  const sim = createDiffusion(setup, temperature, seed);
  lift(sim);
  return runTo(sim, share);
}

/** Runs a sim on until the share on the far side reaches this: the seconds it took. */
function runTo(sim: DiffusionSim, share: number): number {
  while (sim.t < 600) {
    stepDiffusion(sim, 0.05);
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

  it("exaggerates the temperature's effect on gas particles, so one pair of runs shows it", () => {
    // Really √T: only about 17 % faster at 100 °C than at 0 °C. Here, over six times as fast.
    expect(Math.sqrt(373.15 / 273.15)).toBeCloseTo(1.17, 2);
    expect(gasRate(100) / gasRate(0)).toBeGreaterThan(6);
    expect(gasRate(24.85)).toBeCloseTo(1, 6);
    expect(gasSpeed(100, 29) / gasSpeed(0, 29)).toBeCloseTo(gasRate(100) / gasRate(0), 6);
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

  it("from the same start, a hotter run mixes faster every time, by the ratio of the speeds", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const cold = timeTo("gases", 25, 0.3, seed);
      const hot = timeTo("gases", 80, 0.3, seed);
      expect(hot).toBeLessThan(cold);
      expect(cold / hot).toBeGreaterThan((gasRate(80) / gasRate(25)) * 0.95);
      expect(cold / hot).toBeLessThan((gasRate(80) / gasRate(25)) * 1.05);
    }
    // Even a small change shows: 25 °C to 35 °C.
    for (const seed of [1, 2, 3]) expect(timeTo("gases", 35, 0.3, seed)).toBeLessThan(timeTo("gases", 25, 0.3, seed));
  });

  it("a rerun starts as the kept run did when its partition was lifted, and plays out the same way", () => {
    const kept = createDiffusion("gases", 25, 7);
    stepDiffusion(kept, 0.5);
    stepDiffusion(kept, 0.37);
    lift(kept);
    const at = kept.movers.map((p) => [p.x, p.y]);
    const keptTime = runTo(kept, 0.3);
    const again = rerun(kept, 25);
    expect(again.open).toBe(false);
    expect(again.movers.map((p) => [p.x, p.y])).toEqual(at);
    lift(again);
    expect(runTo(again, 0.3)).toBeCloseTo(keptTime, 1);
    const hot = rerun(kept, 80);
    lift(hot);
    expect(runTo(hot, 0.3)).toBeLessThan(keptTime / 2);
  });

  it("a new temperature speeds the particles up at once", () => {
    const a = createDiffusion("gases", 0, 2);
    const b = createDiffusion("gases", 0, 2);
    lift(a);
    lift(b);
    stepDiffusion(a, 1);
    stepDiffusion(b, 1);
    setTemperature(b, 100);
    expect(b.temperature).toBe(100);
    expect(runTo(b, 0.3)).toBeLessThan(runTo(a, 0.3));
  });
});

describe("ink in water", () => {
  it("spreads down from the drop, much faster in hot water", () => {
    const cold = timeTo("ink", 5, 0.2);
    const hot = timeTo("ink", 90, 0.2);
    expect(hot).toBeLessThan(cold / 3);
  });

  it("a rerun starts with the same drop", () => {
    const kept = createDiffusion("ink", 20, 4);
    const at = kept.movers.map((p) => [p.x, p.y]);
    stepDiffusion(kept, 0.5);
    expect(rerun(kept, 80).movers.map((p) => [p.x, p.y])).toEqual(at);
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
