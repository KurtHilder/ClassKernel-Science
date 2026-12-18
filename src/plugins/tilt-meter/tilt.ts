// The tilt meter's maths: the ramp's angle from the direction of gravity, as
// the phone's accelerometer sees it, and μs = tan θ from the angle at which
// the block starts to slide.
//
// Lying still, the accelerometer reads 9,8 m·s⁻² pointing up, along whichever
// of the phone's axes is upright. Tilt the phone by θ and that direction turns
// by θ in the phone's own axes, so the angle between the reading on the bench
// (set as zero) and the reading on the ramp is the ramp's angle, whichever way
// round the phone lies on it, and the bench's own slope and the camera bump
// cancel out.

import { Vec3, angleBetween, vecLength } from "../shared/sensors";

/** How much each new reading moves the shown one (about 60 readings a second). */
export const SMOOTHING = 0.12;
/** A trial table this long is plenty for a practical. */
export const MAX_TRIALS = 10;

/** The phone's own flat: gravity straight out of the screen. */
const SCREEN_UP: Vec3 = { x: 0, y: 0, z: 1 };

/**
 * The angle to the horizontal, in degrees: from the reading on the bench if
 * zeroed, otherwise from the phone lying flat (screen up or down).
 */
export function rampAngle(g: Vec3, zero: Vec3 | null): number {
  if (zero) return angleBetween(g, zero);
  const a = angleBetween(g, SCREEN_UP);
  return Math.min(a, 180 - a);
}

export function muFor(angleDeg: number): number {
  return Math.tan((angleDeg * Math.PI) / 180);
}

export interface Trial {
  angle: number;
  mu: number;
}

export function trialFor(angleDeg: number): Trial {
  return { angle: angleDeg, mu: muFor(angleDeg) };
}

/** The mean angle and the mean μs of the trials (μs from each trial, then averaged). */
export function average(trials: Trial[]): Trial | null {
  if (!trials.length) return null;
  const n = trials.length;
  return { angle: trials.reduce((s, t) => s + t.angle, 0) / n, mu: trials.reduce((s, t) => s + t.mu, 0) / n };
}

/**
 * Where the bubble of a spirit level sits, as (x, y) on the screen in −1…1
 * (y down): towards the higher edge, `angle / fullScale` of the way out.
 * Some phones report the reading the other way round (pointing down), so the
 * sign is taken from the reading itself: a phone lying screen up reads +z.
 */
export function bubble(g: Vec3, zero: Vec3 | null, fullScale = 30): { x: number; y: number } {
  const len = vecLength(g);
  if (len === 0) return { x: 0, y: 0 };
  const flip = g.z < 0 ? -1 : 1;
  let dx = (flip * g.x) / len;
  let dy = (flip * g.y) / len;
  if (zero) {
    const zl = vecLength(zero) || 1;
    const zf = zero.z < 0 ? -1 : 1;
    dx -= (zf * zero.x) / zl;
    dy -= (zf * zero.y) / zl;
  }
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-9) return { x: 0, y: 0 };
  const r = Math.min(1, rampAngle(g, zero) / fullScale);
  // The higher edge is where the upward reading leans: +y is the phone's top, which is up the screen.
  return { x: (dx / mag) * r, y: (-dy / mag) * r };
}
