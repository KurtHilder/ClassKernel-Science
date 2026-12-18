import { describe, expect, it } from "vitest";
import {
  COURSE,
  DEFAULT_ENERGY,
  activation,
  activationCatalysed,
  axisLevels,
  curvePoints,
  deltaH,
  describeReaction,
  dhLabel,
  eaCatalysedLabel,
  eaLabel,
  energyAt,
  energyRange,
  fileNameFor,
  isExothermic,
  problems,
} from "./energy";

const s = DEFAULT_ENERGY;

describe("the energies", () => {
  it("works out ΔH and Ea from the reactants, the activated complex and the products", () => {
    expect(deltaH(s)).toBe(-140);
    expect(activation(s)).toBe(130);
    expect(activationCatalysed({ ...s, catalysedPeak: 110 })).toBe(60);
    expect(isExothermic(s)).toBe(true);
    expect(isExothermic({ ...s, reactants: -90, products: 50 })).toBe(false);
  });

  it("says what kind of reaction it is", () => {
    expect(describeReaction(s)).toBe("Exothermic: energy is released, ΔH < 0. ΔH = −140 kJ; E_a = 130 kJ.");
    expect(describeReaction({ ...s, reactants: -90, products: 50 })).toContain("Endothermic: energy is absorbed, ΔH > 0. ΔH = +140 kJ");
    expect(describeReaction({ ...s, catalysed: true })).toContain("E_a with the catalyst = 60 kJ");
  });

  it("finds energies that can't be right", () => {
    expect(problems(s)).toEqual([]);
    expect(problems({ ...s, peak: 40 })).toHaveLength(1);
    expect(problems({ ...s, catalysed: true, catalysedPeak: 200 })).toEqual(["The catalysed path must peak lower than the path without a catalyst."]);
    expect(problems({ ...s, catalysed: true, catalysedPeak: 20 })).toEqual(["The catalysed path must still peak above the reactants and the products."]);
    // A catalysed peak out of range doesn't matter while the catalysed path is off.
    expect(problems({ ...s, catalysedPeak: 500 })).toEqual([]);
  });
});

describe("the labels", () => {
  it("write the values with a sign for ΔH and the unit", () => {
    expect(eaLabel(s)).toBe("E_a = 130 kJ");
    expect(dhLabel(s)).toBe("ΔH = −140 kJ");
    expect(dhLabel({ ...s, reactants: -90, products: 50 })).toBe("ΔH = +140 kJ");
    expect(eaCatalysedLabel({ ...s, unit: "kJ·mol⁻¹" })).toBe("E_a with catalyst = 60 kJ·mol⁻¹");
  });

  it("leave the values out when asked", () => {
    const bare = { ...s, arrowValues: false };
    expect([eaLabel(bare), dhLabel(bare), eaCatalysedLabel(bare)]).toEqual(["E_a", "ΔH", "E_a with catalyst"]);
  });
});

describe("the curve", () => {
  it("is level at the reactants, tops out at the activated complex and ends level at the products", () => {
    expect(energyAt(COURSE.start, s, s.peak)).toBe(50);
    expect(energyAt(COURSE.climb, s, s.peak)).toBe(50);
    expect(energyAt(COURSE.peak, s, s.peak)).toBeCloseTo(180);
    expect(energyAt(COURSE.fall, s, s.peak)).toBeCloseTo(-90);
    expect(energyAt(COURSE.end, s, s.peak)).toBe(-90);
  });

  it("never goes above the activated complex, and the catalysed path stays under the other", () => {
    const pts = curvePoints(s, s.peak);
    const cat = curvePoints(s, 110);
    expect(Math.max(...pts.map((p) => p.e))).toBeCloseTo(180);
    pts.forEach((p, i) => expect(cat[i].e).toBeLessThanOrEqual(p.e + 1e-9));
  });

  it("fits every level on the axis, with room around them", () => {
    const { lo, hi } = energyRange({ ...s, catalysed: true });
    expect(lo).toBeLessThan(-90);
    expect(hi).toBeGreaterThan(180);
    expect(axisLevels({ ...s, catalysed: true })).toEqual([180, 110, 50, -90]);
    expect(axisLevels({ ...s, catalysedPeak: 110 })).toEqual([180, 50, -90]);
  });
});

describe("the file", () => {
  it("is named after the title, or the kind of reaction, marked when it's the question version", () => {
    expect(fileNameFor(s)).toBe("energy-profile-exothermic.png");
    expect(fileNameFor({ ...s, title: "Question 5.3", eaArrow: false, dhArrow: false })).toBe("question-53-question.png");
  });
});
