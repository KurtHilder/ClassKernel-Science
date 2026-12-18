// The K_c calculation, set out the way a memo does it: one equilibrium amount
// read from the graph, then a table of amounts (mole ratio, initial, change,
// equilibrium), the concentrations from c = n/V, and K_c by substitution. The
// "initial" amounts are those at the start of the latest stretch: the start of
// the run, or straight after the latest change. Water, the solvent in the
// cobalt reaction, is left out, as the data sheet says.

import { formatNumber, formatSigFigs, superscript } from "../numbers";
import { EqState, ReactionData } from "./equilibrium";

export interface Factor {
  formula: string;
  power: number;
  /** Its equilibrium concentration, mol·dm⁻³. */
  c: number;
}

export interface KcMemo {
  formulas: string[];
  /** The mole ratio: the coefficients. */
  ratio: number[];
  /** mol */
  initial: number[];
  /** mol, + for made, − for used up. */
  change: number[];
  /** mol */
  equilibrium: number[];
  /** mol·dm⁻³ */
  concentration: number[];
  V: number;
  T: number;
  /** The species whose equilibrium amount is read from the graph (the first product). */
  given: number;
  /** The K_c expression: products over reactants, each to the power of its coefficient. */
  top: Factor[];
  bottom: Factor[];
  kc: number;
  /** K_c from the concentrations as the memo shows them (three significant figures): what a learner gets from its working. */
  kcShown: number;
}

/** The memo from the amounts at the start of the stretch to these equilibrium amounts. */
export function kcMemo(r: ReactionData, start: EqState, eq: number[]): KcMemo {
  const given = r.species.findIndex((s) => s.nu > 0);
  const nuG = r.species[given].nu;
  const dGiven = eq[given] - start.n[given];
  const change = r.species.map((s) => (s.nu / nuG) * dGiven);
  const equilibrium = start.n.map((n, i) => n + change[i]);
  const concentration = equilibrium.map((n) => n / start.V);
  const factors = (side: 1 | -1) =>
    r.species
      .map((s, i) => ({ formula: s.formula, power: Math.abs(s.nu), c: concentration[i], nu: s.nu }))
      .filter((f) => Math.sign(f.nu) === side)
      .map(({ formula, power, c }) => ({ formula, power, c }));
  const top = factors(1);
  const bottom = factors(-1);
  const product = (fs: Factor[]) => fs.reduce((p, f) => p * f.c ** f.power, 1);
  const shown = (fs: Factor[]) => fs.reduce((p, f) => p * Number(f.c.toPrecision(3)) ** f.power, 1);
  return {
    formulas: r.species.map((s) => s.formula),
    ratio: r.species.map((s) => Math.abs(s.nu)),
    initial: [...start.n],
    change,
    equilibrium,
    concentration,
    V: start.V,
    T: start.T,
    given,
    top,
    bottom,
    kc: product(top) / product(bottom),
    kcShown: shown(top) / shown(bottom),
  };
}

/** A memo's number: three significant figures, with a sign on the change row. */
export function memoNumber(x: number, signed = false): string {
  const v = Math.abs(x) < 1e-15 ? 0 : x;
  const e = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v)));
  // A RICE table keeps plain decimals down to 0,0001, as a memo writes them.
  const plain = e >= -4 && e < 5;
  const s = (plain ? formatNumber(Number(v.toPrecision(3)), Math.max(0, 2 - e)) : formatSigFigs(v, 3)).replace(/^-/, "−");
  return signed && v > 0 ? `+${s}` : s;
}

const power = (p: number) => (p > 1 ? superscript(p) : "");

/** "[NO₂]² / [N₂O₄]", for the expression written in one line. */
export function expressionText(m: KcMemo): string {
  const side = (fs: Factor[]) => fs.map((f) => `[${f.formula}]${power(f.power)}`).join("");
  const bottom = side(m.bottom);
  return `K_c = ${side(m.top)} / ${m.bottom.length > 1 ? `(${bottom})` : bottom}`;
}

/** "(0,0203)² / (0,0899)", the values substituted. */
export function substitutionText(m: KcMemo): string {
  const side = (fs: Factor[]) => fs.map((f) => `(${memoNumber(f.c)})${power(f.power)}`).join("");
  const bottom = side(m.bottom);
  return `${side(m.top)} / ${m.bottom.length > 1 ? `(${bottom})` : bottom}`;
}
