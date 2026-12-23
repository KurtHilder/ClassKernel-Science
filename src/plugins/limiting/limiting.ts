// Limiting reactants: which reactant runs out first, how much product forms,
// how much of the other is left, and the percentage yield. Pure, so it can be
// tested and the memo's working checked against hand-worked examples.
//
// The relative atomic masses are those printed on the IEB data sheet (Mg 24,3,
// Cl 35,5, Zn 65,4, the rest whole numbers), so the working matches what learners use in tests.
//
// The warm-up uses the same arithmetic with rowing parts: a crewed double
// scull needs 1 boat, 2 rowers and 4 oars, just as a balanced equation says
// how many of each particle react.

import { formatNumber } from "../numbers";

export type Mode = "particles" | "moles" | "grams";

/** Relative atomic masses, as on the IEB data sheet (g·mol⁻¹). */
export const ATOMIC_MASS: Record<string, number> = {
  H: 1,
  C: 12,
  N: 14,
  O: 16,
  Na: 23,
  Mg: 24.3,
  Cl: 35.5,
  Zn: 65.4,
  Ag: 108,
};

export interface Species {
  id: string;
  /** Written with subscripts as H_2O (shared Sub / richText). */
  formula: string;
  /** Its state in this reaction: (g), (aq), (s) or (l). */
  state: string;
  /** Atoms in one particle (a molecule or a formula unit). */
  atoms: Record<string, number>;
  /** A rowing part: drawn as itself, with no molar mass. */
  part?: boolean;
  /** The part's name, for the warm-up ("boat", "rower"…). */
  name?: string;
}

export const SPECIES: Record<string, Species> = {
  H2: { id: "H2", formula: "H_2", state: "(g)", atoms: { H: 2 } },
  O2: { id: "O2", formula: "O_2", state: "(g)", atoms: { O: 2 } },
  H2O: { id: "H2O", formula: "H_2O", state: "(l)", atoms: { H: 2, O: 1 } },
  N2: { id: "N2", formula: "N_2", state: "(g)", atoms: { N: 2 } },
  NH3: { id: "NH3", formula: "NH_3", state: "(g)", atoms: { N: 1, H: 3 } },
  CH4: { id: "CH4", formula: "CH_4", state: "(g)", atoms: { C: 1, H: 4 } },
  CO2: { id: "CO2", formula: "CO_2", state: "(g)", atoms: { C: 1, O: 2 } },
  Mg: { id: "Mg", formula: "Mg", state: "(s)", atoms: { Mg: 1 } },
  Zn: { id: "Zn", formula: "Zn", state: "(s)", atoms: { Zn: 1 } },
  HCl: { id: "HCl", formula: "HCl", state: "(aq)", atoms: { H: 1, Cl: 1 } },
  MgCl2: { id: "MgCl2", formula: "MgCl_2", state: "(aq)", atoms: { Mg: 1, Cl: 2 } },
  ZnCl2: { id: "ZnCl2", formula: "ZnCl_2", state: "(aq)", atoms: { Zn: 1, Cl: 2 } },
  AgNO3: { id: "AgNO3", formula: "AgNO_3", state: "(aq)", atoms: { Ag: 1, N: 1, O: 3 } },
  NaCl: { id: "NaCl", formula: "NaCl", state: "(aq)", atoms: { Na: 1, Cl: 1 } },
  AgCl: { id: "AgCl", formula: "AgCl", state: "(s)", atoms: { Ag: 1, Cl: 1 } },
  NaNO3: { id: "NaNO3", formula: "NaNO_3", state: "(aq)", atoms: { Na: 1, N: 1, O: 3 } },
  Na: { id: "Na", formula: "Na", state: "(s)", atoms: { Na: 1 } },
  Cl2: { id: "Cl2", formula: "Cl_2", state: "(g)", atoms: { Cl: 2 } },
  // The warm-up's parts.
  boat: { id: "boat", formula: "boats", name: "boat", state: "", atoms: {}, part: true },
  rower: { id: "rower", formula: "rowers", name: "rower", state: "", atoms: {}, part: true },
  oar: { id: "oar", formula: "oars", name: "oar", state: "", atoms: {}, part: true },
  crew: { id: "crew", formula: "crewed doubles", name: "crewed double", state: "", atoms: {}, part: true },
};

export interface Term {
  species: string;
  coef: number;
  /** Its state here, where it isn't the species' usual one: NaCl made from its elements is a solid. */
  state?: string;
}

export interface Reaction {
  id: string;
  group: string;
  reactants: Term[];
  products: Term[];
  /** The product whose actual yield is measured (collected, weighed). */
  yieldOf: string;
  /** An equilibrium, written with ⇌. */
  reversible?: boolean;
  /** Starting amounts: particles, then moles. */
  start: { particles: number[]; moles: number[] };
}

export const ROWING: Reaction = {
  id: "rowing",
  group: "Warm-up",
  reactants: [
    { species: "boat", coef: 1 },
    { species: "rower", coef: 2 },
    { species: "oar", coef: 4 },
  ],
  products: [{ species: "crew", coef: 1 }],
  yieldOf: "crew",
  start: { particles: [4, 7, 12], moles: [4, 7, 12] },
};

export const REACTIONS: Reaction[] = [
  {
    id: "water",
    group: "Simple gases",
    reactants: [
      { species: "H2", coef: 2 },
      { species: "O2", coef: 1 },
    ],
    products: [{ species: "H2O", coef: 2 }],
    yieldOf: "H2O",
    start: { particles: [6, 5], moles: [4, 3] },
  },
  {
    id: "ammonia",
    group: "Simple gases",
    reactants: [
      { species: "N2", coef: 1 },
      { species: "H2", coef: 3 },
    ],
    products: [{ species: "NH3", coef: 2 }],
    yieldOf: "NH3",
    reversible: true,
    start: { particles: [4, 9], moles: [2, 4.5] },
  },
  {
    id: "methane",
    group: "Simple gases",
    reactants: [
      { species: "CH4", coef: 1 },
      { species: "O2", coef: 2 },
    ],
    products: [
      { species: "CO2", coef: 1 },
      { species: "H2O", coef: 2 },
    ],
    yieldOf: "CO2",
    start: { particles: [4, 6], moles: [1, 1.5] },
  },
  {
    id: "magnesium",
    group: "Metals and acids",
    reactants: [
      { species: "Mg", coef: 1 },
      { species: "HCl", coef: 2 },
    ],
    products: [
      { species: "MgCl2", coef: 1 },
      { species: "H2", coef: 1 },
    ],
    yieldOf: "H2",
    start: { particles: [5, 8], moles: [0.5, 0.8] },
  },
  {
    id: "zinc",
    group: "Metals and acids",
    reactants: [
      { species: "Zn", coef: 1 },
      { species: "HCl", coef: 2 },
    ],
    products: [
      { species: "ZnCl2", coef: 1 },
      { species: "H2", coef: 1 },
    ],
    yieldOf: "H2",
    start: { particles: [3, 8], moles: [0.2, 0.5] },
  },
  {
    id: "silver",
    group: "Precipitation and salts",
    reactants: [
      { species: "AgNO3", coef: 1 },
      { species: "NaCl", coef: 1 },
    ],
    products: [
      { species: "AgCl", coef: 1 },
      { species: "NaNO3", coef: 1 },
    ],
    yieldOf: "AgCl",
    start: { particles: [7, 4], moles: [0.1, 0.06] },
  },
  {
    id: "salt",
    group: "Precipitation and salts",
    reactants: [
      { species: "Na", coef: 2 },
      { species: "Cl2", coef: 1 },
    ],
    products: [{ species: "NaCl", coef: 2, state: "(s)" }],
    yieldOf: "NaCl",
    start: { particles: [8, 3], moles: [1, 0.4] },
  },
];

export function reactionById(id: string): Reaction {
  return (id === "rowing" ? ROWING : REACTIONS.find((r) => r.id === id)) ?? REACTIONS[0];
}

/** Molar mass, g·mol⁻¹, from the data sheet's relative atomic masses. */
export function molarMass(id: string): number {
  return Object.entries(SPECIES[id].atoms).reduce((m, [el, n]) => m + ATOMIC_MASS[el] * n, 0);
}

/** The equation, written with subscripts: "2H_2(g) + O_2(g) → 2H_2O(l)". */
export function equationText(r: Reaction, states = true): string {
  const side = (ts: Term[]) => ts.map((t) => `${t.coef > 1 ? t.coef : ""}${SPECIES[t.species].formula}${states ? t.state ?? SPECIES[t.species].state : ""}`).join(" + ");
  return `${side(r.reactants)} ${r.reversible ? "⇌" : "→"} ${side(r.products)}`;
}

export interface Outcome {
  /** How many times the equation happens (moles of "reaction", or whole crews/particle sets). */
  extent: number;
  /** Indices of the reactants that run out (more than one when the amounts are exact). */
  limiting: number[];
  /** Each reactant left over, and each product made: the same units as the amounts. */
  left: number[];
  made: number[];
  /** Every reactant is used up: the amounts were exactly in the ratio. */
  exact: boolean;
}

/** Equal, allowing for rounding in typed decimals. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * What reacts. Amounts in moles (or particles, with whole = true: only whole
 * sets of particles can react). The limiting reactant is the one with the least
 * amount for its coefficient.
 */
export function react(r: Reaction, amounts: number[], whole = false): Outcome {
  const shares = r.reactants.map((t, i) => Math.max(0, amounts[i] ?? 0) / t.coef);
  const least = Math.min(...shares);
  const extent = whole ? Math.floor(least + 1e-9) : least;
  // The one with the fewest sets' worth runs out first (even if a part-set of another is left).
  const limiting = shares.map((s, i) => (same(s, least) ? i : -1)).filter((i) => i >= 0);
  const left = r.reactants.map((t, i) => {
    const l = Math.max(0, (amounts[i] ?? 0) - t.coef * extent);
    return same(l, 0) ? 0 : l;
  });
  const made = r.products.map((t) => t.coef * extent);
  return { extent, limiting, left, made, exact: left.every((l) => l === 0) };
}

/** Is there none of any reactant? Then nothing reacts, and nothing "runs out". */
export function nothing(amounts: number[]): boolean {
  return amounts.every((a) => !(a > 0));
}

/** More than the most that can form: a sign that something was measured wrongly. */
export const YIELD_TOO_BIG = "More than 100 % can't be: check your reading (or the product may still be wet or impure).";

/** Does a percentage yield, as it is printed, pass 100 %? */
export function yieldTooBig(pct: number | null): boolean {
  return pct !== null && Math.round(pct * 10) / 10 > 100;
}

/** Percentage yield: the actual mass over the theoretical, × 100. */
export function percentYield(actual: number, theoretical: number): number | null {
  if (!(theoretical > 0) || !(actual >= 0)) return null;
  return (actual / theoretical) * 100;
}

/** "2,5" with the decimal comma, to at most 2 decimals; "0,05" kept to 3. */
export function num(n: number): string {
  return formatNumber(n, Math.abs(n) > 0 && Math.abs(n) < 0.1 ? 3 : 2);
}

// ---------- the picture's scale ----------

const UNITS = [0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];

export interface Drawn {
  /** Moles each drawn particle stands for (1 for particles). */
  unit: number;
  /** Whole sets drawn reacting, and each reactant's drawn leftovers. */
  sets: number;
  left: number[];
  /** Drawn particles of each reactant before, and of each product after. */
  before: number[];
  after: number[];
}

/**
 * How many particles to draw for amounts in moles: each drawn particle stands
 * for a round number of moles, and the drawing keeps the equation's ratio, so
 * the limiting reactant is always drawn used up.
 */
export function drawnFor(r: Reaction, o: Outcome, maxEach = 14): Drawn {
  for (const unit of UNITS) {
    const sets = Math.round(o.extent / unit);
    const left = o.left.map((l) => Math.round(l / unit));
    const before = r.reactants.map((t, i) => t.coef * sets + left[i]);
    const after = r.products.map((t) => t.coef * sets);
    if (Math.max(...before, ...after) <= maxEach) return { unit, sets, left, before, after };
  }
  const unit = UNITS[UNITS.length - 1];
  return { unit, sets: 0, left: o.left.map(() => 0), before: r.reactants.map(() => 0), after: r.products.map(() => 0) };
}

/** For particles: the picture is the amounts themselves. */
export function drawnParticles(amounts: number[], o: Outcome): Drawn {
  return {
    unit: 1,
    sets: o.extent,
    left: o.left.map((l) => Math.round(l)),
    before: amounts.map((a) => Math.round(a)),
    after: o.made.map((m) => Math.round(m)),
  };
}

// ---------- the working ----------

export interface Step {
  head: string;
  lines: string[];
}

const f = (id: string) => SPECIES[id].formula;

/**
 * The worked solution, memo style: moles of each reactant, the mole ratio, which
 * is limiting, the product, the excess left and the percentage yield.
 * `amounts` are moles, or particles in particle mode; `grams` says the moles came
 * from masses (so n = m/M is shown).
 */
export function memo(r: Reaction, mode: Mode, amounts: number[], actual: number | null): Step[] {
  // The fewest decimals at which every line multiplies out to its own printed answer.
  for (let figures = 2; ; figures++) {
    const { steps, holds } = working(r, mode, amounts, actual, figures);
    if (holds || figures >= 12) return steps;
  }
}

function working(r: Reaction, mode: Mode, amounts: number[], actual: number | null, figures: number): { steps: Step[]; holds: boolean } {
  const parts = r.id === "rowing";
  const whole = parts || mode === "particles";
  const o = react(r, amounts, whole);
  if (nothing(amounts)) return { steps: [{ head: "Nothing to react", lines: ["The amount of every reactant is 0."] }], holds: true };
  const [a, b] = r.reactants;
  const unitWord = (id: string, n: number) => (parts ? (n === 1 ? SPECIES[id].name! : `${SPECIES[id].name}s`) : `${f(id)}${n === 1 ? " particle" : " particles"}`);
  const steps: Step[] = [];

  if (whole) {
    steps.push({
      head: parts ? "The recipe" : "The equation",
      lines: [
        parts
          ? `1 crewed double needs ${r.reactants.map((t) => `${t.coef} ${SPECIES[t.species].name}${t.coef > 1 ? "s" : ""}`).join(", ").replace(/, ([^,]*)$/, " and $1")}.`
          : `${equationText(r, false)}: ${r.reactants.map((t) => `${t.coef} ${f(t.species)}`).join(" react with ")}.`,
      ],
    });
    steps.push({
      head: "How many sets?",
      lines: r.reactants.map((t, i) => `${amounts[i]} ${unitWord(t.species, amounts[i])} ÷ ${t.coef} = ${num(amounts[i] / t.coef)}${parts ? " crews' worth" : " sets"}`),
    });
    const lim = o.limiting.map((i) => (parts ? `the ${SPECIES[r.reactants[i].species].name}s` : f(r.reactants[i].species))).join(" and ");
    steps.push({
      head: parts ? "Runs out first" : "Limiting reactant",
      lines: [o.exact ? `Every part is used up: the amounts are exactly in the ratio.` : `The fewest sets: ${lim}, so only ${o.extent} ${parts ? (o.extent === 1 ? "crew" : "crews") : o.extent === 1 ? "set reacts" : "sets react"}.`],
    });
    steps.push({
      head: parts ? "Made" : "Products",
      lines: r.products.map((t, j) => `${o.made[j]} ${parts ? (o.made[j] === 1 ? "crewed double" : "crewed doubles") : unitWord(t.species, o.made[j])}`),
    });
    steps.push({
      head: "Left over",
      lines: r.reactants.map((t, i) => `${o.left[i]} ${unitWord(t.species, o.left[i])}`),
    });
    return { steps, holds: true };
  }

  // A number a later line works with keeps up to `figures` decimals; a final mass keeps those of num().
  const places = (x: number, least = 0) => Math.max(least, Math.abs(x) > 0 && Math.abs(x) < 0.1 ? 3 : 2);
  // Rounded as formatNumber rounds it, so that a half goes the way it is printed.
  const val = (x: number, least = figures) => Math.round(x * 10 ** places(x, least)) / 10 ** places(x, least);
  const n = (x: number) => formatNumber(x, places(x, figures));
  let holds = true;
  /** Does a line's working, done with the numbers printed in it, give its answer to the last figure? */
  const check = (worked: number, answer: number, least = 0) => {
    const printed = val(answer, least);
    const decimals = Math.max(places(answer), String(printed).split(".")[1]?.length ?? 0);
    holds &&= Math.abs(worked - printed) <= 10 ** -decimals * (1 + 1e-6);
  };

  if (mode === "grams") {
    steps.push({
      head: "n = m/M",
      lines: r.reactants.map((t, i) => {
        const M = molarMass(t.species);
        check(val(amounts[i] * M) / M, amounts[i], figures);
        return `n(${f(t.species)}) = ${n(amounts[i] * M)}/${num(M)} = ${n(amounts[i])} mol`;
      }),
    });
  }
  steps.push({
    head: "Mole ratio",
    lines: [`${f(a.species)} : ${f(b.species)} = ${a.coef} : ${b.coef}`],
  });
  // The first reactant's moles need this much of the second.
  const need = (amounts[0] * b.coef) / a.coef;
  const limitingText = o.exact
    ? "Neither is in excess: the amounts are exactly in the ratio."
    : o.limiting.includes(0)
      ? `${f(a.species)} is the limiting reactant; ${f(b.species)} is in excess.`
      : `${f(b.species)} is the limiting reactant; ${f(a.species)} is in excess.`;
  check((b.coef / a.coef) * val(amounts[0]), need, figures);
  steps.push({
    head: "Limiting reactant",
    lines: [
      `${n(amounts[0])} mol ${f(a.species)} needs ${b.coef === a.coef ? "" : `${num(b.coef)}/${num(a.coef)} × `}${n(amounts[0])} = ${n(need)} mol ${f(b.species)}.`,
      `There is ${n(amounts[1])} mol ${f(b.species)}${same(need, amounts[1]) ? ", exactly enough." : need < amounts[1] ? ", more than enough." : ", not enough."}`,
      limitingText,
    ],
  });
  const li = o.limiting[0] ?? 0;
  const lt = r.reactants[li];
  steps.push({
    head: "Product",
    lines: r.products.flatMap((t, j) => {
      const M = molarMass(t.species);
      const ratio = t.coef === lt.coef ? "" : `${num(t.coef)}/${num(lt.coef)} × `;
      const substituted = ratio ? ` = ${ratio}${n(amounts[li])}` : "";
      check((t.coef / lt.coef) * val(amounts[li]), o.made[j], figures);
      check(val(o.made[j]) * M, o.made[j] * M);
      return [`n(${f(t.species)}) = ${ratio}n(${f(lt.species)})${substituted} = ${n(o.made[j])} mol`,`m(${f(t.species)}) = nM = ${n(o.made[j])} × ${num(M)} = ${num(o.made[j] * M)} g`];
    }),
  });
  const ei = o.limiting.includes(0) ? 1 : 0;
  if (!o.exact) {
    const et = r.reactants[ei];
    const used = et.coef * o.extent;
    check(val(amounts[ei]) - val(used), o.left[ei], figures);
    check(val(o.left[ei]) * molarMass(et.species), o.left[ei] * molarMass(et.species));
    steps.push({
      head: "Excess left",
      lines: [`n(${f(et.species)}) used = ${n(used)} mol; left = ${n(amounts[ei])} − ${n(used)} = ${n(o.left[ei])} mol`, `m(${f(et.species)}) left = ${n(o.left[ei])} × ${num(molarMass(et.species))} = ${num(o.left[ei] * molarMass(et.species))} g`],
    });
  }
  const yi = r.products.findIndex((t) => t.species === r.yieldOf);
  const theoretical = o.made[yi] * molarMass(r.yieldOf);
  const pct = actual === null ? null : percentYield(actual, theoretical);
  if (pct !== null && actual !== null) {
    holds &&= Math.abs((val(actual) / val(theoretical)) * 100 - Math.round(pct * 10) / 10) <= 0.1 * (1 + 1e-6);
    steps.push({
      head: "% yield",
      lines: [`% yield = actual/theoretical × 100 = ${n(actual)}/${n(theoretical)} × 100 = ${formatNumber(pct, 1)} %`, ...(yieldTooBig(pct) ? [YIELD_TOO_BIG] : [])],
    });
  }
  return { steps, holds };
}
