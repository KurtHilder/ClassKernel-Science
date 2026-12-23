// Gas Laws: the model behind a virtual practical. A syringe of gas stands in a
// water bath, its nozzle sealed to a pressure sensor. What is held the same
// decides the law:
//   Boyle's law     the bath keeps the temperature; move the plunger (V), read p.
//   Charles' law    the plunger slides freely, so p stays at atmospheric; heat the bath (T), read V.
//   Pressure law    the plunger is clamped, so V is fixed; heat the bath (T), read p.
// The gas is ideal: pV = nRT, with R = 8,31 J·K⁻¹·mol⁻¹ and T = θ + 273, so the
// readouts and the memo agree to the last digit.

import { formatFixed, formatNumber, superscript } from "../numbers";
import { seededRandom } from "../shared/canvas";
import type { MemoStep } from "../shared/SimControls";

export type Law = "boyle" | "charles" | "pressure";

/** The universal gas constant, J·K⁻¹·mol⁻¹ (not on the IEB data sheet). */
export const R = 8.31;
/** θ (°C) + 273 = T (K), as learners convert. */
export const KELVIN = 273;
/** Atmospheric pressure on a free plunger, kPa. */
export const ATMOSPHERE = 101.3;
/** The syringe holds up to this much, cm³. */
export const CAPACITY = 100;

export interface GasParams {
  law: Law;
  /** Amount of gas sealed in the syringe, mol. */
  n: number;
  /** The plunger's setting, cm³: moved for Boyle's law, clamped for the pressure law. */
  volume: number;
  /** The water bath, °C. */
  temp: number;
  /** Readings carry small, repeatable errors, as a real practical's do. */
  errors: boolean;
}

export const DEFAULT_PARAMS: GasParams = { law: "boyle", n: 0.0016, volume: 40, temp: 25, errors: false };

export const LIMITS = {
  n: [0.001, 0.0025],
  volume: [10, CAPACITY],
  temp: [0, 100],
} as const;

export const LAWS: Array<{ id: Law; name: string; short: string }> = [
  { id: "boyle", name: "Boyle's law", short: "Boyle" },
  { id: "charles", name: "Charles' law", short: "Charles" },
  { id: "pressure", name: "Pressure law", short: "Pressure" },
];

/** The gas as it is: pressure (kPa), volume (cm³), temperature (°C and K). */
export interface GasState {
  p: number;
  V: number;
  theta: number;
  T: number;
}

/** p in kPa from n, T and V in cm³: p = nRT/V. */
export function pressureOf(n: number, T: number, V: number): number {
  return (n * R * T) / (V * 1e-6) / 1000;
}

/** V in cm³ from n, T and p in kPa: V = nRT/p. */
export function volumeOf(n: number, T: number, p: number): number {
  return ((n * R * T) / (p * 1000)) * 1e6;
}

export function stateOf(g: GasParams): GasState {
  const T = g.temp + KELVIN;
  if (g.law === "charles") return { p: ATMOSPHERE, V: volumeOf(g.n, T, ATMOSPHERE), theta: g.temp, T };
  return { p: pressureOf(g.n, T, g.volume), V: g.volume, theta: g.temp, T };
}

/** What each law holds the same, in words, and the quantity that should stay constant. */
export function heldSame(law: Law): string {
  return law === "boyle" ? "temperature" : law === "charles" ? "pressure" : "volume";
}

/** The quantity each law says stays constant: pV, V/T or p/T. */
export function constantOf(law: Law, s: { p: number; V: number; T: number }): number {
  return law === "boyle" ? s.p * s.V : law === "charles" ? s.V / s.T : s.p / s.T;
}

export const CONSTANT_NAME: Record<Law, { label: string; unit: string; decimals: number }> = {
  boyle: { label: "pV", unit: "kPa·cm³", decimals: 0 },
  charles: { label: "V/T", unit: "cm³·K⁻¹", decimals: 4 },
  pressure: { label: "p/T", unit: "kPa·K⁻¹", decimals: 4 },
};

// ---------- readings ----------

/** One row of the practical's table, as read off the apparatus. */
export interface Reading {
  p: number;
  V: number;
  theta: number;
  /** The amount of gas when it was taken (a fair test keeps it). */
  n: number;
}

/** Rounded to a step of the scale, without the float error (198,1 not 198,10000000000002). */
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(6));

/**
 * A reading of the gas now, the `k`th of its set. Without errors it is the
 * true state, rounded as the apparatus is read (p to 0,1 kPa, V to 0,1 cm³,
 * θ to 1 °C). With errors, each reading is a little off, the same way every
 * time for the same reading number, so a lesson can be repeated.
 */
export function takeReading(g: GasParams, k: number): Reading {
  const s = stateOf(g);
  if (!g.errors) return { p: round(s.p, 0.1), V: round(s.V, 0.1), theta: Math.round(s.theta), n: g.n };
  const rand = seededRandom(1009 + k * 7919);
  const off = () => rand() * 2 - 1;
  // The variable the learner sets is read off a scale (±0,5 cm³ or ±0,5 °C); the sensor's reading is within ±1 %.
  const own = off();
  // A clamped plunger is read once: every reading of the set has the same volume, a little off.
  const scale = g.law === "pressure" ? seededRandom(1009)() * 2 - 1 : own;
  const V = g.law === "charles" ? s.V * (1 + 0.01 * own) : s.V + 0.5 * scale;
  const p = g.law === "charles" ? s.p : s.p * (1 + 0.01 * off());
  const theta = s.theta + (g.law === "boyle" ? 0 : 0.5 * off());
  return { p: round(p, 0.1), V: round(V, 0.5), theta: Math.round(theta), n: g.n };
}

/**
 * Whether a set of readings is a fair test: the amount of gas and the
 * quantity the law holds the same unchanged throughout. Returns what changed, or null.
 */
export function unfair(law: Law, readings: Reading[]): string | null {
  if (readings.length < 2) return null;
  const first = readings[0];
  if (readings.some((r) => Math.abs(r.n - first.n) > 1e-9)) return "the amount of gas";
  if (law === "boyle" && readings.some((r) => r.theta !== first.theta)) return "the temperature";
  if (law === "pressure" && readings.some((r) => Math.abs(r.V - first.V) > 1e-9)) return "the volume";
  return null;
}

/** What the law holds the same but has been changed since a reading was taken, or null. */
export function changedSince(g: GasParams, first: Reading): string | null {
  if (Math.abs(g.n - first.n) > 1e-9) return "the amount of gas";
  if (g.law === "boyle" && Math.round(g.temp) !== first.theta) return "the temperature";
  // With small errors on, the volume was read to within about 0,75 cm³ (±0,5 cm³, then rounded to 0,5 cm³).
  if (g.law === "pressure" && Math.abs(g.volume - first.V) > (g.errors ? 0.76 : 0.06)) return "the volume";
  return null;
}

// ---------- graphs ----------

/** Each law's two graphs: the one plotted straight from the readings, and the straight line it becomes. */
export type GraphKind = "first" | "second";

export interface GraphAxes {
  name: string;
  x: (r: { p: number; V: number; theta: number }) => number;
  y: (r: { p: number; V: number; theta: number }) => number;
  xLabel: string;
  yLabel: string;
  /** A straight line is the law's shape here (y = mx + c); otherwise y = k/x. */
  straight: boolean;
  /** Temperature in °C on x: the line is extrapolated back to where it meets the axis. */
  celsius: boolean;
}

export function graphAxes(law: Law, kind: GraphKind): GraphAxes {
  if (law === "boyle")
    return kind === "first"
      ? { name: "p–V", x: (r) => r.V, y: (r) => r.p, xLabel: "V (cm³)", yLabel: "p (kPa)", straight: false, celsius: false }
      : { name: "p–1/V", x: (r) => 1 / r.V, y: (r) => r.p, xLabel: "1/V (cm⁻³)", yLabel: "p (kPa)", straight: true, celsius: false };
  const ySide = law === "charles" ? { y: (r: { V: number }) => r.V, yLabel: "V (cm³)" } : { y: (r: { p: number }) => r.p, yLabel: "p (kPa)" };
  const yName = law === "charles" ? "V" : "p";
  return kind === "first"
    ? { name: `${yName}–θ`, x: (r) => r.theta, ...ySide, xLabel: "θ (°C)", straight: true, celsius: true }
    : { name: `${yName}–T`, x: (r) => r.theta + KELVIN, ...ySide, xLabel: "T (K)", straight: true, celsius: false };
}

/** The line of best fit y = mx + c, by least squares; null under two distinct x values. */
export function fitLine(pts: Array<[number, number]>): { m: number; c: number } | null {
  if (pts.length < 2) return null;
  const n = pts.length;
  const sx = pts.reduce((a, [x]) => a + x, 0);
  const sy = pts.reduce((a, [, y]) => a + y, 0);
  const sxx = pts.reduce((a, [x]) => a + x * x, 0);
  const sxy = pts.reduce((a, [x, y]) => a + x * y, 0);
  const d = n * sxx - sx * sx;
  if (Math.abs(d) < 1e-12) return null;
  const m = (n * sxy - sx * sy) / d;
  return { m, c: (sy - m * sx) / n };
}

/** The best k for y = k/x, by least squares; null without readings. */
export function fitInverse(pts: Array<[number, number]>): number | null {
  if (!pts.length) return null;
  const num = pts.reduce((a, [x, y]) => a + y / x, 0);
  const den = pts.reduce((a, [x]) => a + 1 / (x * x), 0);
  return den > 0 ? num / den : null;
}

/** Where a straight line through °C readings meets the temperature axis (absolute zero, ideally). */
export function absoluteZero(pts: Array<[number, number]>): number | null {
  const f = fitLine(pts);
  if (!f || Math.abs(f.m) < 1e-12) return null;
  return -f.c / f.m;
}

// ---------- the memo ----------

/** A number in scientific notation, the data sheet's way: 2,3 × 10⁻⁵. */
export function sci(v: number, sig = 3): string {
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  let m = v / 10 ** e;
  let exp = e;
  // 9,9996 to three figures is 10,0: carry it into the power.
  if (Math.abs(Number(m.toFixed(sig - 1))) >= 10) {
    m /= 10;
    exp += 1;
  }
  return `${formatFixed(m, sig - 1)} × 10${superscript(exp)}`;
}

const f1 = (v: number) => formatNumber(v, 1);
const f0 = (v: number) => formatNumber(v, 0);

/**
 * The working for the gas now: the temperature in kelvin, the law from the
 * first reading to now (a prediction to check against the apparatus), and the
 * amount of gas from pV = nRT.
 */
export function memo(g: GasParams, readings: Reading[]): MemoStep[] {
  const s = stateOf(g);
  const steps: MemoStep[] = [];
  steps.push({ head: "Temperature in kelvin", lines: [`T = θ + 273 = ${f0(s.theta)} + 273 = ${f0(s.T)} K`] });

  const first = readings[0];
  const changed = first ? changedSince(g, first) : null;
  if (first && changed) {
    steps.push({
      head: g.law === "boyle" ? "Boyle's law" : g.law === "charles" ? "Charles' law" : "Pressure law",
      lines: [`${changed.charAt(0).toUpperCase()}${changed.slice(1)} has changed since the first reading, so the law can't be used from that reading to now. Set it back, or clear the readings and start again.`],
    });
  } else if (first) {
    const T1 = first.theta + KELVIN;
    if (g.law === "boyle") {
      const p2 = (first.p * first.V) / s.V;
      steps.push({
        head: "Boyle's law",
        lines: ["p_1V_1 = p_2V_2 (temperature and amount the same)", `(${f1(first.p)} kPa)(${f1(first.V)} cm³) = p_2(${f1(s.V)} cm³)`, `p_2 = ${f1(p2)} kPa (the sensor reads ${f1(s.p)} kPa)`],
      });
    } else if (g.law === "charles") {
      const V2 = (first.V * s.T) / T1;
      steps.push({
        head: "Charles' law",
        lines: ["V_1/T_1 = V_2/T_2 (pressure and amount the same)", `${f1(first.V)} cm³ / ${f0(T1)} K = V_2 / ${f0(s.T)} K`, `V_2 = ${f1(V2)} cm³ (the syringe reads ${f1(s.V)} cm³)`],
      });
    } else {
      const p2 = (first.p * s.T) / T1;
      steps.push({
        head: "Pressure law",
        lines: ["p_1/T_1 = p_2/T_2 (volume and amount the same)", `${f1(first.p)} kPa / ${f0(T1)} K = p_2 / ${f0(s.T)} K`, `p_2 = ${f1(p2)} kPa (the sensor reads ${f1(s.p)} kPa)`],
      });
    }
  } else {
    steps.push({ head: "The law", lines: ["Record a reading: the working then predicts the reading now from it, using the law."] });
  }

  const pPa = s.p * 1000;
  const Vm3 = s.V * 1e-6;
  steps.push({
    head: "pV = nRT",
    lines: [
      `p = ${f1(s.p)} kPa = ${sci(pPa, 4)} Pa`,
      `V = ${f1(s.V)} cm³ = ${sci(Vm3, 3)} m³`,
      `n = pV / RT = (${sci(pPa, 4)})(${sci(Vm3, 3)}) / (8,31 × ${f0(s.T)})`,
      `n = ${sci((pPa * Vm3) / (R * s.T), 3)} mol`,
    ],
  });
  return steps;
}
