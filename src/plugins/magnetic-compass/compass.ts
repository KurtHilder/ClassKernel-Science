// The compass's maths: smoothing a heading (which wraps round at 360°), the
// needle's swing from where it pointed at zero, and the largest swing each way.
//
// A phone gives the direction of the magnetic field it feels as a heading: the
// angle, clockwise, from the field's direction to the phone's top. A current
// in a wire near the phone adds its own field, so the field turns and the
// needle (which points along it) swings.

/** How much each new heading moves the shown one (about 60 a second). */
export const SMOOTHING = 0.2;
/** Above this (± degrees) the phone's own compass says it needs calibrating. */
export const POOR_ACCURACY = 25;

/** Wrap an angle into 0 ≤ a < 360. */
export function wrap360(a: number): number {
  return ((a % 360) + 360) % 360;
}

/** a − b, the short way round: −180 < d ≤ 180. */
export function signedDiff(a: number, b: number): number {
  const d = wrap360(a - b);
  return d > 180 ? d - 360 : d;
}

export interface Smoothed {
  s: number;
  c: number;
}

/** Smooth headings as points on a circle, so 359° and 1° average to 0°, not 180°. */
export function smoothHeading(prev: Smoothed | null, headingDeg: number, k = SMOOTHING): Smoothed {
  const r = (headingDeg * Math.PI) / 180;
  const s = Math.sin(r);
  const c = Math.cos(r);
  if (!prev) return { s, c };
  return { s: prev.s + k * (s - prev.s), c: prev.c + k * (c - prev.c) };
}

export function headingOf(sm: Smoothed): number {
  return wrap360((Math.atan2(sm.s, sm.c) * 180) / Math.PI);
}

/**
 * The needle's swing from zero, as seen on the screen: positive clockwise.
 * The needle points north, at −heading from the phone's top, so when the
 * heading grows the needle turns anticlockwise.
 */
export function needleSwing(heading: number, zeroHeading: number): number {
  return -signedDiff(heading, zeroHeading);
}

export interface Swings {
  clockwise: number;
  anticlockwise: number;
}

export function trackSwings(prev: Swings, swing: number): Swings {
  return { clockwise: Math.max(prev.clockwise, swing), anticlockwise: Math.max(prev.anticlockwise, -swing) };
}

export const NO_SWINGS: Swings = { clockwise: 0, anticlockwise: 0 };

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** The nearest of the eight compass points to a heading. */
export function compassPoint(heading: number): string {
  return POINTS[Math.round(wrap360(heading) / 45) % 8];
}

/** "23° clockwise", "0°". */
export function describeSwing(swing: number): string {
  const d = Math.round(Math.abs(swing));
  if (d === 0) return "0°";
  return `${d}° ${swing > 0 ? "clockwise" : "anticlockwise"}`;
}
