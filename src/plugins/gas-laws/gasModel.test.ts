import { describe, expect, it } from "vitest";
import { ATMOSPHERE, DEFAULT_PARAMS, GasParams, absoluteZero, constantOf, fitInverse, fitLine, graphAxes, memo, pressureOf, sci, stateOf, takeReading, unfair, volumeOf } from "./gasModel";

const gas = (patch: Partial<GasParams>): GasParams => ({ ...DEFAULT_PARAMS, ...patch });

describe("the ideal gas", () => {
  it("pV = nRT, with R = 8,31 and T = θ + 273", () => {
    // 0,0016 mol at 298 K in 40 cm³: p = 0,0016 × 8,31 × 298 / (40 × 10⁻⁶) = 99 055 Pa.
    expect(pressureOf(0.0016, 298, 40)).toBeCloseTo(99.0552, 3);
    expect(volumeOf(0.0016, 298, 99.0552)).toBeCloseTo(40, 3);
  });

  it("Boyle's law: halving the volume doubles the pressure, and pV stays the same", () => {
    const a = stateOf(gas({ law: "boyle", volume: 40 }));
    const b = stateOf(gas({ law: "boyle", volume: 20 }));
    expect(b.p / a.p).toBeCloseTo(2, 10);
    expect(constantOf("boyle", a)).toBeCloseTo(constantOf("boyle", b), 8);
  });

  it("Charles' law: the plunger keeps the pressure at atmospheric, and V/T stays the same", () => {
    const cold = stateOf(gas({ law: "charles", temp: 0 }));
    const hot = stateOf(gas({ law: "charles", temp: 100 }));
    expect(cold.p).toBe(ATMOSPHERE);
    expect(hot.p).toBe(ATMOSPHERE);
    expect(hot.V / cold.V).toBeCloseTo(373 / 273, 10);
    expect(constantOf("charles", cold)).toBeCloseTo(constantOf("charles", hot), 10);
  });

  it("the pressure law: the clamped volume stays put, and p/T stays the same", () => {
    const cold = stateOf(gas({ law: "pressure", temp: 0, volume: 40 }));
    const hot = stateOf(gas({ law: "pressure", temp: 100, volume: 40 }));
    expect(hot.V).toBe(40);
    expect(hot.p / cold.p).toBeCloseTo(373 / 273, 10);
  });
});

describe("readings", () => {
  it("without errors: the true state, rounded as the apparatus is read", () => {
    const r = takeReading(gas({ law: "boyle", volume: 20 }), 0);
    expect(r).toEqual({ p: 198.1, V: 20, theta: 25, n: 0.0016 });
  });

  it("with errors: a little off, and the same for the same reading number", () => {
    const g = gas({ law: "boyle", volume: 20, errors: true });
    const a = takeReading(g, 3);
    expect(takeReading(g, 3)).toEqual(a);
    expect(Math.abs(a.p - 198.1)).toBeLessThan(2.5);
    expect(Math.abs(a.V - 20)).toBeLessThanOrEqual(0.5);
    expect(a.theta).toBe(25);
  });

  it("a fair test keeps the amount and the quantity the law holds the same", () => {
    const g = gas({ law: "boyle" });
    expect(unfair("boyle", [takeReading(g, 0), takeReading({ ...g, volume: 30 }, 1)])).toBeNull();
    expect(unfair("boyle", [takeReading(g, 0), takeReading({ ...g, temp: 50 }, 1)])).toBe("the temperature");
    expect(unfair("charles", [takeReading({ ...g, law: "charles" }, 0), takeReading({ ...g, law: "charles", n: 0.002 }, 1)])).toBe("the amount of gas");
    expect(unfair("pressure", [takeReading({ ...g, law: "pressure" }, 0), takeReading({ ...g, law: "pressure", volume: 50 }, 1)])).toBe("the volume");
  });
});

describe("graphs", () => {
  it("each law's two graphs", () => {
    expect(graphAxes("boyle", "first").name).toBe("p–V");
    expect(graphAxes("boyle", "second").name).toBe("p–1/V");
    expect(graphAxes("charles", "first").name).toBe("V–θ");
    expect(graphAxes("pressure", "second").name).toBe("p–T");
    expect(graphAxes("charles", "second").x({ p: 0, V: 0, theta: 27 })).toBe(300);
  });

  it("lines of best fit", () => {
    expect(fitLine([[0, 1], [1, 3], [2, 5]])).toEqual({ m: 2, c: 1 });
    expect(fitLine([[1, 1]])).toBeNull();
    expect(fitInverse([[10, 400], [20, 200], [40, 100]])).toBeCloseTo(4000, 8);
  });

  it("the V–θ line meets the axis at −273 °C", () => {
    const pts: Array<[number, number]> = [0, 25, 50, 75, 100].map((t) => [t, stateOf(gas({ law: "charles", temp: t })).V]);
    expect(absoluteZero(pts)).toBeCloseTo(-273, 6);
  });
});

describe("the memo", () => {
  it("scientific notation with a decimal comma", () => {
    expect(sci(99055.2, 4)).toBe("9,906 × 10⁴");
    expect(sci(4e-5, 3)).toBe("4,00 × 10⁻⁵");
  });

  it("predicts the reading now from the first, and finds n from pV = nRT", () => {
    const g = gas({ law: "boyle", volume: 20 });
    const first = takeReading(gas({ law: "boyle", volume: 40 }), 0);
    const steps = memo(g, [first]);
    expect(steps.map((s) => s.head)).toEqual(["Temperature in kelvin", "Boyle's law", "pV = nRT"]);
    expect(steps[0].lines[0]).toBe("T = θ + 273 = 25 + 273 = 298 K");
    // (99,1)(40) / 20 = 198,2 kPa, against the sensor's 198,1.
    expect(steps[1].lines[2]).toBe("p_2 = 198,2 kPa (the sensor reads 198,1 kPa)");
    expect(steps[2].lines[3]).toBe("n = 1,60 × 10⁻³ mol");
  });

  it("asks for a reading before it can use the law", () => {
    expect(memo(gas({ law: "charles" }), [])[1].head).toBe("The law");
  });
});

describe("the law after an unfair change", () => {
  const words = (law: GasParams["law"], change: Partial<GasParams>, errors = false) => {
    const first = takeReading(gas({ law, errors }), 0);
    return memo(gas({ law, errors, ...change }), [first])[1].lines.join(" ");
  };
  it("isn't used from the first reading when what it holds the same has changed", () => {
    expect(words("boyle", { temp: 60 })).toMatch(/^The temperature has changed/);
    expect(words("boyle", { n: 0.002 })).toMatch(/^The amount of gas has changed/);
    expect(words("charles", { n: 0.002 })).toMatch(/^The amount of gas has changed/);
    expect(words("pressure", { volume: 60 })).toMatch(/^The volume has changed/);
  });
  it("is used after a fair change, with small errors on too", () => {
    for (const errors of [false, true]) {
      expect(words("boyle", { volume: 20 }, errors)).toContain("the same");
      expect(words("charles", { temp: 80 }, errors)).toContain("the same");
      expect(words("pressure", { temp: 80 }, errors)).toContain("the same");
    }
  });
});

describe("small errors", () => {
  it("never make a fair test of the pressure law look unfair", () => {
    for (const volume of [20, 40, 63.5, 100]) {
      const readings = Array.from({ length: 12 }, (_, k) => takeReading(gas({ law: "pressure", volume, temp: k * 8, errors: true }), k));
      expect(unfair("pressure", readings)).toBeNull();
    }
    // A plunger that was moved still shows.
    expect(unfair("pressure", [40, 60].map((volume, k) => takeReading(gas({ law: "pressure", volume, errors: true }), k)))).toBe("the volume");
  });
});
