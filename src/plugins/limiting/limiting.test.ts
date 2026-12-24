import { describe, expect, it } from "vitest";
import { REACTIONS, ROWING, YIELD_TOO_BIG, drawnFor, equationText, memo, molarMass, percentYield, react, reactionById } from "./limiting";

const water = reactionById("water");

describe("molar masses, from the data sheet", () => {
  it("adds up the atoms", () => {
    expect(molarMass("H2O")).toBe(18);
    expect(molarMass("NH3")).toBe(17);
    expect(molarMass("HCl")).toBe(36.5);
    expect(molarMass("MgCl2")).toBe(95.3);
    expect(molarMass("AgNO3")).toBe(170);
    expect(molarMass("AgCl")).toBe(143.5);
    expect(molarMass("NaNO3")).toBe(85);
  });

  it("every equation balances", () => {
    for (const r of REACTIONS) {
      const count = (side: typeof r.reactants) => {
        const atoms: Record<string, number> = {};
        for (const t of side) {
          // Atoms from the formula's species data, via the molar mass check above.
          for (const [el, n] of Object.entries(SPECIES_ATOMS(t.species))) atoms[el] = (atoms[el] ?? 0) + n * t.coef;
        }
        return atoms;
      };
      expect(count(r.products)).toEqual(count(r.reactants));
    }
  });

  it("writes the equation with states", () => {
    expect(equationText(water)).toBe("2H_2(g) + O_2(g) → 2H_2O(l)");
  });
});

import { SPECIES } from "./limiting";
function SPECIES_ATOMS(id: string): Record<string, number> {
  return SPECIES[id].atoms;
}

describe("Mg and Zn as on the data sheet", () => {
  it("uses 24,3 and 65,4", () => {
    expect([molarMass("Mg"), molarMass("Zn"), molarMass("MgCl2"), molarMass("ZnCl2")]).toEqual([24.3, 65.4, 95.3, 136.4]);
  });

  it("makes Mg the limiting reactant for 12 g with 36,2 g of HCl", () => {
    const o = react(reactionById("magnesium"), [12 / molarMass("Mg"), 36.2 / molarMass("HCl")]);
    expect(o.limiting).toEqual([0]);
  });
});

describe("the working multiplies out", () => {
  const number = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
  /** One unit of the last printed figure (a trailing zero left off: two decimals, or three below 0,1). */
  const unit = (printed: string, least = Math.abs(number(printed)) < 0.1 ? 3 : 2) => 10 ** -Math.max(least, printed.split(",")[1]?.length ?? 0) * 1.000001;
  const N = "([\\d\\s]+(?:,\\d+)?)";
  const RATIO = `(?:${N}/${N} × )?`;
  const share = (p?: string, q?: string) => (p ? number(p) / number(q!) : 1);
  const LINES: Array<[RegExp, (m: string[]) => [number, string, number?]]> = [
    [new RegExp(`^n\\(\\S+\\) = ${N}/${N} = ${N} mol$`), (m) => [number(m[1]) / number(m[2]), m[3]]],
    [new RegExp(`^${N} mol \\S+ needs ${RATIO}${N} = ${N} mol \\S+\\.$`), (m) => [share(m[2], m[3]) * number(m[4]), m[5]]],
    [new RegExp(`^n\\(\\S+\\) = (?:${N}/${N} × )?n\\(\\S+\\)(?: = ${N}/${N} × ${N})? = ${N} mol$`), (m) => [m[5] ? share(m[3], m[4]) * number(m[5]) : number(m[6]), m[6]]],
    [new RegExp(`^m\\(\\S+\\)(?: = nM| left) = ${N} × ${N} = ${N} g$`), (m) => [number(m[1]) * number(m[2]), m[3]]],
    [new RegExp(`^n\\(\\S+\\) used = ${N} mol; left = ${N} − ${N} = ${N} mol$`), (m) => [number(m[2]) - number(m[3]), m[4]]],
    [new RegExp(`^% yield = actual/theoretical × 100 = ${N}/${N} × 100 = ${N} %$`), (m) => [(number(m[1]) / number(m[2])) * 100, m[3], 1]],
  ];
  const wrong = (lines: string[]) =>
    lines.flatMap((line) => {
      for (const [pattern, work] of LINES) {
        const m = pattern.exec(line);
        if (!m) continue;
        const [got, printed, least] = work(m);
        return Math.abs(got - number(printed)) <= unit(printed, least) ? [] : [`${line}  (works out to ${got})`];
      }
      return /[=] /.test(line) && !line.includes(" : ") ? [`not read: ${line}`] : [];
    });

  it("on every printed line, for all reactions and 2 800 random amounts", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const bad: string[] = [];
    for (let i = 0; i < 2800; i++) {
      const r = REACTIONS[i % REACTIONS.length];
      const grams = i % 2 === 0;
      // Grams to one decimal as typed, or moles to two; some of them small.
      const most = i % 5 === 0 ? 0.3 : 10;
      const amounts = r.reactants.map((t) => (grams ? Math.round(random() * most * 100) / 10 / molarMass(t.species) : Math.round(random() * most * 100) / 100));
      const actual = i % 3 === 0 ? Math.round(random() * 100) / 10 : null;
      bad.push(...wrong(memo(r, grams ? "grams" : "moles", amounts, actual).flatMap((s) => s.lines)).map((w) => `${r.id} ${amounts.join(" ")}: ${w}`));
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("shows the moles with the figures the next step needs, and no more", () => {
    const zinc = memo(reactionById("zinc"), "grams", [13 / molarMass("Zn"), 10 / molarMass("HCl")], null).flatMap((s) => s.lines);
    expect(zinc).toContain("m(ZnCl_2) = nM = 0,137 × 136,4 = 18,68 g");
    const short = memo(water, "grams", [0.5, 3], null).flatMap((s) => s.lines);
    expect(short).toContain("n(H_2) = 1/2 = 0,5 mol");
    expect(short).toContain("m(H_2O) = nM = 0,5 × 18 = 9 g");
  });
});

describe("what reacts", () => {
  it("finds the limiting reactant, the product and the excess (moles)", () => {
    // 4 mol H₂ needs 2 mol O₂; 3 mol O₂ is more than enough.
    const o = react(water, [4, 3]);
    expect(o.limiting).toEqual([0]);
    expect(o.extent).toBe(2);
    expect(o.made).toEqual([4]);
    expect(o.left).toEqual([0, 1]);
    expect(o.exact).toBe(false);
  });

  it("the other way round", () => {
    const o = react(reactionById("magnesium"), [0.5, 0.8]);
    // 0,5 mol Mg needs 1,0 mol HCl: only 0,8, so HCl is limiting.
    expect(o.limiting).toEqual([1]);
    expect(o.extent).toBeCloseTo(0.4, 9);
    expect(o.made[0]).toBeCloseTo(0.4, 9);
    expect(o.left[0]).toBeCloseTo(0.1, 9);
    expect(o.left[1]).toBe(0);
  });

  it("exact amounts leave nothing over", () => {
    const o = react(reactionById("ammonia"), [1.5, 4.5]);
    expect(o.exact).toBe(true);
    expect(o.limiting).toEqual([0, 1]);
    expect(o.made[0]).toBeCloseTo(3, 9);
  });

  it("only whole sets of particles react", () => {
    // 7 H₂ and 5 O₂: 3 sets of (2 H₂ + 1 O₂), so 1 H₂ and 2 O₂ are left.
    const o = react(water, [7, 5], true);
    expect(o.extent).toBe(3);
    expect(o.limiting).toEqual([0]);
    expect(o.left).toEqual([1, 2]);
    expect(o.made).toEqual([6]);
  });

  it("the rowing recipe: oars run out first", () => {
    // 4 boats, 7 rowers and 12 oars: 4, 3,5 and 3 crews' worth, so 3 crews.
    const o = react(ROWING, [4, 7, 12], true);
    expect(o.extent).toBe(3);
    expect(o.limiting).toEqual([2]);
    expect(o.left).toEqual([1, 1, 0]);
    expect(o.made).toEqual([3]);
  });

  it("percentage yield", () => {
    expect(percentYield(30, 36)).toBeCloseTo(83.33, 2);
    expect(percentYield(30, 0)).toBeNull();
  });
});

describe("the picture's scale", () => {
  it("keeps the equation's ratio, with the limiting reactant drawn used up", () => {
    const r = reactionById("silver");
    const o = react(r, [0.1, 0.06]);
    const d = drawnFor(r, o);
    expect(d.left[1]).toBe(0);
    expect(d.before[1]).toBe(d.sets);
    expect(Math.max(...d.before, ...d.after)).toBeLessThanOrEqual(14);
    expect(d.unit).toBe(0.01);
  });
});

describe("the working", () => {
  it("shows n = m/M, the ratio, the limiting reactant, the product, the excess and the % yield", () => {
    // 8 g H₂ (4 mol) and 96 g O₂ (3 mol).
    const steps = memo(water, "grams", [4, 3], 54);
    const all = steps.flatMap((s) => [s.head, ...s.lines]).join("\n");
    expect(all).toContain("n(H_2) = 8/2 = 4 mol");
    expect(all).toContain("n(O_2) = 96/32 = 3 mol");
    expect(all).toContain("H_2 : O_2 = 2 : 1");
    expect(all).toContain("4 mol H_2 needs 1/2 × 4 = 2 mol O_2.");
    expect(all).toContain("H_2 is the limiting reactant; O_2 is in excess.");
    expect(all).toContain("n(H_2O) = n(H_2) = 4 mol");
    expect(all).toContain("m(H_2O) = nM = 4 × 18 = 72 g");
    expect(all).toContain("left = 3 − 2 = 1 mol");
    expect(all).toContain("% yield = actual/theoretical × 100 = 54/72 × 100 = 75 %");
  });

  it("counts whole sets for particles", () => {
    const all = memo(water, "particles", [7, 5], null).flatMap((s) => [s.head, ...s.lines]).join("\n");
    expect(all).toContain("7 H_2 particles ÷ 2 = 3,5 sets");
    expect(all).toContain("only 3 sets react");
  });

  it("the rowing recipe in words", () => {
    const all = memo(ROWING, "particles", [4, 7, 12], null).flatMap((s) => [s.head, ...s.lines]).join("\n");
    expect(all).toContain("1 crewed double needs 1 boat, 2 rowers and 4 oars.");
    expect(all).toContain("The fewest sets: the oars, so only 3 crews.");
  });
});

describe("the wording of the equation and the yield", () => {
  it("writes the salt made from its elements as a solid, and dissolved salt as (aq)", () => {
    expect(equationText(reactionById("salt"))).toBe("2Na(s) + Cl_2(g) → 2NaCl(s)");
    expect(equationText(reactionById("silver"))).toContain("NaCl(aq)");
  });
  it("writes the Haber process as an equilibrium, and only that", () => {
    expect(REACTIONS.filter((r) => equationText(r).includes("⇌")).map((r) => r.id)).toEqual(["ammonia"]);
  });
  it("says to check the reading when the yield is over 100 %", () => {
    const lines = (actual: number) => memo(water, "moles", [2, 1], actual).flatMap((s) => s.lines);
    expect(lines(37)).toContain(YIELD_TOO_BIG);
    expect(lines(36)).not.toContain(YIELD_TOO_BIG);
  });
  it("has nothing to work out when there is none of any reactant", () => {
    expect(memo(water, "moles", [0, 0], null).map((s) => s.head)).toEqual(["Nothing to react"]);
    expect(memo(water, "moles", [0, 1], null).length).toBeGreaterThan(1);
  });
});
