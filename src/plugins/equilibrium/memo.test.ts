import { describe, expect, it } from "vitest";
import { REACTIONS, REACTION_IDS, applyChange, createSim, equilibrium, kc, stepSim } from "./equilibrium";
import { expressionText, kcMemo, memoNumber, substitutionText } from "./memo";

describe("the K_c memo", () => {
  it("recomputes K_c from the equilibrium amounts, for every reaction", () => {
    for (const id of REACTION_IDS) {
      const r = REACTIONS[id];
      const start = { n: r.start.n, V: r.start.V, T: r.start.T, catalyst: false };
      const m = kcMemo(r, start, equilibrium(r, start.n, start.V, start.T));
      expect(m.kc / kc(r, start.T)).toBeCloseTo(1, 8);
    }
  });

  it("gives the answer that its own rounded numbers give, within rounding of the true K_c", () => {
    const sim = createSim("n2o4");
    while (sim.settledAt === null) stepSim(sim, 0.1);
    const r = REACTIONS.n2o4;
    const m = kcMemo(r, sim.stretch.state, sim.target);
    const [no2] = m.top;
    const [n2o4] = m.bottom;
    expect(m.kcShown).toBeCloseTo(Number(memoNumber(no2.c).replace(",", ".")) ** 2 / Number(memoNumber(n2o4.c).replace(",", ".")), 12);
    expect(Math.abs(m.kcShown / m.kc - 1)).toBeLessThan(0.02);
  });

  it("works the change from one equilibrium amount and the mole ratio", () => {
    const r = REACTIONS.haber;
    const start = { n: [1, 3, 0], V: 1, T: 500, catalyst: false };
    const eq = equilibrium(r, start.n, start.V, start.T);
    const m = kcMemo(r, start, eq);
    expect(m.given).toBe(2);
    expect(m.ratio).toEqual([1, 3, 2]);
    // NH₃ made: +2x; N₂ used: −x; H₂ used: −3x.
    expect(m.change[0]).toBeCloseTo(-m.change[2] / 2, 12);
    expect(m.change[1]).toBeCloseTo((-3 * m.change[2]) / 2, 12);
    m.equilibrium.forEach((x, i) => expect(x).toBeCloseTo(eq[i], 12));
    m.concentration.forEach((c, i) => expect(c).toBeCloseTo(m.equilibrium[i] / 1, 12));
  });

  it("starts from the amounts straight after the latest change", () => {
    const sim = createSim("n2o4");
    while (sim.settledAt === null) stepSim(sim, 0.1);
    applyChange(sim, { kind: "add", species: 1 });
    const r = REACTIONS.n2o4;
    const m = kcMemo(r, sim.stretch.state, sim.target);
    expect(m.initial).toEqual(sim.stretch.state.n);
    // Adding NO₂ favours the reverse reaction: NO₂ is used up.
    expect(m.change[1]).toBeLessThan(0);
    expect(m.change[0]).toBeGreaterThan(0);
    expect(m.kc / kc(r, 25)).toBeCloseTo(1, 8);
  });

  it("writes the expression without the water", () => {
    const memo = (id: keyof typeof REACTIONS) => {
      const r = REACTIONS[id];
      const start = { n: r.start.n, V: r.start.V, T: r.start.T, catalyst: false };
      return kcMemo(r, start, equilibrium(r, start.n, start.V, start.T));
    };
    expect(expressionText(memo("n2o4"))).toBe("K_c = [NO₂]² / [N₂O₄]");
    expect(expressionText(memo("hi"))).toBe("K_c = [HI]² / ([H₂][I₂])");
    expect(expressionText(memo("haber"))).toBe("K_c = [NH₃]² / ([N₂][H₂]³)");
    expect(expressionText(memo("cobalt"))).toBe("K_c = [CoCl₄²⁻] / ([Co(H₂O)₆²⁺][Cl⁻]⁴)");
    expect(substitutionText(memo("n2o4"))).toBe("(0,0204)² / (0,0898)");
  });

  it("writes its numbers to three significant figures, with the change's sign", () => {
    expect(memoNumber(0.020392)).toBe("0,0204");
    expect(memoNumber(0.0101, true)).toBe("+0,0101");
    expect(memoNumber(-0.0101, true)).toBe("−0,0101");
    expect(memoNumber(0, true)).toBe("0");
    expect(memoNumber(4.63e-3)).toBe("0,00463");
    expect(memoNumber(0.006, true)).toBe("+0,006");
    expect(memoNumber(4.63e-5)).toBe("4,63 × 10⁻⁵");
  });
});
