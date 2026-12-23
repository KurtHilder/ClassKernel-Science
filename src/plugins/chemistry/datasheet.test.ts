import { describe, expect, it } from "vitest";
import { CONSTANTS, FORMULAE, REDUCTION_POTENTIALS, cellFromTable, halfReactionById } from "./datasheet";
import { COUPLES } from "../electrolytic-cell/electrolysis";
import { HALF_CELLS } from "../galvanic-cell/cell";

describe("the data sheet", () => {
  it("lists the reduction potentials in decreasing order, with unique ids", () => {
    expect(new Set(REDUCTION_POTENTIALS.map((r) => r.id)).size).toBe(REDUCTION_POTENTIALS.length);
    for (let i = 1; i < REDUCTION_POTENTIALS.length; i++) expect(REDUCTION_POTENTIALS[i].E).toBeLessThanOrEqual(REDUCTION_POTENTIALS[i - 1].E);
    expect(halfReactionById("h").E).toBe(0);
    expect(halfReactionById("f2").E).toBe(2.87);
    expect(halfReactionById("li").E).toBe(-3.05);
  });

  it("agrees with the galvanic cell tool's table where they overlap", () => {
    const byId: Record<string, string> = { zn: "zn", cu: "cu2", ag: "ag", mg: "mg", al: "al", fe: "fe", ni: "ni", sn: "sn", pb: "pb", h: "h", fe3: "fe3" };
    for (const cell of HALF_CELLS) {
      const sheet = halfReactionById(byId[cell.id]);
      expect(sheet.E, cell.label).toBeCloseTo(cell.E0, 10);
      expect(sheet.electrons, cell.label).toBe(cell.n);
    }
  });

  it("agrees with the electrolytic cell tool's table where they overlap", () => {
    const byId: Record<string, string> = { "H2O-ox": "o2-acid", "H2O-red": "h2o", Cu: "cu2" };
    // The data sheet's page has no row for gold.
    for (const couple of Object.values(COUPLES).filter((c) => c.id !== "Au"))
      expect(halfReactionById(byId[couple.id] ?? couple.id.toLowerCase()).E, couple.id).toBeCloseTo(couple.E0, 10);
  });

  it("has the E° of the IEB's data sheet (November 2025) for every couple they share", () => {
    const sheet: Record<string, number> = {
      li: -3.05, k: -2.93, cs: -2.92, ba: -2.9, sr: -2.89, ca: -2.87, na: -2.71, mg: -2.37, al: -1.66, mn: -1.18, h2o: -0.83,
      zn: -0.76, cr: -0.74, fe: -0.44, cd: -0.4, co: -0.28, ni: -0.25, sn: -0.14, pb: -0.13, "fe3-fe": -0.04, h: 0, "s-h2s": 0.14,
      sn4: 0.15, "so4-so2": 0.17, cu2: 0.34, "o2-oh": 0.4, "so2-s": 0.45, i2: 0.54, "o2-h2o2": 0.68, fe3: 0.77, hg: 0.79,
      "no3-no2": 0.8, ag: 0.8, "no3-no": 0.96, br2: 1.09, mno2: 1.21, "o2-acid": 1.23, cr2o7: 1.33, cl2: 1.36, mno4: 1.51,
      h2o2: 1.77, f2: 2.87,
    };
    const here = Object.fromEntries(REDUCTION_POTENTIALS.map((r) => [r.id, r.E]));
    // These six rows aren't on the IEB's sheet.
    const extra = ["co3", "pt", "cu1", "cu2-cu1", "cr3-cr2", "cr2"];
    expect(Object.keys(here).sort()).toEqual([...Object.keys(sheet), ...extra].sort());
    for (const id of Object.keys(sheet)) expect(here[id], id).toBe(sheet[id]);
  });

  it("makes a cell from two rows", () => {
    const cell = cellFromTable(halfReactionById("zn"), halfReactionById("cu2"));
    expect(cell.cathode.id).toBe("cu2");
    expect(cell.E0cell).toBeCloseTo(1.1, 10);
    expect(cell.oxidationText).toBe("Zn → Zn²⁺ + 2e⁻");
    expect(cell.reductionText).toBe("Cu²⁺ + 2e⁻ → Cu");
    expect(cell.agents).toBe("Cu²⁺ is the stronger oxidising agent; Zn is the stronger reducing agent.");
    const alAg = cellFromTable(halfReactionById("ag"), halfReactionById("al"));
    expect(alAg.cathodeTimes).toBe(3);
    expect(alAg.anodeTimes).toBe(1);
    expect(alAg.reductionText).toBe("3 × (Ag⁺ + e⁻ → Ag)");
    expect(alAg.E0cell).toBeCloseTo(2.46, 10);
    const perm = cellFromTable(halfReactionById("fe3"), halfReactionById("mno4"));
    expect(perm.cathode.id).toBe("mno4");
    expect(perm.anodeTimes).toBe(5);
    expect(perm.agents).toMatch(/^MnO₄⁻ \+ 8H⁺ is the stronger oxidising agent; Fe²⁺/);
  });

  it("has the constants of the IEB's data sheets (November 2025)", () => {
    const sheet: Record<string, string> = {
      g: "9,8", G: "6,7 × 10⁻¹¹", c: "3,0 × 10⁸", h: "6,6 × 10⁻³⁴", k: "9,0 × 10⁹", e: "1,6 × 10⁻¹⁹", "mₑ": "9,1 × 10⁻³¹",
      "Nₐ": "6,02 × 10²³", "pᶿ": "1,01 × 10⁵", "Vₘ": "22,4", "Tᶿ": "273", F: "96 500",
    };
    const here = Object.fromEntries(CONSTANTS.map((c) => [c.symbol, c.value]));
    for (const [symbol, value] of Object.entries(sheet)) expect(here[symbol], symbol).toBe(value);
    // The Earth's mass and radius and R aren't on the IEB's sheets; Kw stands among its formulae.
    expect(Object.keys(here).filter((s) => !(s in sheet)).sort()).toEqual(["Kw", "M", "R", "Rₑ"]);
    expect(CONSTANTS.filter((c) => c.offSheet).map((c) => c.symbol)).toEqual(["M", "Rₑ", "R"]);
  });

  it("marks the formulae that aren't on the IEB's data sheets (November 2025)", () => {
    // Paper II, Table 2: n = m/M, n = N/N_A, n = V/V_m, c = n/V, Kw, the titration's ratio, E°cell, q = It and q = nF.
    expect(FORMULAE.filter((f) => !f.offSheet).map((f) => f.formula.split(" ")[0])).toEqual(["n", "n", "n", "c", "cₐVₐ", "Kw", "E°cell", "q", "q"]);
    expect(FORMULAE.filter((f) => f.offSheet).map((f) => f.formula.split(" ")[0])).toEqual(["pH", "Kc", "ΔH", "ΔH", "pV", "rate"]);
  });

  it("has the constants and formulae a paper needs", () => {
    expect(CONSTANTS.find((c) => c.symbol === "R")?.value).toBe("8,31");
    expect(CONSTANTS.find((c) => c.symbol === "Vₘ")?.value).toBe("22,4");
    expect(FORMULAE.some((f) => f.formula.startsWith("pH"))).toBe(true);
    expect(FORMULAE.some((f) => f.formula.startsWith("E°cell"))).toBe(true);
  });
});
