// Refraction and TIR: the physics behind four set-ups. Snell's law at a flat
// boundary, with the critical angle and total internal reflection; the
// semicircular block practical, whose sin–sin graph gives the refractive
// index; an optical fibre, which keeps light in by TIR; and a prism, which
// spreads white light because n depends on the wavelength. Angles are in
// degrees, measured from the normal.

import { formatNumber } from "../numbers";
import type { MemoStep } from "../shared/SimControls";

export type Setup = "flat" | "block" | "fibre" | "prism";

export const SETUPS: Array<{ id: Setup; name: string }> = [
  { id: "flat", name: "A boundary" },
  { id: "block", name: "Semicircular block" },
  { id: "fibre", name: "Optical fibre" },
  { id: "prism", name: "Prism" },
];

export interface Medium {
  id: string;
  name: string;
  n: number;
}

/** Refractive indices for yellow light, as textbooks give them. */
export const MEDIA: Medium[] = [
  { id: "air", name: "Air", n: 1.0 },
  { id: "water", name: "Water", n: 1.33 },
  { id: "perspex", name: "Perspex", n: 1.49 },
  { id: "glass", name: "Glass", n: 1.5 },
  { id: "diamond", name: "Diamond", n: 2.42 },
];

export const mediumById = (id: string): Medium => MEDIA.find((m) => m.id === id) ?? MEDIA[0];

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** The angle of refraction, or null for total internal reflection. */
export function snell(n1: number, n2: number, theta1: number): number | null {
  const s = (n1 / n2) * Math.sin(rad(theta1));
  if (s > 1 + 1e-12) return null;
  return deg(Math.asin(Math.min(1, s)));
}

/** The critical angle going from n1 into n2, or null when n1 ≤ n2 (there isn't one). */
export function criticalAngle(n1: number, n2: number): number | null {
  return n1 > n2 ? deg(Math.asin(n2 / n1)) : null;
}

/**
 * The fraction of the light reflected (Fresnel's equations, for unpolarised
 * light): for how bright the reflected ray is drawn. 1 in TIR.
 */
export function reflectance(n1: number, n2: number, theta1: number): number {
  const t2 = snell(n1, n2, theta1);
  if (t2 === null) return 1;
  const ci = Math.cos(rad(theta1));
  const ct = Math.cos(rad(t2));
  const rs = ((n1 * ci - n2 * ct) / (n1 * ci + n2 * ct)) ** 2;
  const rp = ((n1 * ct - n2 * ci) / (n1 * ct + n2 * ci)) ** 2;
  return (rs + rp) / 2;
}

// ---------- the semicircular block ----------

/**
 * "flat": the light goes from the air into the block's flat face (it leaves
 * through the curved side along a radius, undeviated). "curved": it comes in
 * through the curved side, aimed at the centre, and meets the flat face from
 * inside the glass — where the critical angle and TIR happen.
 */
export type BlockWay = "flat" | "curved";

export interface BlockReading {
  /** The angle in the air, degrees. */
  air: number;
  /** The angle in the glass, degrees. */
  glass: number;
}

/** The angles in the air and in the glass for the block now; air is null in TIR. */
export function blockAngles(way: BlockWay, n: number, angle: number): { air: number | null; glass: number } {
  if (way === "flat") return { air: angle, glass: snell(1, n, angle)! };
  return { air: snell(n, 1, angle), glass: angle };
}

/** The gradient of sin(air) against sin(glass), through the origin: the refractive index. */
export function blockGradient(readings: BlockReading[]): number | null {
  const pts = readings.filter((r) => r.glass > 0).map((r) => [Math.sin(rad(r.glass)), Math.sin(rad(r.air))]);
  if (!pts.length) return null;
  const sxy = pts.reduce((a, [x, y]) => a + x * y, 0);
  const sxx = pts.reduce((a, [x]) => a + x * x, 0);
  return sxx > 0 ? sxy / sxx : null;
}

// ---------- the optical fibre ----------

export interface FibreState {
  /** The angle inside the core from the fibre's axis, degrees. */
  inside: number;
  /** The angle at which the light meets the core's wall, from its normal. */
  wall: number;
  critical: number | null;
  /** The widest entry angle that is still kept in. */
  acceptance: number;
  trapped: boolean;
}

export function fibreOf(entry: number, core: number, cladding: number): FibreState {
  const inside = snell(1, core, entry)!;
  const wall = 90 - inside;
  const critical = criticalAngle(core, cladding);
  const na = Math.sqrt(Math.max(0, core * core - cladding * cladding));
  const acceptance = na >= 1 ? 90 : deg(Math.asin(na));
  return { inside, wall, critical, acceptance, trapped: critical !== null && wall > critical };
}

// ---------- the prism ----------

/** Seven colours of white light, with their wavelengths in nm. */
export const COLOURS: Array<{ name: string; nm: number; screen: string }> = [
  { name: "red", nm: 700, screen: "#e53935" },
  { name: "orange", nm: 620, screen: "#fb8c00" },
  { name: "yellow", nm: 580, screen: "#fdd835" },
  { name: "green", nm: 530, screen: "#43a047" },
  { name: "blue", nm: 470, screen: "#1e88e5" },
  { name: "indigo", nm: 440, screen: "#3949ab" },
  { name: "violet", nm: 410, screen: "#8e24aa" },
];

/** Crown glass's refractive index at a wavelength (Cauchy's formula); `spread` exaggerates how much it varies. */
export function prismIndex(nm: number, spread = 1): number {
  const A = 1.5046;
  const B = 4200;
  return A + (B * spread) / (nm * nm) - (B * (spread - 1)) / (580 * 580);
}

export type Pt = [number, number];

export interface RayPath {
  points: Pt[];
  /** The direction it leaves in (unit vector), or null if it is still inside when tracing stops. */
  out: Pt | null;
  /** It was totally internally reflected somewhere. */
  tir: boolean;
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const norm = (a: Pt): Pt => {
  const r = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / r, a[1] / r];
};

/**
 * Trace a ray through a convex polygon of index n in air (scene units, y
 * down), refracting at each face or reflecting totally.
 */
export function traceThrough(poly: Pt[], n: number, start: Pt, dir: Pt, maxHits = 8): RayPath {
  const points: Pt[] = [start];
  let p = start;
  let d = norm(dir);
  let inside = false;
  let tir = false;
  for (let k = 0; k < maxHits; k++) {
    // The nearest face ahead.
    let best: { t: number; i: number } | null = null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const e = sub(b, a);
      const den = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(den) < 1e-12) continue;
      const w = sub(a, p);
      const t = (w[0] * e[1] - w[1] * e[0]) / den;
      const u = (w[0] * d[1] - w[1] * d[0]) / den;
      if (t > 1e-7 && u >= -1e-9 && u <= 1 + 1e-9 && (!best || t < best.t)) best = { t, i };
    }
    if (!best) return { points, out: d, tir };
    p = [p[0] + d[0] * best.t, p[1] + d[1] * best.t];
    points.push(p);
    const a = poly[best.i];
    const b = poly[(best.i + 1) % poly.length];
    // The face's normal, turned to face the oncoming ray.
    let nrm = norm([b[1] - a[1], -(b[0] - a[0])]);
    if (dot(nrm, d) > 0) nrm = [-nrm[0], -nrm[1]];
    const [n1, n2] = inside ? [n, 1] : [1, n];
    const ci = -dot(nrm, d);
    const eta = n1 / n2;
    const kk = 1 - eta * eta * (1 - ci * ci);
    if (kk < 0) {
      tir = true;
      d = [d[0] + 2 * ci * nrm[0], d[1] + 2 * ci * nrm[1]];
    } else {
      d = norm([eta * d[0] + (eta * ci - Math.sqrt(kk)) * nrm[0], eta * d[1] + (eta * ci - Math.sqrt(kk)) * nrm[1]]);
      inside = !inside;
      if (!inside) return { points, out: d, tir };
    }
  }
  return { points, out: null, tir };
}

/** The angle, degrees, between the way a ray went in and the way it came out. */
export function deviation(dirIn: Pt, out: Pt | null): number | null {
  if (!out) return null;
  const a = norm(dirIn);
  return deg(Math.acos(Math.max(-1, Math.min(1, dot(a, out)))));
}

// ---------- the working ----------

const a1 = (x: number) => `${formatNumber(x, 1)}°`;
const n2d = (x: number) => formatNumber(x, 2);

export function flatMemo(n1: number, n2: number, theta1: number): MemoStep[] {
  const t2 = snell(n1, n2, theta1);
  const c = criticalAngle(n1, n2);
  const steps: MemoStep[] = [
    {
      head: "Snell's law",
      lines: [
        "n_1 sin θ_1 = n_2 sin θ_2",
        `(${n2d(n1)}) sin ${a1(theta1)} = (${n2d(n2)}) sin θ_2`,
        t2 === null ? `sin θ_2 = ${formatNumber((n1 / n2) * Math.sin(rad(theta1)), 3)}: more than 1, so there is no refracted ray.` : `sin θ_2 = ${formatNumber((n1 / n2) * Math.sin(rad(theta1)), 3)}, so θ_2 = ${a1(t2)}`,
      ],
    },
  ];
  steps.push({
    head: "The critical angle",
    lines:
      c === null
        ? ["The second medium isn't optically less dense (n_2 ≥ n_1), so there is no critical angle."]
        : [`sin θ_c = n_2/n_1 = ${n2d(n2)}/${n2d(n1)}, so θ_c = ${a1(c)}`, theta1 > c ? `θ_1 = ${a1(theta1)} is more than θ_c: total internal reflection.` : `θ_1 = ${a1(theta1)} is less than θ_c: the light refracts out (and some reflects).`],
  });
  return steps;
}

export function blockMemo(n: number, readings: BlockReading[]): MemoStep[] {
  const g = blockGradient(readings);
  const c = criticalAngle(n, 1)!;
  const steps: MemoStep[] = [];
  // The last one taken at an angle: at 0° both sines are 0, and n can't be worked out from 0 ÷ 0.
  const r = readings.filter((x) => x.glass > 0).pop();
  if (r) {
    steps.push({
      head: "One reading",
      lines: [`n = sin θ_{air} / sin θ_{glass} = sin ${a1(r.air)} / sin ${a1(r.glass)} = ${formatNumber(Math.sin(rad(r.air)) / Math.sin(rad(r.glass)), 2)}`],
    });
  }
  steps.push({
    head: "The graph",
    lines: g === null ? ["Record readings to plot sin θ_{air} against sin θ_{glass}."] : [`sin θ_{air} against sin θ_{glass} is a straight line through the origin: its gradient is n = ${formatNumber(g, 2)}`],
  });
  steps.push({ head: "The critical angle", lines: [`sin θ_c = 1/n = 1/${n2d(n)}, so θ_c = ${a1(c)}`] });
  return steps;
}

export function fibreMemo(entry: number, core: number, cladding: number): MemoStep[] {
  const f = fibreOf(entry, core, cladding);
  const never = "The light goes straight along the axis and never meets the wall.";
  return [
    { head: "Into the core", lines: [`(1,00) sin ${a1(entry)} = (${n2d(core)}) sin θ, so θ = ${a1(f.inside)} from the axis`] },
    { head: "At the wall", lines: [entry === 0 ? never : `The light meets the wall at 90° − ${a1(f.inside)} = ${a1(f.wall)} from its normal.`] },
    {
      head: "The critical angle",
      lines:
        f.critical === null
          ? [`The cladding isn't optically less dense than the core, so there is no critical angle${entry === 0 ? "." : ": the light leaks out."}`]
          : [`sin θ_c = n_{cladding}/n_{core} = ${n2d(cladding)}/${n2d(core)}, so θ_c = ${a1(f.critical)}`, entry === 0 ? never : f.trapped ? `${a1(f.wall)} > θ_c: total internal reflection, every time. The light stays in.` : `${a1(f.wall)} < θ_c: the light refracts out into the cladding and is lost.`],
    },
  ];
}

/** `reflected`: how many of white light's colours are totally internally reflected at the second face. */
export function prismMemo(i: number, spread: number, reflected: "none" | "some" | "all" = "none"): MemoStep[] {
  const lines = [COLOURS[0], COLOURS[6]].map((c) => {
    const n = prismIndex(c.nm, spread);
    const r1 = snell(1, n, i)!;
    return `${c.name} (${c.nm} nm): n = ${formatNumber(n, 3)}, refracted at ${a1(r1)} into the glass`;
  });
  return [
    { head: "Dispersion", lines: ["The refractive index of glass is a little larger for shorter wavelengths, so violet light slows down more and bends more than red.", ...lines] },
    {
      head: "The spectrum",
      lines: [
        reflected === "all"
          ? "At this angle every colour is totally internally reflected at the second face: the light leaves through the bottom without a spectrum."
          : reflected === "some"
            ? "At this angle some colours are totally internally reflected at the second face and leave through the bottom; only the others go on to form a spectrum."
            : "Each colour bends by a different amount at both faces, so white light spreads into a spectrum: red is deviated least, violet most.",
      ],
    },
  ];
}
