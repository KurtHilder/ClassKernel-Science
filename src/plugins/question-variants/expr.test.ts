import { describe, expect, it } from "vitest";
import { CONSTANTS, FormulaError, calculate, namesIn, parse, writeOut } from "./expr";

const scope = new Map([
  ["m", 4],
  ["F", 24],
  ["v_i", 3],
  ["θ", 30],
]);
const calc = (s: string) => calculate(s, scope);

describe("working out a formula", () => {
  it("follows the order of operations", () => {
    expect(calc("2 + 3 * 4")).toBe(14);
    expect(calc("(2 + 3) * 4")).toBe(20);
    expect(calc("F / m")).toBe(6);
    expect(calc("2^3^2")).toBe(512);
    expect(calc("-2^2")).toBe(-4);
    expect(calc("10 - 4 - 3")).toBe(3);
  });

  it("reads decimal commas and points, × ÷ − and scientific notation", () => {
    expect(calc("9,8 * 2")).toBeCloseTo(19.6);
    expect(calc("9.8 × 2")).toBeCloseTo(19.6);
    expect(calc("12 ÷ 4 − 1")).toBe(2);
    expect(calc("6,67e-11 * 1e11")).toBeCloseTo(6.67);
    expect(calc("v_i²")).toBe(9);
  });

  it("multiplies things written side by side", () => {
    expect(calc("0,5 m v_i^2")).toBe(18);
    expect(calc("2(m + 1)")).toBe(10);
  });

  it("uses the data sheet's constants, unless a number has the same name", () => {
    expect(calc("m * g")).toBeCloseTo(39.2);
    expect(calculate("g", new Map([["g", 10]]))).toBe(10);
  });

  it("has the values of the IEB's data sheets (November 2025), and writes them the same way", () => {
    const sheet: Record<string, [number, string]> = {
      g: [9.8, "g = 9,8 m·s⁻²"],
      G: [6.7e-11, "G = 6,7 × 10⁻¹¹ N·m²·kg⁻²"],
      c: [3e8, "c = 3,0 × 10⁸ m·s⁻¹"],
      h: [6.6e-34, "h = 6,6 × 10⁻³⁴ J·s"],
      k: [9e9, "k = 9,0 × 10⁹ N·m²·C⁻²"],
      e: [1.6e-19, "e = 1,6 × 10⁻¹⁹ C"],
      m_e: [9.1e-31, "m_e = 9,1 × 10⁻³¹ kg"],
      N_A: [6.02e23, "N_A = 6,02 × 10²³ mol⁻¹"],
      V_m: [22.4, "V_m = 22,4 dm³·mol⁻¹"],
    };
    expect(Object.keys(CONSTANTS).sort()).toEqual([...Object.keys(sheet), "pi", "π"].sort());
    for (const [name, [value, about]] of Object.entries(sheet)) {
      expect(calculate(name, new Map()), name).toBe(value);
      expect(CONSTANTS[name].about).toBe(about);
      expect(about.startsWith(`${name} = ${CONSTANTS[name].written} `), name).toBe(true);
    }
  });

  it("takes angles in degrees, and two inputs separated by a semicolon", () => {
    expect(calc("sin(θ)")).toBeCloseTo(0.5);
    expect(calc("F cos(60)")).toBeCloseTo(12);
    expect(calc("atan(1)")).toBeCloseTo(45);
    expect(calc("max(m; F)")).toBe(24);
    expect(calc("sqrt(2 * 9,8 * 5)")).toBeCloseTo(9.899);
    expect(calc("log(1000)")).toBeCloseTo(3);
  });

  it("gives NaN or Infinity for what can't be worked out", () => {
    expect(calc("sqrt(-1)")).toBeNaN();
    expect(calc("1 / 0")).toBe(Infinity);
  });
});

describe("a formula that can't be read", () => {
  const bad = (s: string) => () => parse(s);
  it("says what's wrong in plain words", () => {
    expect(bad("")).toThrow("The formula is empty.");
    expect(bad("(F / m")).toThrow("A closing bracket is missing.");
    expect(bad("F / m)")).toThrow("closing bracket with no opening one");
    expect(bad("F * ")).toThrow("stops too soon");
    expect(bad("F $ m")).toThrow("can't be used");
    expect(bad("x(2)")).toThrow(FormulaError);
    expect(bad("max(1)")).toThrow("max takes 2 numbers");
  });

  it("names an unknown number when worked out", () => {
    expect(() => calc("q * 2")).toThrow("“q” isn't one of the numbers.");
  });
});

describe("the working for the memo", () => {
  it("lists the names a formula uses, not its functions", () => {
    expect([...namesIn(parse("0,5 m v_i^2 + sin(θ) * g"))].sort()).toEqual(["g", "m", "v_i", "θ"]);
  });

  it("writes the formula out, with names or with numbers", () => {
    const tree = parse("F/m");
    expect(writeOut(tree, (n) => n)).toBe("F / m");
    expect(writeOut(tree, (n) => String(scope.get(n)))).toBe("24 / 4");
    expect(writeOut(parse("u^2/(2*g)"), (n) => n)).toBe("u^{2} / (2 × g)");
    expect(writeOut(parse("9.8*m - -2"), (n) => n)).toBe("9,8 × m − −2");
  });
});
