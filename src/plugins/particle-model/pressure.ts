// A gas in a syringe: its pressure comes from its particles hitting the walls.
// Each hit pushes on the wall; add up the pushes each second, over the area of
// the walls, and that is the pressure. Nothing else sets it, so the gauge
// rises because the particles hit the walls more often, or harder:
//
// - hotter: they move faster, so they hit more often and harder;
// - a smaller volume: they reach the walls sooner, so they hit more often;
// - more gas: more particles to hit.
//
// The particles bounce off the walls and pass through each other (an ideal
// gas), so the pressure follows N·T/V. It is a flat (2D) model, scaled so the
// starting state reads 100 kPa; the reading wobbles a little, as the hits do.

import { seededRandom } from "../shared/canvas";

export interface GasDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** The syringe: its inside is LENGTH × HEIGHT units at 100 cm³. */
export const LENGTH = 600;
export const HEIGHT = 200;
export const RADIUS = 5;
export const V_FULL = 100;
export const V_MIN = 40;
export const N_START = 40;
export const N_MIN = 10;
export const N_MAX = 80;
export const N_STEP = 10;
export const T_START = 25;
export const T_MIN = 0;
export const T_MAX = 100;
/** The gauge's scale, kPa. */
export const GAUGE_MAX = 600;

/** The particles' root-mean-square speed at 25 °C, units·s⁻¹. */
const RMS_ROOM = 170;

/** How long the gauge averages the hits over, s. */
const SETTLE = 2;

export type GasChange = "hotter" | "colder" | "smaller" | "bigger" | "more" | "less";

export interface PressureSim {
  dots: GasDot[];
  /** °C. */
  temperature: number;
  /** cm³. */
  volume: number;
  /** Seconds it has run. */
  t: number;
  /** The gauge: an average of the pushes on the walls, in kPa, and of the hits each second. */
  reading: number;
  hitsPerSecond: number;
  /** [t, kPa], every quarter second, for the last minute. */
  history: Array<[number, number]>;
  /** What changed last, and when, for the notes. */
  last: { change: GasChange; t: number; before: number } | null;
  rand: () => number;
  sampleIn: number;
}

/** Where the plunger is: the inside's length for this volume. */
export function lengthFor(volume: number): number {
  return (LENGTH * volume) / V_FULL;
}

function rms(celsius: number): number {
  return RMS_ROOM * Math.sqrt((celsius + 273.15) / (T_START + 273.15));
}

/** The pressure an ideal gas would have (kPa): in proportion to N·T/V, 100 kPa at the start. */
export function idealPressure(n: number, celsius: number, volume: number): number {
  return 100 * (n / N_START) * ((celsius + 273.15) / (T_START + 273.15)) * (V_FULL / volume);
}

function newDot(rand: () => number, celsius: number, length: number, x?: number): GasDot {
  const a = rand() * Math.PI * 2;
  // 2D Maxwell (Rayleigh) speeds, with this root-mean-square speed.
  const v = rms(celsius) * Math.sqrt(-Math.log(1 - rand() * 0.999));
  return {
    x: x ?? RADIUS + rand() * (length - 2 * RADIUS),
    y: RADIUS + rand() * (HEIGHT - 2 * RADIUS),
    vx: Math.cos(a) * v,
    vy: Math.sin(a) * v,
  };
}

export function createPressure(seed: number, n = N_START, temperature = T_START, volume = V_FULL): PressureSim {
  const rand = seededRandom(seed);
  const length = lengthFor(volume);
  const dots = Array.from({ length: n }, () => newDot(rand, temperature, length));
  const p0 = idealPressure(n, temperature, volume);
  return { dots, temperature, volume, t: 0, reading: p0, hitsPerSecond: 0, history: [[0, p0]], last: null, rand, sampleIn: 0.25 };
}

/** kPa per unit of push (impulse per unit length of wall per second), so that the start reads 100 kPa. */
function scale(): number {
  // Ideal 2D gas: push per length per second = N·m⟨v²⟩/2 / A, with m = 1.
  const area = LENGTH * HEIGHT;
  const push = (N_START * RMS_ROOM * RMS_ROOM) / 2 / area;
  return 100 / push;
}
const KPA = scale();

export function stepPressure(sim: PressureSim, dt: number): void {
  let left = Math.min(dt, 0.1);
  const length = lengthFor(sim.volume);
  while (left > 1e-9) {
    const h = Math.min(1 / 240, left);
    left -= h;
    let push = 0;
    let hits = 0;
    for (const d of sim.dots) {
      d.x += d.vx * h;
      d.y += d.vy * h;
      if (d.x < RADIUS) {
        d.x = 2 * RADIUS - d.x;
        push += 2 * Math.abs(d.vx);
        d.vx = Math.abs(d.vx);
        hits++;
      } else if (d.x > length - RADIUS) {
        d.x = 2 * (length - RADIUS) - d.x;
        push += 2 * Math.abs(d.vx);
        d.vx = -Math.abs(d.vx);
        hits++;
      }
      if (d.y < RADIUS) {
        d.y = 2 * RADIUS - d.y;
        push += 2 * Math.abs(d.vy);
        d.vy = Math.abs(d.vy);
        hits++;
      } else if (d.y > HEIGHT - RADIUS) {
        d.y = 2 * (HEIGHT - RADIUS) - d.y;
        push += 2 * Math.abs(d.vy);
        d.vy = -Math.abs(d.vy);
        hits++;
      }
    }
    // The walls' length (the perimeter, in this flat model), and the pressure this step.
    const perimeter = 2 * (length + HEIGHT);
    const now = (push / perimeter / h) * KPA;
    const k = h / SETTLE;
    sim.reading += (now - sim.reading) * k;
    sim.hitsPerSecond += (hits / h - sim.hitsPerSecond) * k;
    sim.t += h;
    sim.sampleIn -= h;
    if (sim.sampleIn <= 0) {
      sim.sampleIn = 0.25;
      sim.history.push([sim.t, sim.reading]);
      while (sim.history.length && sim.history[0][0] < sim.t - 60) sim.history.shift();
    }
  }
}

function mark(sim: PressureSim, change: GasChange) {
  sim.last = { change, t: sim.t, before: sim.reading };
}

/** A new temperature: every particle's speed changes at once (in proportion to √T). */
export function setGasTemperature(sim: PressureSim, celsius: number): void {
  if (celsius === sim.temperature) return;
  mark(sim, celsius > sim.temperature ? "hotter" : "colder");
  const k = Math.sqrt((celsius + 273.15) / (sim.temperature + 273.15));
  for (const d of sim.dots) {
    d.vx *= k;
    d.vy *= k;
  }
  sim.temperature = celsius;
}

/** Move the plunger: particles it passes are pushed inside, at the same speed (the temperature doesn't change). */
export function setVolume(sim: PressureSim, volume: number): void {
  const v = Math.max(V_MIN, Math.min(V_FULL, volume));
  if (v === sim.volume) return;
  mark(sim, v < sim.volume ? "smaller" : "bigger");
  sim.volume = v;
  const length = lengthFor(v);
  for (const d of sim.dots) {
    if (d.x > length - RADIUS) {
      d.x = RADIUS + sim.rand() * (length - 2 * RADIUS);
    }
  }
}

/** Let some more gas in at the nozzle (the left end), or let some out. */
export function setCount(sim: PressureSim, n: number): void {
  const want = Math.max(N_MIN, Math.min(N_MAX, n));
  if (want === sim.dots.length) return;
  mark(sim, want > sim.dots.length ? "more" : "less");
  const length = lengthFor(sim.volume);
  while (sim.dots.length < want) sim.dots.push(newDot(sim.rand, sim.temperature, length, RADIUS + sim.rand() * 30));
  while (sim.dots.length > want) {
    // The particles nearest the nozzle go out first.
    let k = 0;
    for (let i = 1; i < sim.dots.length; i++) if (sim.dots[i].x < sim.dots[k].x) k = i;
    sim.dots.splice(k, 1);
  }
}

/** Why the pressure changed, in words. */
export function pressureText(sim: PressureSim): string {
  const last = sim.last;
  if (!last) return "The particles move in all directions and keep hitting the walls of the syringe. Each hit pushes on the wall: all those pushes together are the gas's pressure.";
  switch (last.change) {
    case "hotter":
      return "Hotter: the particles move faster, so they hit the walls more often, and harder. The pressure goes up.";
    case "colder":
      return "Colder: the particles move more slowly, so they hit the walls less often, and less hard. The pressure goes down.";
    case "smaller":
      return "A smaller volume: the particles have less far to go, so they hit the walls more often. The pressure goes up. Half the volume: about twice the pressure.";
    case "bigger":
      return "A bigger volume: the particles have further to go between hits, so they hit the walls less often. The pressure goes down.";
    case "more":
      return "More gas: more particles to hit the walls, so more hits each second. The pressure goes up. Twice the particles: about twice the pressure.";
    case "less":
      return "Less gas: fewer particles to hit the walls, so fewer hits each second. The pressure goes down.";
  }
}
