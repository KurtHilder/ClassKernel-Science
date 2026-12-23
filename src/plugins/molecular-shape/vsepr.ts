// Molecular Shape: VSEPR and polarity for G11. The electron pairs round a
// molecule's central atom push as far apart as they can; the bonding pairs
// and lone pairs between them decide the shape. Each bond's polarity comes
// from the data sheet's electronegativities (the same rule as the chemistry
// reference: up to 0,4 non-polar); the molecule is polar when its bond
// dipoles don't cancel.

import { elementBySymbol } from "../chemistry/elements";
import { polarity } from "../chemistry/bonds";
import { formatNumber } from "../numbers";
import type { MemoStep } from "../shared/SimControls";

export type Vec = [number, number, number];

export interface Ligand {
  element: string;
  /** 1 single, 2 double, 3 triple: a multiple bond is still one electron pair's direction. */
  order: 1 | 2 | 3;
}

export interface MoleculeDef {
  id: string;
  /** With subscripts written _2. */
  formula: string;
  name: string;
  central: string;
  ligands: Ligand[];
  /** The measured bond angle, degrees. */
  angle: number;
  /** For a molecule whose angles differ (PCl₅): the words for them. */
  angleText?: string;
}

const L = (element: string, order: 1 | 2 | 3 = 1): Ligand => ({ element, order });

/** The molecules to pick from, grouped by shape in the order the SAG lists them. */
export const MOLECULES: MoleculeDef[] = [
  { id: "co2", formula: "CO_2", name: "carbon dioxide", central: "C", ligands: [L("O", 2), L("O", 2)], angle: 180 },
  { id: "becl2", formula: "BeCl_2", name: "beryllium chloride", central: "Be", ligands: [L("Cl"), L("Cl")], angle: 180 },
  { id: "hcn", formula: "HCN", name: "hydrogen cyanide", central: "C", ligands: [L("H"), L("N", 3)], angle: 180 },
  { id: "bf3", formula: "BF_3", name: "boron trifluoride", central: "B", ligands: [L("F"), L("F"), L("F")], angle: 120 },
  { id: "ch2o", formula: "CH_2O", name: "methanal (formaldehyde)", central: "C", ligands: [L("O", 2), L("H"), L("H")], angle: 120 },
  { id: "ch4", formula: "CH_4", name: "methane", central: "C", ligands: [L("H"), L("H"), L("H"), L("H")], angle: 109.5 },
  { id: "ccl4", formula: "CCl_4", name: "tetrachloromethane", central: "C", ligands: [L("Cl"), L("Cl"), L("Cl"), L("Cl")], angle: 109.5 },
  { id: "ch3cl", formula: "CH_3Cl", name: "chloromethane", central: "C", ligands: [L("Cl"), L("H"), L("H"), L("H")], angle: 109.5 },
  { id: "chcl3", formula: "CHCl_3", name: "trichloromethane (chloroform)", central: "C", ligands: [L("H"), L("Cl"), L("Cl"), L("Cl")], angle: 109.5 },
  { id: "nh3", formula: "NH_3", name: "ammonia", central: "N", ligands: [L("H"), L("H"), L("H")], angle: 107 },
  { id: "pcl3", formula: "PCl_3", name: "phosphorus trichloride", central: "P", ligands: [L("Cl"), L("Cl"), L("Cl")], angle: 100 },
  { id: "h2o", formula: "H_2O", name: "water", central: "O", ligands: [L("H"), L("H")], angle: 104.5 },
  { id: "of2", formula: "OF_2", name: "oxygen difluoride", central: "O", ligands: [L("F"), L("F")], angle: 103 },
  { id: "pcl5", formula: "PCl_5", name: "phosphorus pentachloride", central: "P", ligands: [L("Cl"), L("Cl"), L("Cl"), L("Cl"), L("Cl")], angle: 90, angleText: "90° and 120°" },
  { id: "sf6", formula: "SF_6", name: "sulfur hexafluoride", central: "S", ligands: [L("F"), L("F"), L("F"), L("F"), L("F"), L("F")], angle: 90 },
];

/** A formula with real subscript digits, for text that can't draw them (a list's options): "CH_4" → "CH₄". */
export function plainFormula(f: string): string {
  return f.replace(/_(\d)/g, (_, d: string) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
}

export function moleculeById(id: string): MoleculeDef {
  return MOLECULES.find((m) => m.id === id) ?? MOLECULES[5];
}

/** Valence electrons of a main-group element: its group's last digit (H 1, C 4, N 5 …). */
export function valenceElectrons(symbol: string): number {
  const g = elementBySymbol(symbol)?.group ?? 0;
  return g <= 2 ? g : g - 10;
}

/** Lone pairs on the central atom: what its valence electrons leave after its bonds. */
export function lonePairs(m: MoleculeDef): number {
  const used = m.ligands.reduce((a, l) => a + l.order, 0);
  return Math.max(0, (valenceElectrons(m.central) - used) / 2);
}

// ---------- shapes ----------

export type ShapeName = "linear" | "trigonal planar" | "angular" | "tetrahedral" | "trigonal pyramidal" | "trigonal bipyramidal" | "octahedral";

/** The electron pairs' arrangement, from how many there are. */
export function arrangement(pairs: number): ShapeName {
  return pairs <= 2 ? "linear" : pairs === 3 ? "trigonal planar" : pairs === 4 ? "tetrahedral" : pairs === 5 ? "trigonal bipyramidal" : "octahedral";
}

/** The molecule's shape: where its atoms are, from its bonding and lone pairs. */
export function shapeOf(bonding: number, lone: number): ShapeName {
  if (bonding <= 1) return "linear";
  if (lone === 0) return arrangement(bonding);
  const pairs = bonding + lone;
  if (pairs === 3) return "angular";
  if (pairs === 4) return bonding === 3 ? "trigonal pyramidal" : bonding === 2 ? "angular" : "linear";
  return arrangement(pairs);
}

/** The shape's name as the class should say it: "angular (bent)". */
export function shapeWords(s: ShapeName): string {
  return s === "angular" ? "angular (bent)" : s;
}

/** VSEPR's angle for a built molecule: the ideal, squeezed a little by lone pairs (which repel more). */
export function idealAngle(bonding: number, lone: number): number {
  const pairs = bonding + lone;
  if (bonding <= 1 || pairs === 2) return 180;
  if (pairs === 3) return lone ? 118 : 120;
  if (pairs === 4) return lone === 0 ? 109.5 : lone === 1 ? 107 : bonding === 2 ? 104.5 : 180;
  return 90;
}

const norm = (v: Vec): Vec => {
  const r = Math.hypot(...v) || 1;
  return [v[0] / r, v[1] / r, v[2] / r];
};
const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * The directions of the bonds and the lone pairs from the central atom
 * (y up), with the bond angle `angle` where lone pairs squeeze the bonds.
 */
export function directions(bonding: number, lone: number, angle: number): { bonds: Vec[]; lone: Vec[] } {
  const pairs = bonding + lone;
  if (bonding <= 1) {
    // Two atoms (or one bond with lone pairs round the centre): the bond along x.
    // One lone pair goes opposite the bond, two at 120° to it, and three round the far side, tetrahedrally (as on HCl's Cl).
    if (lone === 1) return { bonds: bonding ? [[1, 0, 0]] : [], lone: [[-1, 0, 0]] };
    if (lone === 2) return { bonds: bonding ? [[1, 0, 0]] : [], lone: [1, -1].map((side) => [-0.5, side * Math.sin(rad(60)), 0] as Vec) };
    const lp: Vec[] = [];
    for (let i = 0; i < lone && i < 3; i++) lp.push(norm([-1 / 3, Math.cos(rad(120 * i)) * 0.943, Math.sin(rad(120 * i)) * 0.943]));
    return { bonds: bonding ? [[1, 0, 0]] : [], lone: lp };
  }
  if (pairs === 2) return { bonds: [[-1, 0, 0], [1, 0, 0]], lone: [] };
  if (pairs === 3) {
    if (lone === 0) return { bonds: [0, 120, 240].map((a) => [Math.sin(rad(a)), Math.cos(rad(a)), 0] as Vec), lone: [] };
    // AX₂E: the lone pair up, the two bonds below at the angle.
    const h = rad(angle / 2);
    return { bonds: [[-Math.sin(h), -Math.cos(h), 0], [Math.sin(h), -Math.cos(h), 0]], lone: [[0, 1, 0]] };
  }
  if (pairs === 4) {
    if (lone === 0) return { bonds: tetrahedral(), lone: [] };
    if (lone === 1) {
      // AX₃E: three bonds round the downward axis, each pair at the angle; the lone pair up.
      const cos2 = (2 * Math.cos(rad(angle)) + 1) / 3;
      const c = Math.sqrt(Math.max(0, cos2));
      const s = Math.sqrt(1 - c * c);
      return { bonds: [0, 120, 240].map((a) => [s * Math.sin(rad(a)), -c, s * Math.cos(rad(a))] as Vec), lone: [[0, 1, 0]] };
    }
    if (lone === 2) {
      // AX₂E₂: the bonds below, in the picture's plane; the lone pairs above, front and back.
      const h = rad(angle / 2);
      const b = rad(56);
      return { bonds: [[-Math.sin(h), -Math.cos(h), 0], [Math.sin(h), -Math.cos(h), 0]], lone: [[0, Math.cos(b), Math.sin(b)], [0, Math.cos(b), -Math.sin(b)]] };
    }
    // AX E₃: the bond along x, three lone pairs round the other side.
    return directions(1, 3, 180);
  }
  if (pairs === 5) return { bonds: ([[0, 1, 0], [0, -1, 0], ...[150, 270, 30].map((a) => [Math.cos(rad(a)), 0, Math.sin(rad(a))])] as Vec[]).slice(0, bonding), lone: [] };
  return { bonds: ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as Vec[]).slice(0, bonding), lone: [] };
}

function tetrahedral(): Vec[] {
  const s = Math.sqrt(8 / 9);
  return [[0, 1, 0], ...[0, 120, 240].map((a) => [s * Math.sin(rad(a)), -1 / 3, s * Math.cos(rad(a))] as Vec)];
}

// ---------- the molecule as drawn and judged ----------

export interface Atom {
  element: string;
  pos: Vec;
  /** δ⁺ or δ⁻ from its bond's polarity; null when the bond is non-polar. */
  charge: "+" | "-" | null;
}

export interface Bond {
  from: number;
  to: number;
  order: 1 | 2 | 3;
  /** The electronegativity difference. */
  difference: number;
  polar: boolean;
  /** Unit vector of the bond's dipole (towards δ⁻), scaled by the difference; [0,0,0] when non-polar. */
  dipole: Vec;
}

export interface Model {
  formula: string;
  name: string;
  atoms: Atom[];
  bonds: Bond[];
  lone: Vec[];
  bonding: number;
  lonePairs: number;
  shape: ShapeName;
  angle: number;
  angleText: string;
  /** The vector sum of the bond dipoles. */
  net: Vec;
  polar: boolean;
  /** The central atom and each different outer element, for the electronegativity chart. */
  elements: Array<{ symbol: string; en: number }>;
}

export interface BuildParams {
  bonding: number;
  lone: number;
  /** The outer atoms are more electronegative than the centre (polar bonds). */
  polarBonds: boolean;
}

/** Electronegativities for a built molecule's made-up atoms A and X. */
export const BUILT_EN = { A: 2.1, X: 3.0 };

/** Lone pairs a built molecule may have: up to four electron pairs in all (more goes beyond the SAG). */
export function maxLone(bonding: number): number {
  return bonding >= 4 ? 0 : 4 - bonding;
}

export const BOND_LENGTH = 1;

function finish(formula: string, name: string, central: string, ligands: Ligand[], lone: number, angle: number, angleText: string, en: (a: string, b: string) => { difference: number; negative: string | null; positive: string | null; polar: boolean }): Model {
  const dirs = directions(ligands.length, lone, angle);
  const atoms: Atom[] = [{ element: central, pos: [0, 0, 0], charge: null }];
  const bonds: Bond[] = [];
  const net: Vec = [0, 0, 0];
  ligands.forEach((l, i) => {
    const d = dirs.bonds[i];
    const p = en(central, l.element);
    atoms.push({ element: l.element, pos: [d[0] * BOND_LENGTH, d[1] * BOND_LENGTH, d[2] * BOND_LENGTH], charge: p.polar ? (p.negative === l.element ? "-" : "+") : null });
    if (p.polar) atoms[0].charge = p.negative === central ? "-" : "+";
    // The dipole points from δ⁺ to δ⁻, its size the electronegativity difference; every bond counts towards the net.
    const sign = p.negative === null ? 0 : p.negative === l.element ? 1 : -1;
    const dip: Vec = [d[0] * p.difference * sign, d[1] * p.difference * sign, d[2] * p.difference * sign];
    net[0] += dip[0];
    net[1] += dip[1];
    net[2] += dip[2];
    bonds.push({ from: 0, to: i + 1, order: l.order, difference: p.difference, polar: p.polar, dipole: p.polar ? dip : [0, 0, 0] });
  });
  const shape = shapeOf(ligands.length, lone);
  const symbols = [central, ...new Set(ligands.map((l) => l.element).filter((e) => e !== central))];
  return {
    formula,
    name,
    atoms,
    bonds,
    lone: dirs.lone,
    bonding: ligands.length,
    lonePairs: lone,
    shape,
    angle,
    angleText,
    net,
    polar: Math.hypot(...net) > 0.05,
    elements: symbols.map((s) => ({ symbol: s, en: s === "A" ? BUILT_EN.A : s === "X" ? BUILT_EN.X : elementBySymbol(s)?.en ?? 0 })),
  };
}

/** With one bond there are two atoms, and no angle between bonds. */
export const NO_ANGLE = "none (one bond)";

const degrees = (a: number) => `${formatNumber(a, 1)}°`;

export function modelOf(m: MoleculeDef): Model {
  const realEn = (a: string, b: string) => {
    const p = polarity(a, b);
    // C–H (0,4) and other differences up to 0,4 count as non-polar, as in the chemistry reference.
    return { difference: p.difference, negative: p.negative ?? (elementBySymbol(a)!.en! > elementBySymbol(b)!.en! ? a : elementBySymbol(b)!.en! > elementBySymbol(a)!.en! ? b : null), positive: p.positive, polar: p.type !== "non-polar covalent" };
  };
  return finish(m.formula, m.name, m.central, m.ligands, lonePairs(m), m.angle, m.angleText ?? degrees(m.angle), realEn);
}

export function modelOfBuilt(b: BuildParams): Model {
  const bonding = Math.max(1, Math.min(6, Math.round(b.bonding)));
  const lone = Math.max(0, Math.min(maxLone(bonding), Math.round(b.lone)));
  const angle = idealAngle(bonding, lone);
  const ligands = Array.from({ length: bonding }, () => L("X"));
  const builtEn = () => (b.polarBonds ? { difference: BUILT_EN.X - BUILT_EN.A, negative: "X", positive: "A", polar: true } : { difference: 0, negative: null, positive: null, polar: false });
  const formula = `AX${bonding > 1 ? `_${bonding}` : ""}${lone ? `E${lone > 1 ? `_${lone}` : ""}` : ""}`;
  const text = bonding === 1 ? NO_ANGLE : bonding === 5 ? "90° and 120°" : lone && bonding > 1 && bonding + lone === 4 ? `about ${degrees(angle)} (less than 109,5°)` : lone && bonding + lone === 3 ? "a little less than 120°" : degrees(angle);
  const m = finish(formula, "a made-up molecule: A in the centre, X round it, E a lone pair", "A", ligands, lone, angle, text, builtEn);
  // Non-polar bonds: X is as electronegative as A.
  if (!b.polarBonds) m.elements = m.elements.map((e) => ({ ...e, en: BUILT_EN.A }));
  return m;
}

// ---------- the working ----------

/** Has the molecule a double or triple bond? Then its bonds are groups of electron pairs, not single pairs. */
export function hasGroups(m: Model): boolean {
  return m.bonds.some((b) => b.order > 1);
}

/** "4 electron pairs"; "2 groups of electrons" for CO₂, whose carbon has four pairs in two double bonds. */
export function pairsWords(m: Model): string {
  const n = m.bonding + m.lonePairs;
  return hasGroups(m) ? `${n} groups of electrons` : `${n} electron pair${n === 1 ? "" : "s"}`;
}

/** Why the molecule is (or isn't) polar, in a sentence. */
export function polarityWords(m: Model): string {
  const polarBonds = m.bonds.filter((b) => b.polar);
  if (!polarBonds.length) return "Non-polar: none of its bonds is polar.";
  if (m.polar)
    return m.bonds.length === 1
      ? "Polar: its one bond is polar, and there is no other to cancel it."
      : m.lonePairs
        ? "Polar: its bonds are polar and the shape isn't symmetrical, so the bond dipoles don't cancel."
        : "Polar: the atoms round the central atom aren't all the same, so the bond dipoles don't cancel.";
  return "Non-polar: its bonds are polar, but the shape is symmetrical, so the bond dipoles cancel.";
}

export function memo(m: Model, def: MoleculeDef | null): MemoStep[] {
  const steps: MemoStep[] = [];
  if (def) {
    const v = valenceElectrons(def.central);
    const used = def.ligands.reduce((a, l) => a + l.order, 0);
    steps.push({ head: "The central atom", lines: [`${def.central} has ${v} valence electrons.`] });
    steps.push({
      head: "Bonding pairs",
      lines: [`${def.central} bonds to ${def.ligands.length} atoms: ${def.ligands.length} bonding directions${def.ligands.some((l) => l.order > 1) ? " (a double or triple bond counts as one)" : ""}.`, `Electrons used in bonds: ${used}`],
    });
    steps.push({ head: "Lone pairs", lines: [`(${v} − ${used}) ÷ 2 = ${m.lonePairs}`] });
  } else {
    steps.push({ head: "Electron pairs", lines: [`${m.bonding} bonding and ${m.lonePairs} lone pairs round A.`] });
  }
  const pairs = m.bonding + m.lonePairs;
  steps.push({
    head: "The shape",
    lines: [
      pairs === 1 ? "One electron pair joins two atoms." : `${pairsWords(m)} push as far apart as they can: ${arrangement(pairs)}.`,
      m.bonding === 1 ? "Two atoms always lie in a line, so the shape is linear. With one bond there is no bond angle." : m.lonePairs ? `With ${m.lonePairs} lone pair${m.lonePairs > 1 ? "s" : ""}, the atoms make ${/^[aeiou]/.test(m.shape) ? "an" : "a"} ${shapeWords(m.shape)} shape; lone pairs repel more, so the bond angle is ${m.angleText}.` : `No lone pairs: the shape is ${shapeWords(m.shape)}, with bond angles of ${m.angleText}.`,
    ],
  });
  const kinds = new Map<string, Bond>();
  for (const b of m.bonds) kinds.set(m.atoms[b.to].element, b);
  steps.push({
    head: "Bond polarity",
    lines: [...kinds.entries()].map(([el, b]) => `${m.atoms[0].element}–${el}: ΔEN = ${formatNumber(b.difference, 1)}, ${b.polar ? "polar" : "non-polar"}`),
  });
  steps.push({ head: "The molecule", lines: [polarityWords(m)] });
  return steps;
}
