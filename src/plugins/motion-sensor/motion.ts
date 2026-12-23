// The motion sensor's maths: an acceleration from each accelerometer reading,
// a run of them against time, the apparent weight in a lift, and the readings
// as a CSV.
//
// Two ways to read it:
// - Up and down (a lift, a drop): the accelerometer measures g + a, pointing
//   up, whichever way the phone lies. Its size, less its size at rest, is the
//   acceleration up (+) or down (−). In free fall it reads about 0.
// - Along the phone (a trolley): the acceleration along the phone's length,
//   with gravity taken out (by the phone, using its gyroscope).

import { formatFixed, formatNumber } from "../numbers";
import { MotionReading, vecLength } from "../shared/sensors";

export type MotionMode = "lift" | "along";

/** The IEB's value: g = 9,8 m·s⁻². */
export const G = 9.8;
/** How long a run is kept: a lift ride or a few trolley runs. */
export const MAX_RUN_S = 60;
/** The live graph's width. */
export const LIVE_WINDOW_S = 10;
/** Readings at the start of a run, with the phone still, taken as zero. */
export const ZERO_S = 0.5;
/** Below this (m·s⁻²) the phone is falling freely: nothing pushes on it. */
export const FREE_FALL_BELOW = 2.5;
/** Smoothing in a lift (its accelerations are gentle; the readings jitter). */
export const LIFT_SMOOTHING = 0.25;

export interface Sample {
  /** Seconds from the start of the run. */
  t: number;
  /** m·s⁻²: upwards positive in a lift, towards the phone's top along it. */
  a: number;
}

/** What one reading gives before zeroing: the size of g + a in a lift, the acceleration along the phone otherwise. */
export function rawValue(r: MotionReading, mode: MotionMode): number | null {
  if (mode === "lift") return r.withGravity ? vecLength(r.withGravity) : null;
  if (r.linear) return r.linear.y;
  return r.withGravity ? r.withGravity.y : null; // no gyroscope: gravity stays in, and the zero takes it out while the phone lies level
}

/** The zero: the mean of the readings in the first half second (the phone still). */
export function zeroFrom(values: Array<{ t: number; v: number }>): number | null {
  const first = values.filter((s) => s.t <= ZERO_S);
  if (first.length < 3) return null;
  return first.reduce((s, x) => s + x.v, 0) / first.length;
}

/**
 * The acceleration from a raw value and the zero. In a lift: |g + a| less its
 * size at rest. Along the phone: less the reading at rest (a phone's small
 * offset), turned round if the phone was laid the other way.
 */
export function acceleration(raw: number, zero: number, mode: MotionMode, flip = false): number {
  const a = raw - zero;
  return mode === "along" && flip ? -a : a;
}

/** Apparent weight in a lift: the floor's push on a person of mass m, F_N = m(g + a). */
export function apparentWeight(massKg: number, a: number): number {
  return Math.max(0, massKg * (G + a));
}

export function isFreeFall(rawLift: number): boolean {
  return rawLift < FREE_FALL_BELOW;
}

/** In words, for the readout: "speeding up upwards or slowing down on the way down" is too long; just the direction. */
export function directionWord(a: number, mode: MotionMode): string {
  if (Math.abs(a) < 0.15) return "steady";
  if (mode === "lift") return a > 0 ? "upwards" : "downwards";
  return a > 0 ? "towards the top of the phone" : "towards the bottom of the phone";
}

/** Keep the run to its last MAX_RUN_S seconds. */
export function trimRun(samples: Sample[]): Sample[] {
  if (!samples.length) return samples;
  const from = samples[samples.length - 1].t - MAX_RUN_S;
  if (samples[0].t >= from) return samples;
  const i = samples.findIndex((s) => s.t >= from);
  return samples.slice(i);
}

/** The samples in the live window, the last LIVE_WINDOW_S seconds. */
export function liveWindow(samples: Sample[]): Sample[] {
  if (!samples.length) return samples;
  const from = samples[samples.length - 1].t - LIVE_WINDOW_S;
  let i = samples.length - 1;
  while (i > 0 && samples[i - 1].t >= from) i--;
  return samples.slice(i);
}

export interface RunStats {
  duration: number;
  max: Sample;
  min: Sample;
  count: number;
  /** Readings a second. */
  rate: number;
}

export function runStats(samples: Sample[]): RunStats | null {
  if (samples.length < 2) return null;
  let max = samples[0];
  let min = samples[0];
  for (const s of samples) {
    if (s.a > max.a) max = s;
    if (s.a < min.a) min = s;
  }
  const duration = samples[samples.length - 1].t - samples[0].t;
  return { duration, max, min, count: samples.length, rate: duration > 0 ? (samples.length - 1) / duration : 0 };
}

/** The line under the apparent weight: the person's mass, and their weight at rest. */
export function restCaption(massKg: number): string {
  return `A person of ${formatNumber(massKg, 3)} kg; at rest, mg = ${formatFixed(massKg * G, 0)} N.`;
}

/**
 * The run as a CSV a South African spreadsheet opens: semicolons between the
 * columns, decimal commas. In a lift, the apparent weight too.
 */
export function toCsv(samples: Sample[], mode: MotionMode, massKg: number): string {
  const head = mode === "lift" ? ["t (s)", "a, upwards positive (m·s⁻²)", `apparent weight of ${formatNumber(massKg, 3)} kg (N)`] : ["t (s)", "a along the phone (m·s⁻²)"];
  const rows = samples.map((s) => {
    const cells = [formatFixed(s.t, 3), formatFixed(s.a, 3)];
    if (mode === "lift") cells.push(formatFixed(apparentWeight(massKg, s.a), 1));
    return cells.map((c) => c.replace(/\s/g, "")).join(";");
  });
  return [head.join(";"), ...rows].join("\r\n") + "\r\n";
}

export function fileNameFor(mode: MotionMode, extension: "png" | "csv"): string {
  return `motion-sensor-${mode === "lift" ? "up-and-down" : "along"}.${extension}`;
}
