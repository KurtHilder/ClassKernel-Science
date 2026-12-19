import { describe, expect, it } from "vitest";
import { createPressure, idealPressure, pressureText, setCount, setGasTemperature, setVolume, stepPressure } from "./pressure";

/** The gauge's reading, averaged over a while once it has settled. */
function settled(sim: ReturnType<typeof createPressure>): number {
  stepPressure(sim, 0);
  for (let i = 0; i < 40; i++) stepPressure(sim, 0.1);
  let sum = 0;
  for (let i = 0; i < 200; i++) {
    stepPressure(sim, 0.1);
    sum += sim.reading;
  }
  return sum / 200;
}

describe("the pressure comes from the particles hitting the walls", () => {
  it("reads about 100 kPa at the start", () => {
    expect(idealPressure(40, 25, 100)).toBeCloseTo(100, 6);
    expect(settled(createPressure(1))).toBeGreaterThan(90);
    expect(settled(createPressure(1))).toBeLessThan(110);
  });

  it("about doubles when the volume is halved", () => {
    const sim = createPressure(2);
    const before = settled(sim);
    setVolume(sim, 50);
    const after = settled(sim);
    expect(after / before).toBeGreaterThan(1.8);
    expect(after / before).toBeLessThan(2.2);
    expect(pressureText(sim)).toContain("Half the volume");
  });

  it("about doubles with twice the particles", () => {
    const sim = createPressure(3);
    const before = settled(sim);
    setCount(sim, 80);
    expect(sim.dots).toHaveLength(80);
    const after = settled(sim);
    expect(after / before).toBeGreaterThan(1.8);
    expect(after / before).toBeLessThan(2.2);
  });

  it("rises when the gas is heated, in proportion to the kelvin temperature", () => {
    const sim = createPressure(4);
    const before = settled(sim);
    setGasTemperature(sim, 100);
    const after = settled(sim);
    expect(after / before).toBeGreaterThan((373 / 298) * 0.92);
    expect(after / before).toBeLessThan((373 / 298) * 1.08);
    expect(pressureText(sim)).toContain("Hotter");
  });

  it("counts the hits on the walls, more of them in a smaller syringe", () => {
    const sim = createPressure(5);
    settled(sim);
    const before = sim.hitsPerSecond;
    setVolume(sim, 50);
    settled(sim);
    expect(sim.hitsPerSecond).toBeGreaterThan(before * 1.3);
  });
});
