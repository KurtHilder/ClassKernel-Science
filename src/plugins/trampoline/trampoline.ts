// A child bouncing on a trampoline, holding a teddy bear, who lets go of it:
// vertical projectile motion in one dimension (G12, Paper 1). Once let go,
// the teddy keeps the velocity it had in the child's hands and the only force
// on it is its weight, so it accelerates at g = 9,8 m·s⁻² downwards, whatever
// its mass and whether it is moving up or down. Air resistance is ignored.
//
// Up is positive throughout this module; the view turns it round when the
// teacher chooses down as positive. Positions are heights above the mat at
// rest: the child's feet and the base of the teddy, so each touches the mat
// at 0 m.
//
// The child bounces to the same height every time (the run starts at the top
// of a bounce). On the springy mat the mat is a spring (Hooke's law, F = ks):
// the child sinks in, slows, stops and is pushed back up, in simple harmonic
// motion about the point where the mat's force equals the weight, and leaves
// at the speed it arrived with. On the instant mat the velocity simply
// reverses at the moment of contact, as the papers' bouncing-ball graphs
// draw it. The real child's legs make up for the energy a real mat loses.
//
// The teddy is held out in front of the child (above the head or at the
// chest), so it falls beside the child onto the mat and never into them. The
// teddy is soft: it leaves the mat with about half the speed it arrived with,
// bouncing lower each time until it lies still. On the springy mat its
// landing is a short squash (a spring with damping, worked out numerically);
// on the instant mat its speed halves in an instant.

export const G = 9.8;
/** How stiff the mat is, N·m⁻¹: a 30 kg child bouncing 1,2 m high sinks about 0,5 m into it. */
export const MAT_K = 4000;
/** How high the mat is above the ground, m (for the drawing, and the warning when it would touch it). */
export const TRAMPOLINE_HEIGHT = 0.9;
/** How tall the child and the teddy are drawn, m. */
export const CHILD_HEIGHT = 1.3;
export const TEDDY_HEIGHT = 0.35;
/** The teddy keeps this fraction of its speed when it bounces on the mat. */
export const TEDDY_E = 0.5;
/** How long the soft teddy squashes into the mat on the springy mat, s. */
export const TEDDY_CONTACT = 0.12;
/** Below this speed, m·s⁻¹, the teddy no longer bounces (a bounce under 5 mm): it lies still. */
export const V_REST = 0.3;

export type Hold = "head" | "chest";
export type Mat = "springy" | "instant";
export type Release = "button" | "top" | "halfDown" | "touch" | "bottom" | "leave" | "halfUp";

/** How far above the child's feet the teddy's base is held, m. */
export const HOLD_HEIGHT: Record<Hold, number> = { head: 1.5, chest: 0.8 };

export const RELEASES: Array<{ id: Release; label: string; springyOnly?: boolean }> = [
  { id: "button", label: "When I press Let go" },
  { id: "top", label: "At the top of the bounce" },
  { id: "halfDown", label: "Halfway down" },
  { id: "touch", label: "Just as the feet touch the mat" },
  { id: "bottom", label: "At the lowest point, the mat stretched most", springyOnly: true },
  { id: "leave", label: "Just as the feet leave the mat" },
  { id: "halfUp", label: "Halfway up" },
];

export interface TrampParams {
  /** kg */
  childMass: number;
  teddyMass: number;
  /** How high the child's feet rise above the mat at the top of each bounce, m. */
  bounceHeight: number;
  hold: Hold;
  mat: Mat;
  release: Release;
}

export const DEFAULT_PARAMS: TrampParams = { childMass: 30, teddyMass: 0.5, bounceHeight: 1.2, hold: "head", mat: "springy", release: "button" };

/** The lowest point only exists on a mat that stretches; on the instant mat it is the moment of touching. */
export function releaseMode(p: TrampParams): Release {
  return p.release === "bottom" && p.mat === "instant" ? "touch" : p.release;
}

// ---------- the child ----------

export interface ChildCycle {
  /** The speed the child hits and leaves the mat with, m·s⁻¹: v² = 2gH. */
  v0: number;
  /** Time in the air for one bounce, s: 2v₀/g. */
  flight: number;
  /** Time on the mat, s (0 on the instant mat). */
  contact: number;
  /** One whole bounce, s. */
  period: number;
  /** The mat as a spring under this child: ω = √(k/m), the sag at rest s₀ = mg/k, the amplitude and the phase it is met at. */
  omega: number;
  s0: number;
  amp: number;
  phi: number;
  /** How far the mat stretches at the lowest point, m. */
  maxSqueeze: number;
  /** The mat's greatest upward force on the child, N, and the greatest upward acceleration, m·s⁻². */
  maxForce: number;
  maxAccel: number;
}

export function childCycle(p: TrampParams): ChildCycle {
  const v0 = Math.sqrt(2 * G * p.bounceHeight);
  const flight = (2 * v0) / G;
  if (p.mat === "instant") {
    return { v0, flight, contact: 0, period: flight, omega: 0, s0: 0, amp: 0, phi: 0, maxSqueeze: 0, maxForce: 0, maxAccel: 0 };
  }
  const omega = Math.sqrt(MAT_K / p.childMass);
  const s0 = (p.childMass * G) / MAT_K;
  const amp = Math.hypot(s0, v0 / omega);
  // Squash s(τ) = s₀ − A cos(ωτ + φ): s = 0 moving down at τ = 0, and again moving up when ωτ + φ = 2π − φ.
  const phi = Math.acos(s0 / amp);
  const contact = (2 * Math.PI - 2 * phi) / omega;
  const maxSqueeze = s0 + amp;
  return { v0, flight, contact, period: flight + contact, omega, s0, amp, phi, maxSqueeze, maxForce: MAT_K * maxSqueeze, maxAccel: omega * omega * amp };
}

export interface BodyState {
  /** Height above the mat at rest, m (negative while the mat is pushed down). */
  y: number;
  v: number;
  a: number;
  onMat: boolean;
  /** How far the mat is pushed down under it, m. */
  squash: number;
}

/** Where the child is at time t: the run starts at the top of a bounce, then falls, meets the mat and rises again. */
export function childAt(c: ChildCycle, H: number, t: number): BodyState {
  const tau = t - c.period * Math.floor(t / c.period);
  const half = c.flight / 2;
  if (tau < half) return { y: H - 0.5 * G * tau * tau, v: -G * tau, a: -G, onMat: false, squash: 0 };
  if (tau < half + c.contact) {
    const th = c.omega * (tau - half) + c.phi;
    const s = c.s0 - c.amp * Math.cos(th);
    const sDot = c.amp * c.omega * Math.sin(th);
    // Upwards: a = (ks − mg)/m = ω²(s − s₀).
    return { y: -s, v: -sDot, a: c.omega * c.omega * (s - c.s0), onMat: true, squash: Math.max(0, s) };
  }
  const u = tau - half - c.contact;
  return { y: c.v0 * u - 0.5 * G * u * u, v: c.v0 - G * u, a: -G, onMat: false, squash: 0 };
}

/** The k-th time the child's feet touch the mat (k = 0, 1, 2…). */
export function childLanding(c: ChildCycle, k: number): number {
  return k * c.period + c.flight / 2;
}

/** The first landing at or after t, and the contact it starts: [touch, leave]. */
export function nextChildContact(c: ChildCycle, t: number): [number, number] {
  const k = Math.max(0, Math.ceil((t - c.flight / 2) / c.period - 1e-9));
  const start = childLanding(c, k);
  return [start, start + c.contact];
}

/** Every contact that overlaps [from, to]: [touch, leave] pairs. */
export function childContacts(c: ChildCycle, from: number, to: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let k = Math.max(0, Math.floor((from - c.flight / 2 - c.contact) / c.period));
  for (; ; k++) {
    const start = childLanding(c, k);
    if (start > to) break;
    if (start + c.contact >= from) out.push([start, start + c.contact]);
    if (out.length > 1000) break;
  }
  return out;
}

// ---------- letting go ----------

export interface ReleasePoint {
  t: number;
  /** The child's feet at that moment, m, and the teddy's base: held `hold` metres higher. */
  childY: number;
  y: number;
  /** The velocity the teddy shares with the child as it is let go, m·s⁻¹ (up positive). */
  v: number;
  /** Is the child on the mat (being pushed by it) when the teddy is let go? */
  childOnMat: boolean;
}

/**
 * When and where the teddy is let go. Chosen points are on the second bounce,
 * so the first shows the two moving together; with the button it is wherever
 * the child was when it was pressed (null until then).
 */
export function releasePoint(p: TrampParams, c: ChildCycle, pressedAt: number | null): ReleasePoint | null {
  const hold = HOLD_HEIGHT[p.hold];
  const H = p.bounceHeight;
  const T = c.period;
  const half = c.flight / 2;
  const at = (t: number, childY: number, v: number, childOnMat: boolean): ReleasePoint => ({ t, childY, y: childY + hold, v, childOnMat });
  const vHalf = Math.sqrt(G * H);
  switch (releaseMode(p)) {
    case "button": {
      if (pressedAt === null) return null;
      const s = childAt(c, H, pressedAt);
      return at(pressedAt, s.y, s.v, s.onMat);
    }
    case "top":
      return at(T, H, 0, false);
    case "halfDown":
      return at(T + Math.sqrt(H / G), H / 2, -vHalf, false);
    case "touch":
      return at(T + half, 0, -c.v0, false);
    case "bottom":
      return at(T + half + c.contact / 2, -c.maxSqueeze, 0, true);
    case "leave":
      return at(T + half + c.contact, 0, c.v0, false);
    case "halfUp":
      return at(T + half + c.contact + (c.v0 - vHalf) / G, H / 2, vHalf, false);
  }
}

// ---------- the teddy, once let go ----------

export type TeddySeg =
  | { kind: "flight"; t0: number; t1: number; y0: number; v0: number }
  /** Squashed into the springy mat: s (down into the mat) and its rate, at the times ts. */
  | { kind: "squash"; t0: number; t1: number; ts: number[]; s: number[]; sDot: number[] }
  /** Lying still, its base `y` above the mat's rest level (a little below it when it has settled into the springy mat). */
  | { kind: "rest"; t0: number; t1: number; y: number };

export interface Landing {
  t: number;
  /** Speed it hits the mat with, and leaves it with (0 once it lies still), m·s⁻¹. */
  speedIn: number;
  speedOut: number;
}

export interface TeddyPath {
  segs: TeddySeg[];
  landings: Landing[];
  /** The top of each flight that rises: when, and how high its base is above the mat. */
  peaks: Array<{ t: number; y: number }>;
  /** When it comes to rest on the mat. */
  restAt: number;
}

/** The teddy's squash into the mat, per kilogram: a spring with damping that gives a contact of TEDDY_CONTACT and keeps about TEDDY_E of its speed. */
const LN_E = -Math.log(TEDDY_E);
const ZETA = LN_E / Math.sqrt(Math.PI * Math.PI + LN_E * LN_E);
const OMEGA_N = Math.PI / TEDDY_CONTACT / Math.sqrt(1 - ZETA * ZETA);
const K_T = OMEGA_N * OMEGA_N;
const C_T = 2 * ZETA * OMEGA_N;

/** Upward force of the mat on the teddy, per kilogram: it can push but never pull. */
function teddyMatForce(s: number, sDot: number): number {
  return s > 0 ? Math.max(0, K_T * s + C_T * sDot) : 0;
}

/** Where the teddy rests in the springy mat, m: its weight balanced by the mat's push. */
const S_REST = G / K_T;

/**
 * Into the mat from s, sDot (both down positive), until it comes back up to
 * the mat's level — or, landing too gently to get out again, settles into it.
 */
function squash(t0: number, s0: number, sDot0: number): { seg: TeddySeg; speedOut: number; stuck: boolean } {
  const dt = 1e-4;
  const acc = (s: number, sd: number) => G - teddyMatForce(s, sd);
  const ts = [t0];
  const s = [s0];
  const sd = [sDot0];
  let x = s0;
  let v = sDot0;
  for (let i = 1; i <= 20000; i++) {
    // Runge–Kutta, fourth order.
    const k1x = v;
    const k1v = acc(x, v);
    const k2x = v + (dt / 2) * k1v;
    const k2v = acc(x + (dt / 2) * k1x, v + (dt / 2) * k1v);
    const k3x = v + (dt / 2) * k2v;
    const k3v = acc(x + (dt / 2) * k2x, v + (dt / 2) * k2v);
    const k4x = v + dt * k3v;
    const k4v = acc(x + dt * k3x, v + dt * k3v);
    const nx = x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    const nv = v + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    if (nx <= 0 && nv < 0 && x > 0) {
      // Back at the mat's level: where between the two steps?
      const f = x / (x - nx);
      const tc = t0 + (i - 1 + f) * dt;
      const vc = v + (nv - v) * f;
      ts.push(tc);
      s.push(0);
      sd.push(vc);
      return { seg: { kind: "squash", t0, t1: tc, ts, s, sDot: sd }, speedOut: -vc, stuck: false };
    }
    x = nx;
    v = nv;
    ts.push(t0 + i * dt);
    s.push(x);
    sd.push(v);
    // Settled: hardly moving, about where its weight and the mat's push balance.
    if (Math.hypot(x - S_REST, v / OMEGA_N) < 0.002) break;
  }
  // It never came back up: it settled in the mat, and lies still.
  return { seg: { kind: "squash", t0, t1: ts[ts.length - 1], ts, s, sDot: sd }, speedOut: 0, stuck: true };
}

/** The teddy's motion from the moment it is let go until it lies still on the mat. */
export function teddyPath(p: TrampParams, r: ReleasePoint): TeddyPath {
  const segs: TeddySeg[] = [];
  const landings: Landing[] = [];
  const peaks: Array<{ t: number; y: number }> = [];
  let t = r.t;
  let y = r.y;
  let v = r.v;
  let restY = 0;
  for (let n = 0; n < 60; n++) {
    let speedIn: number;
    if (y > 1e-12 || (y > -1e-12 && v > 0)) {
      // In the air: y = y₀ + v₀τ − ½gτ², until the base reaches the mat.
      const tau = (v + Math.sqrt(v * v + 2 * G * Math.max(0, y))) / G;
      segs.push({ kind: "flight", t0: t, t1: t + tau, y0: y, v0: v });
      if (v > 0) peaks.push({ t: t + v / G, y: y + (v * v) / (2 * G) });
      speedIn = G * tau - v;
      t += tau;
      y = 0;
    } else {
      // Let go already in the mat's dip (or resting on it): straight into the mat.
      speedIn = -v;
    }
    if (p.mat === "instant") {
      if (y < 0) y = 0;
      const out = TEDDY_E * speedIn;
      landings.push({ t, speedIn, speedOut: out < V_REST ? 0 : out });
      if (out < V_REST) break;
      v = out;
      continue;
    }
    if (speedIn < V_REST && y >= 0) {
      landings.push({ t, speedIn, speedOut: 0 });
      break;
    }
    const sq = squash(t, Math.max(0, -y), speedIn);
    segs.push(sq.seg);
    const out = sq.stuck || sq.speedOut < V_REST ? 0 : sq.speedOut;
    landings.push({ t, speedIn: Math.max(0, speedIn), speedOut: out });
    t = sq.seg.t1;
    if (sq.stuck && sq.seg.kind === "squash") restY = -sq.seg.s[sq.seg.s.length - 1];
    if (!out) break;
    y = 0;
    v = out;
  }
  segs.push({ kind: "rest", t0: t, t1: Infinity, y: restY });
  return { segs, landings, peaks, restAt: t };
}

/** Where the teddy is at time t (after it was let go). */
export function teddyAt(path: TeddyPath, t: number): BodyState & { atRest: boolean } {
  for (const seg of path.segs) {
    if (t > seg.t1) continue;
    if (seg.kind === "flight") {
      const tau = Math.max(0, t - seg.t0);
      return { y: seg.y0 + seg.v0 * tau - 0.5 * G * tau * tau, v: seg.v0 - G * tau, a: -G, onMat: false, squash: 0, atRest: false };
    }
    if (seg.kind === "squash") {
      const { ts, s, sDot } = seg;
      let i = Math.min(ts.length - 2, Math.max(0, Math.floor((t - seg.t0) / 1e-4)));
      while (i > 0 && ts[i] > t) i--;
      while (i < ts.length - 2 && ts[i + 1] < t) i++;
      const f = ts[i + 1] > ts[i] ? Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i]))) : 0;
      const sNow = s[i] + (s[i + 1] - s[i]) * f;
      const sdNow = sDot[i] + (sDot[i + 1] - sDot[i]) * f;
      return { y: -sNow, v: -sdNow, a: teddyMatForce(sNow, sdNow) - G, onMat: true, squash: Math.max(0, sNow), atRest: false };
    }
    return { y: seg.y, v: 0, a: 0, onMat: true, squash: Math.max(0, -seg.y), atRest: true };
  }
  return { y: 0, v: 0, a: 0, onMat: true, squash: 0, atRest: true };
}

// ---------- the run ----------

export interface Plan {
  cycle: ChildCycle;
  /** How far above the child's feet the teddy's base is held, m. */
  hold: number;
  release: ReleasePoint | null;
  teddy: TeddyPath | null;
  /** When the run stops: a little after the teddy lies still (Infinity while waiting for the button). */
  tEnd: number;
  /** Set when the numbers ask too much of the trampoline. */
  problem: string;
}

/** After the teddy lies still, the run carries on this long, s. */
export const AFTER_REST = 0.8;

export function plan(p: TrampParams, pressedAt: number | null): Plan {
  const cycle = childCycle(p);
  const hold = HOLD_HEIGHT[p.hold];
  const release = releasePoint(p, cycle, pressedAt);
  const teddy = release ? teddyPath(p, release) : null;
  const tEnd = teddy && release ? Math.max(release.t + 1, teddy.restAt + AFTER_REST) : Infinity;
  let problem = "";
  if (p.mat === "springy" && cycle.maxSqueeze > TRAMPOLINE_HEIGHT - 0.05) {
    problem = `The mat would have to stretch ${fmt(cycle.maxSqueeze)} m to stop this child, but it is only ${fmt(TRAMPOLINE_HEIGHT)} m above the ground: the child would hit the ground. Try a lighter child or a lower bounce.`;
  }
  return { cycle, hold, release, teddy, tEnd, problem };
}

const fmt = (v: number) => v.toFixed(2).replace(".", ",");

export interface SceneState {
  t: number;
  child: BodyState;
  teddy: BodyState & { held: boolean; atRest: boolean };
}

export function stateAt(p: TrampParams, pl: Plan, t: number): SceneState {
  const child = childAt(pl.cycle, p.bounceHeight, t);
  if (!pl.release || !pl.teddy || t < pl.release.t) {
    // Held: it moves with the child's hands.
    return { t, child, teddy: { y: child.y + pl.hold, v: child.v, a: child.a, onMat: false, squash: 0, held: true, atRest: false } };
  }
  return { t, child, teddy: { ...teddyAt(pl.teddy, t), held: false } };
}

/** The times the graphs must sample exactly: the child's landings and take-offs, letting go, the teddy's landings and take-offs. */
export function breakpoints(pl: Plan, from: number, to: number): number[] {
  const out: number[] = [];
  for (const [a, b] of childContacts(pl.cycle, from, to)) out.push(a, b);
  if (pl.release) out.push(pl.release.t);
  if (pl.teddy) for (const seg of pl.teddy.segs) out.push(seg.t0, seg.t1);
  return out.filter((t) => Number.isFinite(t) && t >= from && t <= to);
}

/** The highest the teddy's base can ever be above the mat, m: let go at the top of a bounce. */
export function highestTeddy(p: TrampParams): number {
  return p.bounceHeight + HOLD_HEIGHT[p.hold];
}

// ---------- choosing a moment ----------

/** How far one press of the step buttons moves the run, s: a millisecond, ten, or a tenth of a second. */
export const STEPS = [0.001, 0.01, 0.1] as const;

/**
 * One step on (dir 1) or back (dir −1): from the time on the screen (t to the
 * millisecond) to the next whole number of steps that way, kept within the
 * run (0 to end). From 2,650 s a step of 1 ms goes to 2,651 or 2,649 s; one of
 * 0,1 s to 2,7 or 2,6 s.
 */
export function stepTime(t: number, step: number, dir: 1 | -1, end: number): number {
  const shown = Math.round(t * 1000) / 1000;
  const n = shown / step;
  const k = dir > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1;
  // 2,347 rather than 2,3470000000000004.
  const next = Math.round(k * step * 1e6) / 1e6;
  return Math.min(end, Math.max(0, next));
}

/**
 * Whether Let go can be pressed now: with the button, until it has been
 * pressed, or after going back to before the moment it was (pressing it
 * again then moves letting go to that earlier moment).
 */
export function canLetGo(p: TrampParams, pressedAt: number | null, t: number): boolean {
  return releaseMode(p) === "button" && (pressedAt === null || t < pressedAt - 1e-9);
}
