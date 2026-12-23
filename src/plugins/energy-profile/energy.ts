// Energy profiles: the potential energy of a reaction against its course.
// Reactants on a level line, a hump up to the activated complex, products on
// a level line; the activation energy and ΔH marked as arrows, and an
// optional lower hump for the catalysed path. The question version leaves
// the arrows (and, if you like, the values) for the class to add.
//
// This file holds the model and the arithmetic; drawing.ts paints it.

import { formatNumber } from "../numbers";

export interface EnergySettings {
  /** Potential energies, in `unit`. */
  reactants: number;
  /** The activated complex: the top of the hump. */
  peak: number;
  products: number;
  catalysed: boolean;
  /** The top of the catalysed path's hump. */
  catalysedPeak: number;

  reactantsLabel: string;
  productsLabel: string;
  /** "Activated complex" written above the hump. */
  complexLabel: boolean;
  yLabel: string;
  xLabel: string;
  /** The unit the energies are in, for the labels on the arrows. */
  unit: string;

  /** The activation energy arrow (and the catalysed one, with a catalyst). */
  eaArrow: boolean;
  dhArrow: boolean;
  /** Write each arrow's value beside its symbol. */
  arrowValues: boolean;
  /** The energies marked on the vertical axis, with dashed lines across to them. */
  axisValues: boolean;

  title: string;
  widthMm: number;
  curveColor: string;
}

export const DEFAULT_ENERGY: EnergySettings = {
  reactants: 50,
  peak: 180,
  products: -90,
  catalysed: false,
  catalysedPeak: 110,
  reactantsLabel: "Reactants",
  productsLabel: "Products",
  complexLabel: false,
  yLabel: "Potential energy (kJ)",
  xLabel: "Course of reaction",
  unit: "kJ",
  eaArrow: true,
  dhArrow: true,
  arrowValues: true,
  axisValues: true,
  title: "",
  widthMm: 120,
  curveColor: "#000000",
};

export const deltaH = (s: EnergySettings) => s.products - s.reactants;
export const activation = (s: EnergySettings) => s.peak - s.reactants;
export const activationCatalysed = (s: EnergySettings) => s.catalysedPeak - s.reactants;
export const isExothermic = (s: EnergySettings) => deltaH(s) < 0;

/** Exothermic or endothermic, in words, with what that means for ΔH. */
export function describeReaction(s: EnergySettings): string {
  const dh = deltaH(s);
  if (dh === 0) return "ΔH = 0: the products have the same energy as the reactants.";
  const kind = dh < 0 ? "Exothermic: energy is released, ΔH < 0." : "Endothermic: energy is absorbed, ΔH > 0.";
  const parts = [`${kind}`, `ΔH = ${signed(dh)} ${s.unit}`, `E_a = ${num(activation(s))} ${s.unit}`];
  if (s.catalysed) parts.push(`E_a with the catalyst = ${num(activationCatalysed(s))} ${s.unit}`);
  return `${parts[0]} ${parts.slice(1).join("; ")}.`;
}

/** What's wrong with the energies, if anything: the hump must be higher than both ends, the catalysed one lower. */
export function problems(s: EnergySettings): string[] {
  const out: string[] = [];
  const top = Math.max(s.reactants, s.products);
  if (s.peak <= top) out.push("The activated complex must be higher than both the reactants and the products.");
  if (s.catalysed && s.catalysedPeak >= s.peak) out.push("The catalysed path must peak lower than the path without a catalyst.");
  if (s.catalysed && s.catalysedPeak <= top) out.push("The catalysed path must still peak above the reactants and the products.");
  return out;
}

const num = (n: number) => formatNumber(n, 2).replace(/^-/, "−");
/** A value with its sign, as ΔH is written: +60, −90. */
export const signed = (n: number) => (n > 0 ? `+${num(n)}` : num(n));

/** The arrow labels, with or without their values. Subscripts are written E_a. */
export function eaLabel(s: EnergySettings): string {
  return s.arrowValues ? `E_a = ${num(activation(s))} ${s.unit}` : "E_a";
}
export function eaCatalysedLabel(s: EnergySettings): string {
  return s.arrowValues ? `E_a with catalyst = ${num(activationCatalysed(s))} ${s.unit}` : "E_a with catalyst";
}
export function dhLabel(s: EnergySettings): string {
  return s.arrowValues ? `ΔH = ${signed(deltaH(s))} ${s.unit}` : "ΔH";
}

/** A value for the vertical axis: no sign for a positive number, a proper minus for a negative one. */
export const axisValue = (n: number) => num(n);

// ---------- the curve ----------

/**
 * Where the parts of the curve start and end, as fractions of the plot's
 * width: the reactants' level line, the climb to the activated complex, the
 * fall to the products, and the products' level line.
 */
export const COURSE = { start: 0.03, climb: 0.3, peak: 0.5, fall: 0.7, end: 0.97 };

/** Eased from 0 to 1 with a level start and finish, so the hump is smooth at both ends and at the top. */
const ease = (t: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;

/** The energy along the course of reaction, at `x` (0 to 1), for a hump that tops out at `top`. */
export function energyAt(x: number, s: EnergySettings, top: number, course = COURSE): number {
  const { climb, peak, fall } = course;
  if (x <= climb) return s.reactants;
  if (x <= peak) return s.reactants + (top - s.reactants) * ease((x - climb) / (peak - climb));
  if (x <= fall) return s.products + (top - s.products) * ease((fall - x) / (fall - peak));
  return s.products;
}

/** Points along the curve from start to end, `n` of them. */
export function curvePoints(s: EnergySettings, top: number, n = 200, course = COURSE): Array<{ x: number; e: number }> {
  const out: Array<{ x: number; e: number }> = [];
  for (let i = 0; i <= n; i++) {
    const x = course.start + ((course.end - course.start) * i) / n;
    out.push({ x, e: energyAt(x, s, top, course) });
  }
  return out;
}

/** The energies the vertical axis covers: every level, with room below the lowest and above the highest. */
export function energyRange(s: EnergySettings): { lo: number; hi: number } {
  const levels = [s.reactants, s.products, s.peak, ...(s.catalysed ? [s.catalysedPeak] : [])];
  const min = Math.min(...levels);
  const max = Math.max(...levels);
  const span = Math.max(max - min, 1e-6);
  return { lo: min - span * 0.22, hi: max + span * 0.14 };
}

/** The levels marked on the axis, highest first, without repeats. */
export function axisLevels(s: EnergySettings): number[] {
  const levels = [s.peak, ...(s.catalysed ? [s.catalysedPeak] : []), s.reactants, s.products];
  return [...new Set(levels)].sort((a, b) => b - a);
}

export function fileNameFor(s: EnergySettings): string {
  const base = s.title.trim() || `energy profile ${isExothermic(s) ? "exothermic" : "endothermic"}`;
  const slug = base
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  const question = !s.eaArrow && !s.dhArrow;
  return `${slug || "energy-profile"}${question ? "-question" : ""}.png`;
}
