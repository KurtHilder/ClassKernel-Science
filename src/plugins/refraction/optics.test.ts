import { describe, expect, it } from "vitest";
import { blockAngles, blockGradient, blockMemo, criticalAngle, deviation, fibreMemo, fibreOf, flatMemo, prismMemo, prismIndex, reflectance, snell, traceThrough, Pt } from "./optics";

describe("Snell's law and the critical angle", () => {
  it("bends light towards the normal going into a denser medium", () => {
    expect(snell(1, 1.5, 30)).toBeCloseTo(19.47, 2);
    expect(snell(1, 1.33, 0)).toBe(0);
    expect(snell(1.5, 1, 19.47)).toBeCloseTo(30, 1);
  });
  it("has a critical angle only going into a less dense medium", () => {
    expect(criticalAngle(1.5, 1)).toBeCloseTo(41.81, 2);
    expect(criticalAngle(1.33, 1)).toBeCloseTo(48.75, 2);
    expect(criticalAngle(2.42, 1)).toBeCloseTo(24.41, 2);
    expect(criticalAngle(1, 1.5)).toBeNull();
    expect(snell(1.5, 1, 45)).toBeNull();
    expect(snell(1.5, 1, 41.8)).not.toBeNull();
  });
  it("reflects a little at normal incidence, and everything in TIR", () => {
    expect(reflectance(1, 1.5, 0)).toBeCloseTo(0.04, 3);
    expect(reflectance(1.5, 1, 50)).toBe(1);
    expect(reflectance(1.5, 1, 41)).toBeGreaterThan(reflectance(1.5, 1, 20));
  });
  it("the working says when it's TIR", () => {
    const steps = flatMemo(1.5, 1, 50);
    expect(steps[0].lines[2]).toContain("more than 1, so there is no refracted ray");
    expect(steps[1].lines[1]).toBe("θ_1 = 50° is more than θ_c: total internal reflection.");
  });
  it("the working never calls a medium with the same n denser", () => {
    expect(flatMemo(1.5, 1.5, 30)[1].lines).toEqual(["The second medium isn't optically less dense (n_2 ≥ n_1), so there is no critical angle."]);
    expect(fibreMemo(20, 1.5, 1.5)[2].lines).toEqual(["The cladding isn't optically less dense than the core, so there is no critical angle: the light leaks out."]);
  });
});

describe("the semicircular block", () => {
  it("gives the angles both ways round, and TIR beyond the critical angle", () => {
    expect(blockAngles("flat", 1.5, 40).glass).toBeCloseTo(25.37, 2);
    expect(blockAngles("curved", 1.5, 30).air).toBeCloseTo(48.59, 2);
    expect(blockAngles("curved", 1.5, 45).air).toBeNull();
  });
  it("the sin–sin graph's gradient is the refractive index", () => {
    const readings = [10, 20, 30, 40, 50].map((a) => ({ air: a, glass: blockAngles("flat", 1.5, a).glass }));
    expect(blockGradient(readings)).toBeCloseTo(1.5, 6);
    expect(blockGradient([])).toBeNull();
  });
  it("the working finds n from the last reading at an angle, never from 0 ÷ 0", () => {
    const straight = { air: 0, glass: 0 };
    const bent = { air: 40, glass: 25 };
    expect(blockMemo(1.5, [straight]).map((s) => s.head)).toEqual(["The graph", "The critical angle"]);
    for (const readings of [[straight, bent], [bent, straight]])
      expect(blockMemo(1.5, readings)[0].lines).toEqual(["n = sin θ_{air} / sin θ_{glass} = sin 40° / sin 25° = 1,52"]);
  });
});

describe("the optical fibre", () => {
  it("keeps light in at a small entry angle and loses it beyond the acceptance angle", () => {
    const f = fibreOf(20, 1.5, 1.4);
    expect(f.critical).toBeCloseTo(68.96, 2);
    expect(f.acceptance).toBeCloseTo(32.6, 1);
    expect(f.trapped).toBe(true);
    expect(fibreOf(40, 1.5, 1.4).trapped).toBe(false);
    expect(fibreOf(5, 1.4, 1.5).trapped).toBe(false);
  });
});

describe("the prism", () => {
  it("glass bends violet more than red, and the spread can be exaggerated about yellow", () => {
    expect(prismIndex(410)).toBeGreaterThan(prismIndex(700));
    expect(prismIndex(580, 4)).toBeCloseTo(prismIndex(580), 9);
    expect(prismIndex(410, 4) - prismIndex(700, 4)).toBeCloseTo(4 * (prismIndex(410) - prismIndex(700)), 9);
  });
  it("traces a ray through an equilateral prism: minimum deviation at the symmetric path", () => {
    const h = Math.sqrt(3) / 2;
    const poly: Pt[] = [[0, -h], [0.5, 0], [-0.5, 0]];
    const n = 1.5;
    // Through the left face's middle, at incidence i: the deviation is least when i = asin(n sin 30°).
    const mid: Pt = [-0.25, -h / 2];
    const faceNormal: Pt = [-Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6)];
    const devAt = (iDeg: number) => {
      const i = (iDeg * Math.PI) / 180;
      // The incoming direction: against the face normal, turned by i (downwards).
      const inward: Pt = [-faceNormal[0], -faceNormal[1]];
      const d: Pt = [inward[0] * Math.cos(i) - inward[1] * Math.sin(i), inward[0] * Math.sin(i) + inward[1] * Math.cos(i)];
      const start: Pt = [mid[0] - d[0], mid[1] - d[1]];
      const path = traceThrough(poly, n, start, d);
      return deviation(d, path.out)!;
    };
    const iMin = (Math.asin(1.5 * 0.5) * 180) / Math.PI;
    const dMin = 2 * iMin - 60;
    expect(Math.abs(devAt(iMin) - dMin)).toBeLessThan(0.01);
    expect(devAt(iMin + 10)).toBeGreaterThan(dMin);
    expect(devAt(iMin - 10)).toBeGreaterThan(dMin);
  });
});

describe("the prism's working", () => {
  it("speaks of a spectrum only when the light gets out through the second face", () => {
    const said = (r: "none" | "some" | "all") => prismMemo(40, 1, r).find((s) => s.head === "The spectrum")!.lines.join(" ");
    expect(said("none")).toContain("so white light spreads into a spectrum");
    expect(said("some")).toContain("only the others go on to form a spectrum");
    expect(said("all")).toContain("without a spectrum");
  });
});
