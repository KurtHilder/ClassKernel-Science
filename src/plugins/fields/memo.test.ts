import { describe, expect, it } from "vitest";
import { GridSetup, PlanetSetup, PresetId, preset } from "./fields";
import { ans, direction, fieldsMemo, given, planetMemo, the } from "./memo";

const text = (steps: { head: string; lines: string[] }[]) => steps.map((s) => [s.head, ...s.lines].join("\n")).join("\n");

describe("number formats", () => {
  it("answers keep three significant figures, with the zeros", () => {
    expect(ans(0.6)).toBe("0,600");
    expect(ans(1.8)).toBe("1,80");
    expect(ans(8e5)).toBe("8,00 × 10⁵");
    expect(ans(3.7064e-8)).toBe("3,71 × 10⁻⁸");
    expect(ans(588.0)).toBe("588");
    expect(ans(9999.6)).toBe("1,00 × 10⁴");
    expect(ans(-0.144)).toBe("−0,144");
  });

  it("given values are written as a question writes them", () => {
    expect(given(0.15)).toBe("0,15");
    expect(given(2e-6)).toBe("2 × 10⁻⁶");
    expect(given(5.98e24)).toBe("5,98 × 10²⁴");
    expect(given(60)).toBe("60");
  });

  it("directions are in words, with the angle to the horizontal", () => {
    expect(direction({ x: 1, y: 0 })).toBe("to the right");
    expect(direction({ x: 0, y: -2 })).toBe("downwards");
    expect(direction({ x: -1, y: 1 })).toBe("at 45,0° above the horizontal, to the left");
    expect(direction({ x: 1, y: 3 })).toBe("at 71,6° above the horizontal, to the right");
  });

  it("the Earth and the Moon take 'the' in a sentence", () => {
    expect(the("Earth")).toBe("the Earth");
    expect(the("the Moon")).toBe("the Moon");
    expect(the("Q_1")).toBe("Q_1");
  });
});

describe("the electric memo", () => {
  it("adds two fields on a line, with a positive direction", () => {
    const memo = text(fieldsMemo(preset("unlike")));
    expect(memo).toContain("E_1 = kQ_1/r² = (9,0 × 10⁹)(2 × 10⁻⁶)/(0,15)²");
    expect(memo).toContain("= 8,00 × 10⁵ N·C⁻¹, away from Q_1 (to the right)");
    expect(memo).toContain("= 8,00 × 10⁵ N·C⁻¹, towards Q_2 (to the right)");
    expect(memo).toContain("Take right as positive.");
    expect(memo).toContain("= 1,60 × 10⁶ N·C⁻¹, to the right");
  });

  it("works the force on the middle charge of three in a line", () => {
    const memo = text(fieldsMemo(preset("line")));
    expect(memo).toContain("F_1: Q_1 on Q_2");
    expect(memo).toContain("= 0,288 N, attraction: towards Q_1 (to the left)");
    expect(memo).toContain("= 0,432 N, attraction: towards Q_3 (to the right)");
    expect(memo).toContain("F_{net} = F_1 + F_2 = (−0,288) + (+0,432)");
    expect(memo).toContain("= 0,144 N, to the right");
  });

  it("adds forces at right angles by Pythagoras and tan θ", () => {
    const memo = text(fieldsMemo(preset("right")));
    expect(memo).toContain("= 0,600 N, repulsion: away from Q_1 (to the right)");
    expect(memo).toContain("= 1,80 N, attraction: towards Q_3 (upwards)");
    expect(memo).toContain("F_x = F_1 = 0,600 N");
    expect(memo).toContain("F_y = F_2 = 1,80 N");
    expect(memo).toContain("√((0,600)² + (1,80)²) = 1,90 N");
    expect(memo).toContain("tan θ = F_y/F_x = 1,80/0,600, so θ = 71,6°");
    expect(memo).toContain("F_{net} = 1,90 N, at 71,6° above the horizontal, to the right");
  });

  it("finds r by Pythagoras and resolves a field at an angle", () => {
    const memo = text(fieldsMemo(preset("like")));
    expect(memo).toContain("r = √(0,15² + 0,15²) = 0,212 m");
    expect(memo).toContain("E_{1x} = E_1 cos 45,0° = 2,83 × 10⁵ N·C⁻¹");
    expect(memo).toContain("E_{2x} = E_2 cos 45,0° = −2,83 × 10⁵ N·C⁻¹");
    expect(memo).toContain("E_x = (+2,83 × 10⁵) + (−2,83 × 10⁵) = 0 N·C⁻¹");
    expect(memo).toContain("E_{net} = 5,66 × 10⁵ N·C⁻¹, upwards");
  });

  it("names a neutral point between like charges", () => {
    const s = preset("like") as GridSetup;
    const memo = text(fieldsMemo({ ...s, p: { x: 8, y: 6.5 } }));
    expect(memo).toContain("P is a neutral point");
  });

  it("gives a charge of 0 a field or force of 0, and no direction", () => {
    /** The memo with Q_1 at 0, and only the first few charges if asked. */
    const memo = (id: PresetId, charges = 9) => {
      const s = preset(id) as GridSetup;
      return fieldsMemo({ ...s, bodies: s.bodies.slice(0, charges).map((b, i) => (i === 0 ? { ...b, amount: 0 } : b)) });
    };
    const three = memo("right");
    expect(three[0].lines[2]).toBe("= 0 N");
    expect(three[2].lines[2]).toBe("= 1,80 N, upwards");
    const pair = memo("right", 2);
    expect(pair[0].lines[2]).toBe("= 0 N");
    expect(pair[1].lines).toEqual(["F_{net} = F = 0 N"]);
    // Here Q_1 is at an angle from P, where its components would need a direction.
    const angled = memo("like");
    expect(angled[0].lines[2]).toBe("= 0 N·C⁻¹");
    expect(text(angled)).toContain("E_x = E_{2x} = −2,83 × 10⁵ N·C⁻¹");
    expect(text(angled)).not.toContain("cos —°");
  });

  it("substitutes charges without their signs", () => {
    const memo = text(fieldsMemo(preset("right")));
    expect(memo).toContain("(4 × 10⁻⁶)(2 × 10⁻⁶)");
    expect(memo).not.toMatch(/\(−\d/);
  });

  it("says so when there is nothing to add", () => {
    const s = preset("line") as GridSetup;
    expect(fieldsMemo({ ...s, bodies: [s.bodies[1]], target: 0 })[0].head).toBe("Nothing to add");
  });
});

describe("the gravitational memo", () => {
  it("works Newton's law for two masses", () => {
    const memo = text(fieldsMemo(preset("pair")));
    expect(memo).toContain("F = Gm_1m_2/r² = (6,7 × 10⁻¹¹)(5)(10)/(0,3)²");
    expect(memo).toContain("= 3,72 × 10⁻⁸ N, attraction: towards m_1 (to the left)");
  });

  it("names the Earth and the Moon", () => {
    const memo = text(fieldsMemo(preset("earth-moon")));
    expect(memo).toContain("F: the Earth on the Moon");
    expect(memo).toContain("Gm_{Earth}m_{Moon}/r²");
    expect(memo).toContain("= 2,00 × 10²⁰ N, attraction: towards the Earth (to the left)");
  });
});

describe("the planet memo", () => {
  const earth = preset("planet") as PlanetSetup;

  it("gives g and the weight on the Earth's surface", () => {
    const memo = text(planetMemo(earth));
    expect(memo).toContain("g = 9,8 m·s⁻² (N·kg⁻¹), from the data sheet, towards the centre of the Earth");
    // The sheet's value alone, not the 9,84 its rounded G, M and R give.
    expect(memo).not.toMatch(/9,84|GM/);
    expect(memo).toContain("w = mg = (60)(9,8)");
    expect(memo).toContain("= 588 N");
    expect(memo).not.toContain("Compared with the Earth");
    expect(memo).toContain("m = 60 kg");
  });

  it("quarters g one radius above the surface", () => {
    const memo = text(planetMemo({ ...earth, height: 6.38e6 }));
    expect(memo).toContain("r = R + h = 6,38 × 10⁶ + 6,38 × 10⁶ = 1,28 × 10⁷ m");
    expect(memo).toContain("r = 2,00R: g is 1/4,00 of g at the surface, by the inverse-square law.");
    expect(memo).toContain("g = GM/r² = (6,7 × 10⁻¹¹)(5,98 × 10²⁴)/(1,28 × 10⁷)²");
    expect(memo).not.toContain("9,84");
    expect(memo).toContain("= 2,46 m·s⁻²");
  });

  it("compares the weight with the Earth's on the Moon", () => {
    const memo = text(planetMemo({ ...earth, planet: "moon" }));
    expect(memo).toContain("towards the centre of the Moon");
    expect(text(planetMemo({ ...earth, planet: "moon", height: 1.74e6 }))).toContain("of g at the surface (1,63 m·s⁻²), by");
    expect(memo).toContain("On the Earth's surface, w = (60)(9,8) = 588 N.");
    expect(memo).toMatch(/On the surface of the Moon it weighs 0,1\d\d times as much as on the Earth\./);
  });
});
