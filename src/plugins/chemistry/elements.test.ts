import { describe, expect, it } from "vitest";
import {
  CATEGORY_COLOURS,
  CATEGORY_NAMES,
  ELEMENTS,
  SIMPLIFIED_EXTRAS,
  elementBySymbol,
  elementByZ,
  enOnSheet,
  gridPosition,
  inSimplifiedTable,
  massInBrackets,
  massOnSheet,
  metalCharacter,
  simplifiedPosition,
} from "./elements";
import { molarMass } from "./bonds";
import { MOLAR_MASS } from "../electrolytic-cell/electrolysis";
import { ATOMIC_MASS } from "../limiting/limiting";

describe("the element table", () => {
  it("has all 118 elements in order, with unique symbols and names", () => {
    expect(ELEMENTS.length).toBe(118);
    ELEMENTS.forEach((e, i) => expect(e.z).toBe(i + 1));
    expect(new Set(ELEMENTS.map((e) => e.symbol)).size).toBe(118);
    expect(new Set(ELEMENTS.map((e) => e.name)).size).toBe(118);
    expect(elementByZ(26).symbol).toBe("Fe");
    expect(elementBySymbol("Cu")?.name).toBe("Copper");
  });

  it("carries the data sheet's masses and electronegativities", () => {
    expect(elementBySymbol("Cl")?.mass).toBe(35.5);
    expect(elementBySymbol("Cu")?.mass).toBe(63.5);
    expect(elementBySymbol("K")?.mass).toBe(39);
    expect(elementBySymbol("F")?.en).toBe(4.0);
    expect(elementBySymbol("Cs")?.en).toBe(0.7);
    expect(elementBySymbol("Ne")?.en).toBeUndefined();
    // South African spelling.
    expect(elementBySymbol("Al")?.name).toBe("Aluminium");
    expect(elementBySymbol("S")?.name).toBe("Sulfur");
    expect(elementBySymbol("Cs")?.name).toBe("Caesium");
  });

  it("has the relative atomic masses of the IEB's data sheet (November 2025)", () => {
    const sheet: Record<string, number> = {
      H: 1, He: 4, Li: 7, Be: 9, B: 10.8, C: 12, N: 14, O: 16, F: 19, Ne: 20, Na: 23, Mg: 24.3, Al: 27, Si: 28, P: 31, S: 32, Cl: 35.5, Ar: 40,
      K: 39, Ca: 40, Sc: 45, Ti: 48, V: 51, Cr: 52, Mn: 55, Fe: 56, Co: 59, Ni: 59, Cu: 63.5, Zn: 65.4, Ga: 70, Ge: 72.6, As: 75, Se: 79, Br: 80, Kr: 84,
      Rb: 85.5, Sr: 88, Y: 89, Zr: 91, Nb: 93, Mo: 96, Tc: 99, Ru: 101, Rh: 103, Pd: 106, Ag: 108, Cd: 112, In: 115, Sn: 119, Sb: 121, Te: 128, I: 127, Xe: 131,
      Cs: 133, Ba: 137.3, Hf: 178.5, Ta: 181, W: 184, Re: 186, Os: 190, Ir: 192, Pt: 195, Au: 197, Hg: 200.6, Tl: 204.4, Pb: 207, Bi: 209,
    };
    expect(Object.keys(sheet).length).toBe(68);
    for (const [symbol, mass] of Object.entries(sheet)) {
      expect(elementBySymbol(symbol)?.mass, symbol).toBe(mass);
      expect(massInBrackets(elementBySymbol(symbol)!), symbol).toBe(false);
    }
    // And knows which masses aren't on it.
    expect(ELEMENTS.filter(massOnSheet).map((e) => e.symbol)).toEqual(ELEMENTS.filter((e) => e.symbol in sheet).map((e) => e.symbol));
  });

  it("knows that the IEB's data sheet has no electronegativity from caesium on", () => {
    const [on, off] = [ELEMENTS.filter(enOnSheet), ELEMENTS.filter((e) => e.en !== undefined && !enOnSheet(e))];
    expect(on.length).toBe(49);
    expect([on[0].symbol, on[48].symbol]).toEqual(["H", "I"]);
    expect([off[0].symbol, off[off.length - 1].symbol]).toEqual(["Cs", "No"]);
    expect(enOnSheet(elementBySymbol("Ne")!)).toBe(false);
  });

  it("agrees with the masses in Limiting Reactants and Electrolytic Cells", () => {
    for (const [symbol, mass] of Object.entries(ATOMIC_MASS)) expect(mass, symbol).toBe(elementBySymbol(symbol)?.mass);
    for (const [formula, mass] of Object.entries(MOLAR_MASS)) expect(mass, formula).toBe(molarMass(formula));
  });

  it("brackets the mass of the elements without a stable isotope, but not Tc, Th, Pa or U", () => {
    expect(massInBrackets(elementBySymbol("Tc")!)).toBe(false);
    expect(massInBrackets(elementBySymbol("Rn")!)).toBe(true);
    expect(massInBrackets(elementBySymbol("U")!)).toBe(false);
    expect(massInBrackets(elementBySymbol("Pb")!)).toBe(false);
  });

  it("puts every element in its own cell of the grid", () => {
    const seen = new Set<string>();
    for (const e of ELEMENTS) {
      const { column, row } = gridPosition(e);
      expect(column).toBeGreaterThanOrEqual(1);
      expect(column).toBeLessThanOrEqual(18);
      expect([1, 2, 3, 4, 5, 6, 7, 9, 10]).toContain(row);
      const key = `${column},${row}`;
      expect(seen.has(key), `${e.symbol} shares a cell`).toBe(false);
      seen.add(key);
    }
    expect(gridPosition(elementBySymbol("H")!)).toEqual({ column: 1, row: 1 });
    expect(gridPosition(elementBySymbol("He")!)).toEqual({ column: 18, row: 1 });
    expect(gridPosition(elementBySymbol("La")!)).toEqual({ column: 4, row: 9 });
    expect(gridPosition(elementBySymbol("Lu")!)).toEqual({ column: 18, row: 9 });
    expect(gridPosition(elementBySymbol("U")!)).toEqual({ column: 7, row: 10 });
  });

  it("lays the simplified table out compactly: first 20 in place, the extras in order below", () => {
    expect(simplifiedPosition(elementBySymbol("H")!)).toEqual({ column: 1, row: 1 });
    expect(simplifiedPosition(elementBySymbol("He")!)).toEqual({ column: 9, row: 1 });
    expect(simplifiedPosition(elementBySymbol("B")!)).toEqual({ column: 4, row: 2 });
    expect(simplifiedPosition(elementBySymbol("Ca")!)).toEqual({ column: 2, row: 4 });
    expect(simplifiedPosition(elementBySymbol("Cr")!)).toEqual({ column: 1, row: 6 });
    expect(simplifiedPosition(elementBySymbol("Kr")!)).toEqual({ column: 1, row: 7 });
    expect(simplifiedPosition(elementBySymbol("U")!)).toEqual({ column: 5, row: 8 });
    expect(simplifiedPosition(elementBySymbol("Sc")!)).toBeNull();
    const extras = SIMPLIFIED_EXTRAS.map((s) => elementBySymbol(s)!.z);
    for (let i = 1; i < extras.length; i++) expect(extras[i]).toBeGreaterThan(extras[i - 1]);
    const cells = new Set(ELEMENTS.filter(inSimplifiedTable).map((e) => JSON.stringify(simplifiedPosition(e))));
    expect(cells.size).toBe(40);
  });

  it("sorts the categories as the legend expects", () => {
    const count = (c: string) => ELEMENTS.filter((e) => e.category === c).length;
    expect(count("alkali")).toBe(6);
    expect(count("alkaline")).toBe(6);
    expect(count("halogen")).toBe(6);
    expect(count("noble")).toBe(7);
    expect(count("lanthanide")).toBe(15);
    expect(count("actinide")).toBe(15);
    expect(count("metalloid")).toBe(6);
    for (const c of Object.keys(CATEGORY_NAMES)) expect(CATEGORY_COLOURS[c as keyof typeof CATEGORY_COLOURS]).toMatch(/^#/);
    expect(metalCharacter(elementBySymbol("Si")!)).toBe("metalloid");
    expect(metalCharacter(elementBySymbol("Cl")!)).toBe("non-metal");
    expect(metalCharacter(elementBySymbol("Al")!)).toBe("metal");
    expect(metalCharacter(elementBySymbol("H")!)).toBe("non-metal");
  });

  it("marks the diatomic, ferromagnetic and radioactive elements", () => {
    expect(ELEMENTS.filter((e) => e.diatomic).map((e) => e.symbol)).toEqual(["H", "N", "O", "F", "Cl", "Br", "I"]);
    expect(ELEMENTS.filter((e) => e.ferromagnetic).map((e) => e.symbol)).toEqual(["Fe", "Co", "Ni", "Gd"]);
    expect(elementBySymbol("Tc")?.radioactive).toBe(true);
    expect(elementBySymbol("Pb")?.radioactive).toBeUndefined();
    expect(elementBySymbol("Br")?.state).toBe("liquid");
    expect(elementBySymbol("Hg")?.state).toBe("liquid");
    expect(ELEMENTS.filter((e) => e.state === "gas").length).toBe(11);
  });

  it("gives the first 20 and the extras their full detail", () => {
    const simplified = ELEMENTS.filter(inSimplifiedTable);
    expect(simplified.length).toBe(20 + SIMPLIFIED_EXTRAS.length);
    for (const e of ELEMENTS) {
      if (e.z <= 56 || SIMPLIFIED_EXTRAS.includes(e.symbol)) {
        expect(e.detail, `${e.symbol} has no detail`).toBeDefined();
        const d = e.detail!;
        expect(d.ionisation.length).toBeGreaterThanOrEqual(Math.min(3, e.z));
        for (let i = 1; i < d.ionisation.length; i++) expect(d.ionisation[i]).toBeGreaterThan(d.ionisation[i - 1]);
        if (d.melting !== null && d.boiling !== null) expect(d.boiling).toBeGreaterThan(d.melting);
        expect(d.oxidation.length).toBeGreaterThan(0);
        expect(d.notes.length).toBeGreaterThan(20);
      }
    }
    // A few landmarks a teacher would spot at once.
    expect(elementBySymbol("H")?.detail?.ionisation[0]).toBe(1312);
    expect(elementBySymbol("Na")?.detail?.ionisation).toEqual([496, 4562, 6910]);
    expect(elementBySymbol("Fe")?.detail?.melting).toBe(1538);
    expect(elementBySymbol("Hg")?.detail?.melting).toBe(-39);
  });
});
