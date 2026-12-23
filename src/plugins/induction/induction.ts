// Electromagnetic induction for the G12 practicals: a bar magnet moved along a
// coil's axis (EM-04), dropped through coils of 200, 400 and 800 turns
// (EM-05), and two coils on an iron ring (EM-06).
//
// The magnet is a magnetic dipole on the coil's axis. The flux through one
// circular turn of radius a, a distance u from the dipole, is
// μ₀m a² / (2(a² + u²)^{3/2}); spreading N turns evenly along a coil of length L
// and adding them up gives the flux linkage
//   NΦ = (μ₀mN / 2L) · S(z),  S(z) = u₁/√(a² + u₁²) + u₂/√(a² + u₂²),
// with u₁ = L/2 − z and u₂ = L/2 + z, z the magnet's distance from the coil's
// centre along the axis. The emf is Faraday's law, emf = −Δ(NΦ)/Δt =
// −(μ₀mN/2L) · S′(z) · v. Nothing here is fitted to an exam number: the magnet's
// strength is chosen so the 200-turn coil's first peak is about 0,3 V, as the
// practical book's sample data has it.

import { formatFixed } from "../numbers";

export const MU0 = 4e-7 * Math.PI;
export const G = 9.8;

export interface Coil {
  turns: number;
  /** Radius of a turn, m. */
  radius: number;
  /** Length along the axis, m. */
  length: number;
}

/** S(z): how much of the dipole's flux the coil links, 0 far away and largest (just under 2) with the magnet at the centre. */
export function linkShape(z: number, coil: Pick<Coil, "radius" | "length">): number {
  const a = coil.radius;
  const u1 = coil.length / 2 - z;
  const u2 = coil.length / 2 + z;
  return u1 / Math.hypot(a, u1) + u2 / Math.hypot(a, u2);
}

/** dS/dz, worked exactly: d/du [u/√(a² + u²)] = a²/(a² + u²)^{3/2}. */
export function linkSlope(z: number, coil: Pick<Coil, "radius" | "length">): number {
  const a2 = coil.radius ** 2;
  const u1 = coil.length / 2 - z;
  const u2 = coil.length / 2 + z;
  return -a2 / (a2 + u1 * u1) ** 1.5 + a2 / (a2 + u2 * u2) ** 1.5;
}

/**
 * The flux linkage NΦ, Wb, of a dipole of moment `moment` (A·m²; positive when
 * its N-pole points along +z) a distance z from the coil's centre.
 */
export function linkage(z: number, moment: number, coil: Coil): number {
  return ((MU0 * moment * coil.turns) / (2 * coil.length)) * linkShape(z, coil);
}

/** The emf induced, V: emf = −Δ(NΦ)/Δt, with the magnet at z moving at v (m·s⁻¹, along +z). */
export function emfAt(z: number, v: number, moment: number, coil: Coil): number {
  return -((MU0 * moment * coil.turns) / (2 * coil.length)) * linkSlope(z, coil) * v;
}

// ---------- the magnets and coils of the practicals ----------

export interface Magnet {
  id: string;
  name: string;
  /** Magnetic moment, A·m². */
  moment: number;
}

export const MAGNETS: Magnet[] = [
  { id: "weak", name: "The weaker magnet", moment: 1.5 },
  { id: "standard", name: "The magnet", moment: 3 },
  { id: "strong", name: "The stronger magnet", moment: 6 },
];

export function magnetById(id: string): Magnet {
  return MAGNETS.find((m) => m.id === id) ?? MAGNETS[1];
}

/** EM-04's coil turns to choose from, evenly spaced on the slider. */
export const PUSH_TURNS = [100, 200, 300, 400, 500, 1000];
/** EM-04's coil: the same size whatever its turns, so only N changes. */
export const PUSH_COIL = { radius: 0.025, length: 0.08 };

export function pushCoil(turns: number): Coil {
  return { turns, ...PUSH_COIL };
}

/** The galvanometer's full-scale ranges for EM-04, V: switched by hand. */
export const PUSH_RANGES = [0.15, 1.5];
/** Below this emf, V, there are no induced poles, arrows or moving charges. */
export const SHOWN_EMF = 0.003;

/** EM-05's coils: 200, 400 and 800 turns, the same size, so only N changes. */
export const DROP_TURNS = [200, 400, 800];
export const DROP_COIL = { radius: 0.02, length: 0.04 };

export function dropCoil(turns: number): Coil {
  return { turns, ...DROP_COIL };
}

/** A bar magnet's length, m: the dipole sits at its middle. */
export const MAGNET_LENGTH = 0.05;

// ---------- EM-04: pushing the magnet in and pulling it out ----------

/** How far out the magnet starts, m from the coil's centre (its centre to the coil's). */
export const PUSH_FAR = 0.3;
/** Pushed fully in: the magnet's centre at the coil's centre. */
export const PUSH_IN = 0;

export type Move = "push" | "pull";
export type Speed = "slow" | "fast";

/** How long a push or a pull takes, s. */
export const MOVE_TIME: Record<Speed, number> = { slow: 1.2, fast: 0.4 };

/**
 * Where a scripted move has the magnet after time t: a smooth start and stop
 * (a half-cosine), so the speed peaks halfway. Positions are on the horizontal
 * axis, negative to the left of the coil's centre where the magnet waits.
 */
export function movePosition(move: Move, speed: Speed, t: number, from: number): number {
  const T = MOVE_TIME[speed];
  const k = Math.min(1, Math.max(0, t / T));
  const s = (1 - Math.cos(Math.PI * k)) / 2;
  const to = move === "push" ? -PUSH_IN : -PUSH_FAR;
  return from + (to - from) * s;
}

/** A scripted move lasts this long, s: the move, and half a second after it to see the needle settle. */
export function moveDuration(_move: Move, speed: Speed): number {
  return MOVE_TIME[speed] + 0.5;
}

/**
 * Where a magnet at x rests, relative to EM-04's coil: wholly inside it, wholly
 * outside it, or part-way in. The 1e-9 allows for rounding at the edges.
 */
export function restingPlace(x: number): "inside the coil" | "part-way into the coil" | "outside the coil" {
  const half = PUSH_COIL.length / 2;
  const magnetHalf = MAGNET_LENGTH / 2;
  const tol = 1e-9;
  if (Math.abs(x) + magnetHalf <= half + tol) return "inside the coil";
  if (Math.abs(x) - magnetHalf >= half - tol) return "outside the coil";
  return "part-way into the coil";
}

/**
 * How the (+) charges move round the loops, turns per second, signed: positive
 * is up the front of the coil. The current is proportional to the emf (a fixed
 * resistance), but the speed follows its square root, so a small current still
 * visibly moves; it is capped at 4 turns a second from 1.5 V up. Zero below
 * SHOWN_EMF, where nothing is shown.
 */
export function chargeRate(emf: number): number {
  if (Math.abs(emf) < SHOWN_EMF) return 0;
  return -Math.sign(emf) * 4 * Math.sqrt(Math.min(Math.abs(emf), 1.5) / 1.5);
}

/** How many (+) charges go round the front of the coil, at each stop of PUSH_TURNS: 2 for 100 turns, rising to 7 for 1 000. */
const CHARGE_STOPS: Array<[number, number]> = [
  [100, 2],
  [200, 3],
  [300, 4],
  [400, 5],
  [500, 6],
  [1000, 7],
];

/**
 * How many (+) charges to show for a coil of N turns. Between two stops the
 * count is rounded from a straight line; below 100 turns or above 1 000 it is
 * held at 2 or 7, so the answer is always between 2 and 7.
 */
export function chargeCount(turns: number): number {
  const first = CHARGE_STOPS[0];
  const last = CHARGE_STOPS[CHARGE_STOPS.length - 1];
  if (turns <= first[0]) return first[1];
  if (turns >= last[0]) return last[1];
  for (let i = 0; i < CHARGE_STOPS.length - 1; i++) {
    const [t0, n0] = CHARGE_STOPS[i];
    const [t1, n1] = CHARGE_STOPS[i + 1];
    if (turns <= t1) return Math.round(n0 + ((turns - t0) / (t1 - t0)) * (n1 - n0));
  }
  return last[1];
}

/**
 * The induced pole at the coil's end facing the magnet (Lenz's law), from the
 * rate of change of the linkage measured along the direction pointing from
 * the magnet into the coil: an increase makes that end repel (the same pole as
 * the one approaching), a decrease makes it attract.
 */
export function nearEndPole(dLinkageTowardsCoil: number): "N" | "S" | null {
  if (Math.abs(dLinkageTowardsCoil) < 1e-12) return null;
  return dLinkageTowardsCoil > 0 ? "N" : "S";
}

// ---------- EM-05: dropping the magnet through a coil ----------

export interface DropSetup {
  turns: number;
  moment: number;
  /** From the magnet's lower end to the top of the coil, m. */
  height: number;
}

export interface DropSample {
  t: number;
  /** The magnet's centre, m above the coil's centre. */
  z: number;
  emf: number;
}

export interface DropRun {
  samples: DropSample[];
  /** The first peak (the magnet entering), V, with its sign; and when. */
  first: { emf: number; t: number };
  second: { emf: number; t: number };
  /** When the magnet's centre passes the coil's centre, s. */
  middle: number;
  /** When the run ends: the magnet well clear below the coil, s. */
  end: number;
}

/** The magnet's centre when it is let go, m above the coil's centre. */
export function releaseZ(setup: Pick<DropSetup, "height">): number {
  return DROP_COIL.length / 2 + setup.height + MAGNET_LENGTH / 2;
}

/**
 * A drop, N-pole down (so the moment points down, −z), sampled at 1 000 samples
 * a second as the practical's voltage sensor would. The magnet falls freely:
 * the magnetic braking on it is far smaller than its weight.
 */
export function dropRun(setup: DropSetup, rate = 1000): DropRun {
  const coil = dropCoil(setup.turns);
  const z0 = releaseZ(setup);
  const zEnd = -DROP_COIL.length / 2 - 0.12;
  const end = Math.sqrt((2 * (z0 - zEnd)) / G);
  const middle = Math.sqrt((2 * z0) / G);
  const samples: DropSample[] = [];
  const n = Math.ceil(end * rate);
  for (let i = 0; i <= n; i++) {
    const t = i / rate;
    const z = z0 - 0.5 * G * t * t;
    samples.push({ t, z, emf: emfAt(z, -G * t, -setup.moment, coil) });
  }
  const before = samples.filter((s) => s.t <= middle);
  const after = samples.filter((s) => s.t > middle);
  const peak = (xs: DropSample[]) => xs.reduce((best, s) => (Math.abs(s.emf) > Math.abs(best.emf) ? s : best), xs[0] ?? { t: 0, z: 0, emf: 0 });
  const p1 = peak(before);
  const p2 = peak(after);
  return { samples, first: { emf: p1.emf, t: p1.t }, second: { emf: p2.emf, t: p2.t }, middle, end };
}

/** Where the magnet is at time t of a drop, m above the coil's centre. */
export function dropZ(setup: Pick<DropSetup, "height">, t: number): number {
  return releaseZ(setup) - 0.5 * G * t * t;
}

/**
 * A real drop is never quite the same twice: the hand lets go a few millimetres
 * higher or lower. `jitter` (−1 to 1) moves the release up to ±3 mm.
 */
export const RELEASE_SPREAD = 0.003;

export function trialSetup(setup: DropSetup, jitter: number): DropSetup {
  return { ...setup, height: Math.max(0, setup.height + jitter * RELEASE_SPREAD) };
}

export interface Trial {
  turns: number;
  /** The first peak's size, V (as the practical reads it, without its sign). */
  peak: number;
  magnetId: string;
  /** Drop height, m. */
  height: number;
}

export interface TrialRow {
  turns: number;
  peaks: number[];
  average: number | null;
}

/** The results table: one row per coil, its trials in order and their average. */
export function trialTable(trials: Trial[]): TrialRow[] {
  return DROP_TURNS.map((turns) => {
    const peaks = trials.filter((t) => t.turns === turns).map((t) => t.peak);
    return { turns, peaks, average: peaks.length ? peaks.reduce((a, b) => a + b, 0) / peaks.length : null };
  });
}

/** True when every trial used the same magnet and height: a fair test of N alone. */
export function fairTest(trials: Trial[]): boolean {
  return trials.every((t) => t.magnetId === trials[0].magnetId && Math.abs(t.height - trials[0].height) < 1e-9);
}

/** The gradient of the best straight line through the origin, Σxy/Σx², for average peak emf against N. */
export function gradientThroughOrigin(points: Array<[number, number]>): number | null {
  const sxx = points.reduce((s, [x]) => s + x * x, 0);
  return sxx > 0 ? points.reduce((s, [x, y]) => s + x * y, 0) / sxx : null;
}

/** What the graph of average peak emf against N shows, from the gradient and the number of coils plotted. */
export function dropGraphText(fair: boolean, gradient: number | null, coils: number): string {
  if (!fair) return "The trials weren't a fair test, so this graph shows nothing about N alone: use the same magnet and drop height.";
  return gradient !== null && coils >= 2
    ? `A straight line through the origin: the peak emf is directly proportional to N. Gradient ${formatFixed(gradient * 1000, 2)} × 10⁻³ V per turn.`
    : "Plot the average peak emf against N: a straight line through the origin shows the peak emf is directly proportional to N.";
}

// ---------- EM-06: mutual induction on an iron ring ----------

export type Supply = "dc" | "ac";

export interface RingSetup {
  supply: Supply;
  /** The primary's steady current with the switch closed, A (6 V across 3 Ω). */
  current: number;
  /** The mutual inductance between the coils, H. */
  mutual: number;
  /** The primary's time constant L/R as the current grows, s. */
  rise: number;
  /** How fast the current collapses when the switch opens (the spark across it), s. */
  fall: number;
  /** The AC supply's frequency, Hz — slowed right down so the needle can follow it. */
  frequency: number;
}

export const RING: RingSetup = { supply: "dc", current: 2, mutual: 0.05, rise: 0.25, fall: 0.04, frequency: 1 };

/**
 * The primary current at time `since` after the switch last changed, A, with
 * `from` the current at that moment: it grows towards its steady value
 * (closed) or dies away (open), exponentially.
 */
export function dcCurrent(closed: boolean, since: number, from: number, r: RingSetup = RING): number {
  return closed ? r.current + (from - r.current) * Math.exp(-since / r.rise) : from * Math.exp(-since / r.fall);
}

/** Its rate of change, A·s⁻¹. */
export function dcCurrentRate(closed: boolean, since: number, from: number, r: RingSetup = RING): number {
  return closed ? ((r.current - from) / r.rise) * Math.exp(-since / r.rise) : (-from / r.fall) * Math.exp(-since / r.fall);
}

/** The AC primary current at time t, A: I = I_max sin(2πft). */
export function acCurrent(t: number, r: RingSetup = RING): number {
  return r.current * Math.sin(2 * Math.PI * r.frequency * t);
}

export function acCurrentRate(t: number, r: RingSetup = RING): number {
  return r.current * 2 * Math.PI * r.frequency * Math.cos(2 * Math.PI * r.frequency * t);
}

/** The emf induced in the secondary, V: emf = −M ΔI/Δt (the changing flux in the ring, Faraday's law). */
export function secondaryEmf(rate: number, r: RingSetup = RING): number {
  return -r.mutual * rate;
}

/** Why the galvanometer on the ring did what it did, for the action in the log. */
export function ringExplanation(action: string): string {
  if (action === "Switch closed")
    return "Closing the switch: the current in the primary grows from zero, so the flux in the iron ring grows. The changing flux passes through the secondary, inducing an emf (Faraday's law): the needle kicks one way, then returns to zero.";
  if (/held/.test(action)) return "With the switch held closed the primary's current is steady, so the flux in the ring is steady: no change of flux, no emf. The needle stays at zero.";
  if (/opened/.test(action))
    return "Opening the switch: the current — and the flux in the ring — collapses, so the flux through the secondary decreases. The needle kicks the other way, and harder, because the flux dies away faster than it grew.";
  return "With AC the primary's current, and so the flux in the ring, changes all the time and keeps reversing: the emf in the secondary never stops, and the needle swings from side to side. That is why a transformer needs AC: steady DC makes no changing flux.";
}
