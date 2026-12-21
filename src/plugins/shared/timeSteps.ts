// Choosing a moment in a simulation's run: a step back or on, a millisecond,
// ten or a tenth of a second at a time, from the time on the screen. The
// trampoline, the collisions and the magnet dropped through a coil share it;
// TimeControls.tsx draws the buttons and the slider. ClassKernel Science's own
// (see docs/syncing-from-classkernel.md).

import { formatNumber } from "../numbers";

/** How far one press of the step buttons moves the run, s: a millisecond, ten, or a tenth of a second. */
export const STEPS = [0.001, 0.01, 0.1] as const;

/** A remembered step size if it is one of the steps offered (STEPS, unless a tool offers its own), or else the first. */
export function knownStep(v: unknown, steps: readonly number[] = STEPS, fallback = steps[0]): number {
  return (steps as readonly unknown[]).includes(v) ? (v as number) : fallback;
}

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

/** A step's size as the buttons say it: "1 ms", "10 ms", "0,1 s". */
export function stepLabel(step: number): string {
  return step < 0.1 ? `${formatNumber(step * 1000, 0)} ms` : `${formatNumber(step, 1)} s`;
}
