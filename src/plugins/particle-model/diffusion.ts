// Diffusion: particles spreading out by their own random motion. Nothing
// pushes them one way; each moves at random, and so they spread from where
// there are many to where there are few. Three set-ups:
//
// - two gases and a partition: brown bromine and air, colliding with each
//   other elastically (heavier bromine moves more slowly). Lift the partition
//   and they mix;
// - ink in water: a drop of ink spreading through the water, each ink particle
//   jostled at random. Hotter water is runnier (its viscosity falls), so the
//   ink spreads much faster in it;
// - ammonia and hydrogen chloride in a tube: each particle is knocked in a new
//   direction by the air a steady number of times a second. The lighter NH₃
//   particles move faster, so they get further in the same time, and the white
//   ring of NH₄Cl forms nearer the HCl end.
//
// All of it is seeded and runs in fixed steps, so a run repeats exactly.
//
// The temperature's effect on the gases is exaggerated on purpose. Real gas
// particles move as √T (in kelvin): only about 17 % faster at 100 °C than at
// 0 °C, and with so few particles, chance hides that in a single run. Here the
// gas particles move as T⁶, over six times as fast at 100 °C as at 0 °C. The
// gases run at room speed, and the temperature sets how fast their clock runs:
// the same thing as every particle moving that many times faster, since the
// collisions are elastic. So a rerun from the same start (a fair test) plays out
// exactly the same way, only faster or slower.

import { thin } from "../../lib/thin";
import { seededRandom } from "../shared/canvas";

export type DiffusionSetup = "gases" | "ink" | "tube";

export const DIFFUSION_SETUPS: Array<{ id: DiffusionSetup; name: string }> = [
  { id: "gases", name: "Two gases and a partition" },
  { id: "ink", name: "Ink in water" },
  { id: "tube", name: "NH₃ and HCl in a tube" },
];

/** Room temperature, K. */
const ROOM = 298;

export interface Mover {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Which kind: 0 bromine / ink / NH₃, 1 air / HCl, 2 air in the tube (scenery). */
  kind: number;
  /** Relative mass (g·mol⁻¹). */
  m: number;
}

export interface Deposit {
  x: number;
  /** Top or bottom wall. */
  top: boolean;
  t: number;
}

export interface DiffusionSim {
  setup: DiffusionSetup;
  /** The inside of the container, in scene units. */
  w: number;
  h: number;
  r: number;
  movers: Mover[];
  /** °C. */
  temperature: number;
  /** Seconds since it started (since the partition was lifted, for the gases). */
  t: number;
  /** The gases: the partition is up (lifted) or still in place. */
  open: boolean;
  /** Its seed, for a rerun from the same start. */
  seed: number;
  /** The gases: the particles as they were when the partition was lifted. */
  start: Mover[] | null;
  /** Model time owed to the fixed steps, s. */
  owed: number;
  /** [t, the share on the far side (0–1)], every quarter second. */
  history: Array<[number, number]>;
  /** The tube: where NH₄Cl has formed, and how many particles each end has let out. */
  deposits: Deposit[];
  released: [number, number];
  rand: () => number;
  /** Time to the next sample, s. */
  sampleIn: number;
}

// ---------- the numbers ----------

/** Water's viscosity, Pa·s, at T (°C): the Vogel equation. */
export function waterViscosity(celsius: number): number {
  return 2.414e-5 * 10 ** (247.8 / (celsius + 273.15 - 140));
}

/** How fast ink spreads in water (units²·s⁻¹): in proportion to T/η (the Stokes–Einstein equation). */
export function inkSpread(celsius: number): number {
  const k = celsius + 273.15;
  return 900 * (k / ROOM) * (waterViscosity(25) / waterViscosity(celsius));
}

/** How the gas particles' speed grows with the temperature: as T to this power (exaggerated: really ½). */
export const WARMTH_POWER = 6;

/** How many times as fast as at room temperature the gas particles move (exaggerated: see the top). */
export function gasRate(celsius: number): number {
  return ((celsius + 273.15) / ROOM) ** WARMTH_POWER;
}

/** A gas particle's typical speed at room temperature (units·s⁻¹): slower when heavier. */
function roomSpeed(m: number, at = 150): number {
  return at * Math.sqrt(29 / m);
}

/** A gas particle's typical speed (units·s⁻¹): faster when hotter (exaggerated), slower when heavier. */
export function gasSpeed(celsius: number, m: number): number {
  return roomSpeed(m) * gasRate(celsius);
}

export const MASSES = { bromine: 160, air: 29, nh3: 17, hcl: 36.5 };

/** The tube: how often a particle is knocked in a new direction by the air, per second. */
export const KNOCKS = 6;
/** Particles each end lets out, at most, and how fast. */
const RELEASE_MAX = 70;
const RELEASE_RATE = 5;

/** A speed drawn from a 2D Maxwell (Rayleigh) distribution with this root-mean-square speed. */
function maxwell(rand: () => number, rms: number): number {
  return rms * Math.sqrt(-Math.log(1 - rand() * 0.999));
}

/** A standard normal number (Box–Muller). */
function normal(rand: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(2 * Math.PI * rand());
}

// ---------- making a set-up ----------

export function createDiffusion(setup: DiffusionSetup, temperature: number, seed: number): DiffusionSim {
  const rand = seededRandom(seed);
  const base = { setup, temperature, seed, start: null, owed: 0, t: 0, history: [], deposits: [], released: [0, 0] as [number, number], rand, sampleIn: 0, movers: [] as Mover[] };
  if (setup === "gases") {
    const sim: DiffusionSim = { ...base, w: 760, h: 300, r: 7, open: false };
    const place = (kind: number, m: number, x0: number, x1: number) => {
      for (let tries = 0; tries < 400; tries++) {
        const x = x0 + sim.r + rand() * (x1 - x0 - 2 * sim.r);
        const y = sim.r + rand() * (sim.h - 2 * sim.r);
        if (sim.movers.every((o) => Math.hypot(o.x - x, o.y - y) > 2.2 * sim.r)) {
          const a = rand() * Math.PI * 2;
          const v = maxwell(rand, roomSpeed(m));
          sim.movers.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind, m });
          return;
        }
      }
    };
    for (let i = 0; i < 45; i++) place(0, MASSES.bromine, 0, sim.w / 2);
    for (let i = 0; i < 45; i++) place(1, MASSES.air, sim.w / 2, sim.w);
    sim.history.push([0, 0]);
    return sim;
  }
  if (setup === "ink") {
    const sim: DiffusionSim = { ...base, w: 400, h: 320, r: 4, open: true };
    // A drop near the top, in the middle.
    for (let i = 0; i < 60; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * 22;
      sim.movers.push({ x: sim.w / 2 + Math.cos(a) * d, y: 40 + Math.sin(a) * d, vx: 0, vy: 0, kind: 0, m: 0 });
    }
    sim.history.push([0, 0]);
    return sim;
  }
  const sim: DiffusionSim = { ...base, w: 800, h: 44, r: 4.5, open: true };
  // The air in the tube: there to see, knocked about like the rest.
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const v = roomSpeed(MASSES.air);
    sim.movers.push({ x: 30 + rand() * (sim.w - 60), y: sim.r + rand() * (sim.h - 2 * sim.r), vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind: 2, m: MASSES.air });
  }
  return sim;
}

// ---------- running it ----------

/** The cotton wool at each end: where the particles come from. */
export const WOOL = 24;

export function lift(sim: DiffusionSim): void {
  if (sim.setup !== "gases" || sim.open) return;
  sim.open = true;
  sim.t = 0;
  sim.history = [[0, farShare(sim)]];
  sim.start = sim.movers.map((p) => ({ ...p }));
}

/**
 * A new run from the same start as this one, at this temperature: a fair test. The gases begin
 * as they were when the partition was lifted, with the partition back in place; the ink, as the
 * same drop. Each then plays out exactly as before, only faster or slower.
 */
export function rerun(sim: DiffusionSim, temperature: number): DiffusionSim {
  const next = createDiffusion(sim.setup, temperature, sim.seed);
  if (sim.setup === "gases" && sim.start) next.movers = sim.start.map((p) => ({ ...p }));
  return next;
}

/** A new temperature: the particles speed up or slow down at once (the gases' clock, the ink's jostling). */
export function setTemperature(sim: DiffusionSim, celsius: number): void {
  sim.temperature = celsius;
}

/** The share of the spreading particles on the far side: bromine on the right, ink in the bottom half. */
export function farShare(sim: DiffusionSim): number {
  if (sim.setup === "tube") return 0;
  const mine = sim.movers.filter((p) => p.kind === 0);
  if (!mine.length) return 0;
  const far = sim.setup === "gases" ? mine.filter((p) => p.x > sim.w / 2).length : mine.filter((p) => p.y > sim.h / 2).length;
  return far / mine.length;
}

/** Where the ring is: the middle of the NH₄Cl formed so far, from the NH₃ end (0–1), once there is enough to see. */
export function ringAt(sim: DiffusionSim): number | null {
  if (sim.deposits.length < 6) return null;
  const xs = sim.deposits.map((d) => d.x).sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)] / sim.w;
}

/** When the ring first formed, s. */
export function ringSince(sim: DiffusionSim): number | null {
  return sim.deposits.length ? sim.deposits[0].t : null;
}

const SUB = 1 / 120;

/** Runs it on by dt seconds, in whole fixed steps of model time, so a rerun repeats exactly. */
export function stepDiffusion(sim: DiffusionSim, dt: number): void {
  // The gases run at room speed, with their clock sped up or slowed down by the temperature.
  const rate = sim.setup === "ink" ? 1 : gasRate(sim.temperature);
  sim.owed += Math.min(dt, 0.5) * rate;
  while (sim.owed >= SUB) {
    sim.owed -= SUB;
    if (sim.setup === "gases") stepGases(sim, SUB);
    else if (sim.setup === "ink") stepInk(sim, SUB);
    else stepTube(sim, SUB);
    if (sim.open) {
      const h = SUB / rate;
      sim.t += h;
      sim.sampleIn -= h;
      if (sim.sampleIn <= 0 && sim.setup !== "tube") {
        sim.sampleIn = 0.25;
        sim.history.push([sim.t, farShare(sim)]);
        sim.history = thin(sim.history);
      }
    }
  }
}

function walls(sim: DiffusionSim, p: Mover) {
  const r = sim.r;
  if (p.x < r) {
    p.x = r;
    p.vx = Math.abs(p.vx);
  } else if (p.x > sim.w - r) {
    p.x = sim.w - r;
    p.vx = -Math.abs(p.vx);
  }
  if (p.y < r) {
    p.y = r;
    p.vy = Math.abs(p.vy);
  } else if (p.y > sim.h - r) {
    p.y = sim.h - r;
    p.vy = -Math.abs(p.vy);
  }
}

function stepGases(sim: DiffusionSim, h: number) {
  const { r, movers } = sim;
  const mid = sim.w / 2;
  for (const p of movers) {
    const before = p.x;
    p.x += p.vx * h;
    p.y += p.vy * h;
    walls(sim, p);
    // The partition, until it is lifted.
    if (!sim.open) {
      if (before <= mid && p.x > mid - r) {
        p.x = mid - r;
        p.vx = -Math.abs(p.vx);
      } else if (before >= mid && p.x < mid + r) {
        p.x = mid + r;
        p.vx = Math.abs(p.vx);
      }
    }
  }
  // Elastic collisions between particles of different masses.
  const reach = 2 * r;
  for (let i = 0; i < movers.length; i++) {
    const a = movers[i];
    for (let j = i + 1; j < movers.length; j++) {
      const b = movers[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const dist = Math.hypot(dx, dy);
      if (dist >= reach || dist === 0) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = reach - dist;
      const wa = b.m / (a.m + b.m);
      a.x -= nx * overlap * wa;
      a.y -= ny * overlap * wa;
      b.x += nx * overlap * (1 - wa);
      b.y += ny * overlap * (1 - wa);
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel >= 0) continue;
      const j2 = (2 * rel) / (a.m + b.m);
      a.vx += j2 * b.m * nx;
      a.vy += j2 * b.m * ny;
      b.vx -= j2 * a.m * nx;
      b.vy -= j2 * a.m * ny;
    }
  }
}

function stepInk(sim: DiffusionSim, h: number) {
  // Each ink particle jostled at random: a step of √(2Dh) each way.
  const s = Math.sqrt(2 * inkSpread(sim.temperature) * h);
  for (const p of sim.movers) {
    p.x += normal(sim.rand) * s;
    p.y += normal(sim.rand) * s;
    const r = sim.r;
    if (p.x < r) p.x = 2 * r - p.x;
    if (p.x > sim.w - r) p.x = 2 * (sim.w - r) - p.x;
    if (p.y < r) p.y = 2 * r - p.y;
    if (p.y > sim.h - r) p.y = 2 * (sim.h - r) - p.y;
  }
}

function stepTube(sim: DiffusionSim, h: number) {
  const { rand, r } = sim;
  // The cotton wool at each end lets particles out, while it lasts.
  for (const end of [0, 1] as const) {
    if (sim.released[end] < RELEASE_MAX && rand() < RELEASE_RATE * h) {
      sim.released[end]++;
      const m = end === 0 ? MASSES.nh3 : MASSES.hcl;
      const a = rand() * Math.PI * 2;
      const v = roomSpeed(m);
      sim.movers.push({ x: end === 0 ? WOOL : sim.w - WOOL, y: r + rand() * (sim.h - 2 * r), vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind: end, m });
    }
  }
  for (const p of sim.movers) {
    // Knocked in a new direction by the air, now and then.
    if (rand() < KNOCKS * h) {
      const a = rand() * Math.PI * 2;
      const v = roomSpeed(p.m);
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
    }
    p.x += p.vx * h;
    p.y += p.vy * h;
    // The cotton wool plugs the ends.
    if (p.x < WOOL) {
      p.x = WOOL;
      p.vx = Math.abs(p.vx);
    } else if (p.x > sim.w - WOOL) {
      p.x = sim.w - WOOL;
      p.vx = -Math.abs(p.vx);
    }
    if (p.y < r) {
      p.y = r;
      p.vy = Math.abs(p.vy);
    } else if (p.y > sim.h - r) {
      p.y = sim.h - r;
      p.vy = -Math.abs(p.vy);
    }
  }
  // Where an NH₃ particle meets an HCl particle, they react: NH₃ + HCl → NH₄Cl, a white solid on the wall.
  const gone = new Set<Mover>();
  const nh3 = sim.movers.filter((p) => p.kind === 0);
  const hcl = sim.movers.filter((p) => p.kind === 1);
  for (const a of nh3) {
    for (const b of hcl) {
      if (gone.has(b)) continue;
      if (Math.abs(a.x - b.x) < 2 * r && Math.abs(a.y - b.y) < 2 * r && Math.hypot(a.x - b.x, a.y - b.y) < 2 * r) {
        gone.add(a);
        gone.add(b);
        sim.deposits.push({ x: (a.x + b.x) / 2, top: (a.y + b.y) / 2 < sim.h / 2, t: sim.t });
        break;
      }
    }
  }
  if (gone.size) sim.movers = sim.movers.filter((p) => !gone.has(p));
}
