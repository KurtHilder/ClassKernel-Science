// Energy on a Track: a cart rolling on a track whose shape you set. For G10,
// with no friction its mechanical energy Ep + Ek stays the same; for G12,
// friction does negative work and W_nc = ΔEk + ΔEp. The track is a smooth
// curve through seven points spread evenly along it (each point's height can
// be dragged), so its height is a function of the horizontal distance x.
//
// The cart's speed comes from its energy (Ek = Em − mgh), so with no friction
// the mechanical energy is exact, not just nearly kept. Friction is
// f = μmg·cos θ along the track, so the work it does is μmg × the horizontal
// distance moved: the centripetal part of the normal force is left out.

import { formatFixed, formatNumber } from "../numbers";
import type { MemoStep } from "../shared/SimControls";

/** g on the data sheet, m·s⁻². */
export const G = 9.8;
/** The track's horizontal length, m. */
export const LENGTH = 10;
/** The highest a point can be dragged, m. */
export const MAX_H = 6;
/** Points on the track. */
export const POINTS = 7;

export type Grade = "g10" | "g12";
export type PresetId = "valley" | "two-valleys" | "ramp" | "hill" | "custom";

export const PRESETS: Array<{ id: Exclude<PresetId, "custom">; name: string; heights: number[]; release: number }> = [
  { id: "valley", name: "A valley", heights: [5, 2.2, 0.6, 0.3, 0.6, 2.2, 5], release: 0.2 },
  { id: "two-valleys", name: "Two valleys", heights: [5, 1.6, 0.4, 2.6, 0.4, 1.6, 4.4], release: 0.2 },
  { id: "ramp", name: "A ramp and a flat", heights: [5, 3.4, 1.2, 0.3, 0.3, 0.3, 0.3], release: 0.2 },
  { id: "hill", name: "A hill too high?", heights: [3.5, 1.2, 0.3, 4.2, 0.3, 1.2, 3.5], release: 0.2 },
];

export interface TrackParams {
  grade: Grade;
  preset: PresetId;
  /** The seven points' heights, m. */
  heights: number[];
  /** The cart's mass, kg. */
  mass: number;
  /** The coefficient of kinetic friction (G12 only; none in G10). */
  friction: number;
  /** Where the cart is let go from rest, m along. */
  release: number;
}

export const LIMITS = { mass: [0.5, 10], friction: [0, 0.3], release: [0, LENGTH] } as const;

export const DEFAULT_PARAMS: TrackParams = { grade: "g10", preset: "valley", heights: [...PRESETS[0].heights], mass: 2, friction: 0.05, release: 0.2 };

/** The friction acting: none at all in G10. */
export function frictionOf(p: TrackParams): number {
  return p.grade === "g10" ? 0 : p.friction;
}

export const pointX = (i: number) => (i * LENGTH) / (POINTS - 1);

export interface Track {
  y(x: number): number;
  /** dy/dx. */
  slope(x: number): number;
}

/**
 * The smooth curve through the points: a monotone cubic (Fritsch–Carlson),
 * so it never dips below or rises above its points between them.
 */
export function makeTrack(heights: number[]): Track {
  const n = heights.length;
  const h = LENGTH / (n - 1);
  const d = heights.slice(1).map((y, i) => (y - heights[i]) / h);
  const m: number[] = heights.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  const seg = (x: number) => {
    const xc = Math.max(0, Math.min(LENGTH, x));
    const i = Math.min(n - 2, Math.floor(xc / h));
    return { i, t: (xc - i * h) / h };
  };
  return {
    y(x) {
      const { i, t } = seg(x);
      const t2 = t * t;
      const t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * heights[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * heights[i + 1] + (t3 - t2) * h * m[i + 1];
    },
    slope(x) {
      const { i, t } = seg(x);
      const t2 = t * t;
      return ((6 * t2 - 6 * t) * heights[i] + (3 * t2 - 4 * t + 1) * h * m[i] + (-6 * t2 + 6 * t) * heights[i + 1] + (3 * t2 - 2 * t) * h * m[i + 1]) / h;
    },
  };
}

export interface Sample {
  t: number;
  x: number;
  ep: number;
  ek: number;
  /** Energy taken by friction so far, J. */
  lost: number;
}

export interface Run {
  x: number;
  /** +1 moving towards larger x, −1 the other way. */
  dir: 1 | -1;
  /** Mechanical energy now, J. */
  E: number;
  /** Mechanical energy at the release, J. */
  E0: number;
  /** Height at the release, m. */
  h0: number;
  /** Energy taken by friction so far, J (the magnitude of W_nc). */
  lost: number;
  t: number;
  /** Stopped for good: friction holds it still. */
  stopped: boolean;
  history: Sample[];
}

/** How often the graphs' history is sampled, s, and for how long. */
export const SAMPLE = 0.05;
export const HISTORY = 40;

export function startRun(p: TrackParams, track: Track): Run {
  const x = Math.max(0, Math.min(LENGTH, p.release));
  const y = track.y(x);
  const E = p.mass * G * y;
  const s = track.slope(x);
  const run: Run = { x, dir: s > 0 ? -1 : 1, E, E0: E, h0: y, lost: 0, t: 0, stopped: false, history: [] };
  // Released where friction can hold it (or on the flat): it stays put.
  if (Math.abs(s) <= frictionOf(p) || Math.abs(s) < 1e-9) run.stopped = true;
  run.history.push(sampleOf(run, p, track));
  return run;
}

function sampleOf(run: Run, p: TrackParams, track: Track): Sample {
  const ep = p.mass * G * track.y(run.x);
  return { t: run.t, x: run.x, ep, ek: Math.max(0, run.E - ep), lost: run.lost };
}

/** The cart's speed now, from its energy, m·s⁻¹. */
export function speedOf(run: Run, p: TrackParams, track: Track): number {
  return Math.sqrt(Math.max(0, (2 * (run.E - p.mass * G * track.y(run.x))) / p.mass));
}

const STEP = 0.001;

/** Move the cart on by dt seconds, in 1 ms steps. */
export function step(run: Run, p: TrackParams, track: Track, dt: number) {
  const mu = frictionOf(p);
  const m = p.mass;
  let left = dt;
  while (left > 1e-9 && !run.stopped) {
    const h = Math.min(STEP, left);
    left -= h;
    const s = track.slope(run.x);
    const root = Math.sqrt(1 + s * s);
    const sin = s / root;
    const cos = 1 / root;
    let v = run.dir * speedOf(run, p, track);
    // At a turning point (or released from rest): gravity starts it downhill, unless friction holds it.
    if (Math.abs(v) < 1e-6) {
      if (Math.abs(s) <= mu || Math.abs(s) < 1e-9) {
        run.stopped = true;
        break;
      }
      run.dir = s > 0 ? -1 : 1;
      v = 0;
    }
    // Along the track: gravity's component, and friction against the motion.
    const a = -G * sin - run.dir * mu * G * cos;
    const vNew = v + a * h;
    if (v !== 0 && Math.sign(vNew) !== run.dir) {
      // It stops within this step: move to where it stops, with nothing left as Ek; then
      // friction holds it there, or gravity starts it back the other way.
      const x = Math.max(0, Math.min(LENGTH, run.x + ((-v * v) / (2 * a)) * cos));
      const ep = m * G * track.y(x);
      if (ep <= run.E) {
        // With no friction the energy is kept exactly (the tiny gap is rounding).
        if (mu > 0) {
          run.lost += run.E - ep;
          run.E = ep;
        }
        run.x = x;
      }
      const sx = track.slope(run.x);
      if (Math.abs(sx) <= mu || Math.abs(sx) < 1e-9) run.stopped = true;
      else run.dir = sx > 0 ? -1 : 1;
      run.t += h;
      continue;
    }
    const ds = v * h + 0.5 * a * h * h;
    let x = run.x + ds * cos;
    let bounced = false;
    // The buffers at the ends: an elastic bounce.
    if (x < 0 || x > LENGTH) {
      x = Math.max(0, Math.min(LENGTH, x));
      bounced = true;
    }
    const loss = mu * m * G * Math.abs(x - run.x);
    const E = run.E - loss;
    if (E < m * G * track.y(x)) {
      // The step would need more energy than it has (a turning point's last sliver): stay, and turn.
      run.dir = run.dir === 1 ? -1 : 1;
      run.E = Math.max(run.E, m * G * track.y(run.x));
    } else {
      run.lost += loss;
      run.E = E;
      run.x = x;
      if (bounced) run.dir = run.dir === 1 ? -1 : 1;
      else if (v === 0 && vNew !== 0) run.dir = vNew > 0 ? 1 : -1;
    }
    run.t += h;
    if (run.t - run.history[run.history.length - 1].t >= SAMPLE - 1e-9 && run.t <= HISTORY) run.history.push(sampleOf(run, p, track));
  }
}

export interface Energies {
  h: number;
  v: number;
  ep: number;
  ek: number;
  em: number;
  /** W_nc: the work done by friction, negative (J). */
  wnc: number;
}

export function energiesOf(run: Run, p: TrackParams, track: Track): Energies {
  const h = track.y(run.x);
  const ep = p.mass * G * h;
  const ek = Math.max(0, run.E - ep);
  return { h, v: Math.sqrt((2 * ek) / p.mass), ep, ek, em: ep + ek, wnc: -run.lost };
}

// ---------- the working ----------

/** A number with a true minus sign: "−18,6". */
export const signed = (x: number, decimals = 1) => formatFixed(x, decimals).replace(/^-/, "−");
const J = (e: number) => `${signed(e)} J`;
const f2 = (x: number) => formatFixed(x, 2);

/** The words under the picture while friction takes energy (G12); the numbers as they are to be printed. */
export function frictionNow(wnc: string, E0: string, em: string): string {
  return `Friction does negative work all the way: so far W_{nc} = ${wnc} J, so E_m has fallen from ${E0} J to ${em} J. That follows from the work–energy theorem: W_{nc} = ΔE_k + ΔE_p. Each swing ends lower, until friction holds the cart where the slope is gentle enough.`;
}

export function memo(run: Run, p: TrackParams, track: Track): MemoStep[] {
  const e = energiesOf(run, p, track);
  const m = formatNumber(p.mass, 2);
  const steps: MemoStep[] = [
    {
      head: "Let go from rest",
      lines: [`E_p = mgh = (${m})(9,8)(${f2(run.h0)}) = ${J(run.E0)}`, "E_k = 0 J", `E_m = E_p + E_k = ${J(run.E0)}`],
    },
  ];
  if (p.grade === "g10") {
    steps.push({
      head: "Now",
      lines: [
        `E_p = mgh = (${m})(9,8)(${f2(e.h)}) = ${J(e.ep)}`,
        `No friction, so E_m stays ${J(run.E0)}: E_k = E_m − E_p = ${J(run.E0)} − ${J(e.ep)} = ${J(e.ek)}`,
        `E_k = ½mv², so v = √(2E_k/m) = √(2 × ${formatNumber(e.ek, 1)} ÷ ${m}) = ${formatNumber(e.v, 2)} m·s⁻¹`,
      ],
    });
  } else {
    steps.push({
      head: "Now",
      lines: [`h = ${f2(e.h)} m, v = ${formatNumber(e.v, 2)} m·s⁻¹`, `E_p = mgh = ${J(e.ep)}, E_k = ½mv² = ${J(e.ek)}`],
    });
    steps.push({
      head: "The work done by friction",
      lines: [
        "W_{nc} = ΔE_k + ΔE_p",
        `ΔE_k = ½mv_f² − ½mv_i² = ${J(e.ek)} − 0 = ${J(e.ek)}`,
        `ΔE_p = mgh_f − mgh_i = ${J(e.ep)} − ${J(run.E0)} = ${J(e.ep - run.E0)}`,
        `W_{nc} = ${J(e.ek)} + (${J(e.ep - run.E0)}) = ${J(e.ek + e.ep - run.E0)}`,
        frictionOf(p) > 0
          ? `Friction did ${J(run.lost)} of negative work: that much mechanical energy became heat and sound.`
          : "No friction (μ = 0), so W_{nc} = 0 and the mechanical energy is conserved.",
      ],
    });
  }
  return steps;
}
