import { describe, expect, it } from "vitest";
import { STEPS, knownStep, stepLabel, stepTime } from "./timeSteps";

describe("choosing a moment", () => {
  it("steps a millisecond, ten or a tenth of a second at a time", () => {
    expect(STEPS).toEqual([0.001, 0.01, 0.1]);
    expect(stepTime(2.65, 0.001, 1, 10)).toBe(2.651);
    expect(stepTime(2.65, 0.001, -1, 10)).toBe(2.649);
    expect(stepTime(2.65, 0.01, 1, 10)).toBe(2.66);
    expect(stepTime(2.65, 0.1, -1, 10)).toBe(2.6);
    expect(stepTime(2.65, 0.1, 1, 10)).toBe(2.7);
  });

  it("from a moment between steps (where a run was paused), goes from the time on the screen to the next whole step", () => {
    // 2,6504 s shows as 2,650 s: a step back shows 2,649 s, a step on 2,651 s.
    expect(stepTime(2.6504, 0.001, -1, 10)).toBe(2.649);
    expect(stepTime(2.6504, 0.001, 1, 10)).toBe(2.651);
    // 2,6556 s shows as 2,656 s: steps of 10 ms go to 2,66 and 2,65 s.
    expect(stepTime(2.6556, 0.01, 1, 10)).toBe(2.66);
    expect(stepTime(2.6556, 0.01, -1, 10)).toBe(2.65);
    expect(stepTime(2.6556, 0.1, 1, 10)).toBe(2.7);
    expect(stepTime(2.6556, 0.1, -1, 10)).toBe(2.6);
  });

  it("a thousand steps of 1 ms make exactly a second: no rounding creeps in", () => {
    let t = 0;
    for (let i = 0; i < 1000; i++) t = stepTime(t, 0.001, 1, 10);
    expect(t).toBe(1);
    for (let i = 0; i < 1000; i++) t = stepTime(t, 0.001, -1, 10);
    expect(t).toBe(0);
  });

  it("never goes before the start or past the end of the run", () => {
    expect(stepTime(0, 0.001, -1, 10)).toBe(0);
    expect(stepTime(0.05, 0.1, -1, 10)).toBe(0);
    expect(stepTime(9.9995, 0.001, 1, 10)).toBe(10);
    // The trampoline waiting for Let go: the run has no end yet.
    expect(stepTime(25, 0.1, 1, Infinity)).toBe(25.1);
  });

  it("names a step as the buttons do, and forgets a step size that isn't one of them", () => {
    expect(STEPS.map(stepLabel)).toEqual(["1 ms", "10 ms", "0,1 s"]);
    expect(knownStep(0.01)).toBe(0.01);
    expect(knownStep(0.5)).toBe(0.001);
    expect(knownStep("0.1")).toBe(0.001);
    expect(knownStep(undefined)).toBe(0.001);
  });
});
