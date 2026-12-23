// The Wave Machine's physics: a rope (or a spring) 10 m long. A continuous
// wave sent from the left end, transverse or longitudinal (v = fλ); pulses
// sent from either end that pass through each other (superposition); a pulse
// reflected at a fixed or a free end; and standing waves on a rope fixed at
// both ends. Pure functions of the state, so they can be tested.

import { formatNumber } from "../numbers";
import type { MemoStep } from "../shared/SimControls";

export type WaveMode = "waves" | "pulses" | "reflection" | "standing";
export type WaveKind = "transverse" | "longitudinal";
export type EndKind = "fixed" | "free";

export const MODES: Array<{ id: WaveMode; name: string }> = [
  { id: "waves", name: "Waves" },
  { id: "pulses", name: "Pulses" },
  { id: "reflection", name: "Reflection" },
  { id: "standing", name: "Standing waves" },
];

/** The rope's length, in metres. */
export const LENGTH = 10;
/** A pulse's width, in metres: one hump. */
export const PULSE_WIDTH = 2;

export interface WaveParams {
  mode: WaveMode;
  kind: WaveKind;
  /** Frequency (Hz), speed (m·s⁻¹) and amplitude (m) of the continuous wave. */
  f: number;
  v: number;
  amp: number;
  /** The two pulses' amplitudes (m): negative is a pulse below the rope. */
  left: number;
  right: number;
  end: EndKind;
  /** The standing wave's harmonic: the number of loops. */
  harmonic: number;
  /** Where the red particle is, in metres from the left end. */
  mark: number;
}

export interface Pulse {
  /** Its centre's position (m); it may be off the rope. */
  c: number;
  /** +1 moving right, −1 moving left. */
  dir: 1 | -1;
  amp: number;
}

export interface WaveState {
  /** Time since the start (s). */
  t: number;
  /** The source's phase (rad), added up as it runs, so changing f doesn't jump. */
  phase: number;
  /** How many whole waves the source has sent, so that a crest can be told from the ones before and after it. */
  sent: number;
  /** How far the continuous wave has got from the source (m). */
  front: number;
  pulses: Pulse[];
}

export const startState = (): WaveState => ({ t: 0, phase: 0, sent: 0, front: 0, pulses: [] });

export const wavelength = (p: Pick<WaveParams, "f" | "v">) => p.v / p.f;
export const period = (p: Pick<WaveParams, "f">) => 1 / p.f;
/** The standing wave's frequency for its harmonic: f = nv/2L. */
export const standingFrequency = (p: Pick<WaveParams, "v" | "harmonic">) => (p.harmonic * p.v) / (2 * LENGTH);
export const standingWavelength = (p: Pick<WaveParams, "harmonic">) => (2 * LENGTH) / p.harmonic;

/** One hump, cos² shaped, of the pulse width, centred on 0. */
export function hump(u: number, amp: number): number {
  if (Math.abs(u) >= PULSE_WIDTH / 2) return 0;
  const c = Math.cos((Math.PI * u) / PULSE_WIDTH);
  return amp * c * c;
}

/** A pulse sent from one end, starting just off the rope. */
export function sendPulse(from: "left" | "right", amp: number): Pulse {
  return from === "left" ? { c: -PULSE_WIDTH / 2, dir: 1, amp } : { c: LENGTH + PULSE_WIDTH / 2, dir: -1, amp };
}

/** Moves everything on by dt seconds. */
export function step(s: WaveState, p: WaveParams, dt: number) {
  s.t += dt;
  const f = p.mode === "standing" ? standingFrequency(p) : p.f;
  const phase = s.phase + 2 * Math.PI * f * dt;
  s.phase = phase % (2 * Math.PI);
  s.sent += Math.round((phase - s.phase) / (2 * Math.PI));
  s.front = Math.min(LENGTH * 4, s.front + p.v * dt);
  for (const q of s.pulses) q.c += q.dir * p.v * dt;
  // Pulses gone for good: off the far end, or (reflected) back off the near one.
  const gone = (q: Pulse) =>
    p.mode === "reflection" ? q.c > 2 * LENGTH + PULSE_WIDTH : q.dir > 0 ? q.c > LENGTH + PULSE_WIDTH / 2 : q.c < -PULSE_WIDTH / 2;
  s.pulses = s.pulses.filter((q) => !gone(q));
}

/** The parts that add up to the displacement at x, for drawing them dashed. */
export function partsAt(s: WaveState, p: WaveParams, x: number): number[] {
  if (p.mode === "waves") {
    if (x > s.front) return [0];
    return [p.amp * Math.sin(s.phase - (2 * Math.PI * x) / wavelength(p))];
  }
  if (p.mode === "standing") {
    // Two equal waves travelling opposite ways: A sin(kx − ωt) + A sin(kx + ωt) = 2A sin kx cos ωt.
    const k = (p.harmonic * Math.PI) / LENGTH;
    return [p.amp * Math.sin(k * x - s.phase), p.amp * Math.sin(k * x + s.phase)];
  }
  if (p.mode === "reflection") {
    // The reflection, by the method of images: a pulse coming back from beyond the end,
    // upside down at a fixed end and the same way up at a free one.
    const sign = p.end === "fixed" ? -1 : 1;
    return s.pulses.flatMap((q) => [hump(x - q.c, q.amp), sign * hump(2 * LENGTH - x - q.c, q.amp)]);
  }
  return s.pulses.map((q) => hump(x - q.c, q.amp));
}

/** The displacement at x (m): up for a transverse wave, along the rope for a longitudinal one. */
export function displacementAt(s: WaveState, p: WaveParams, x: number): number {
  return partsAt(s, p, x).reduce((a, b) => a + b, 0);
}

/** Positions (m) of the crests and troughs (transverse) or compressions and rarefactions (longitudinal) on the rope now. */
export function features(s: WaveState, p: WaveParams): { high: number[]; low: number[] } {
  const lambda = wavelength(p);
  const reach = Math.min(LENGTH, s.front);
  // sin(phase − 2πx/λ) = 1 at x = λ(phase/2π − ¼ − m); for a longitudinal wave the compressions are
  // where the displacement falls fastest along the rope: phase − 2πx/λ = 2πm.
  const offset = p.kind === "transverse" ? [0.25, 0.75] : [0, 0.5];
  const at = (shift: number) => {
    const out: number[] = [];
    const base = s.phase / (2 * Math.PI) - shift;
    for (let m = Math.floor(base - reach / lambda) - 1; m <= Math.ceil(base) + 1; m++) {
      const x = lambda * (base - m);
      if (x >= 0.05 && x <= reach - 0.05) out.push(x);
    }
    return out.sort((a, b) => a - b);
  };
  return { high: at(offset[0]), low: at(offset[1]) };
}

/** Nodes (m) of the standing wave: where it never moves. */
export function nodes(p: Pick<WaveParams, "harmonic">): number[] {
  return Array.from({ length: p.harmonic + 1 }, (_, m) => (m * LENGTH) / p.harmonic);
}
export function antinodes(p: Pick<WaveParams, "harmonic">): number[] {
  return Array.from({ length: p.harmonic }, (_, m) => ((m + 0.5) * LENGTH) / p.harmonic);
}

/** How much a longitudinal wave is drawn displaced: kept small enough that the coils never cross. */
export function drawnLongitudinalAmp(p: Pick<WaveParams, "amp" | "f" | "v">): number {
  return Math.min(p.amp, (0.7 * wavelength(p)) / (2 * Math.PI));
}

// ---------- the working ----------

/** Two decimals at most, with a true minus sign. */
const n2 = (x: number) => formatNumber(x, 2).replace(/^-0$/, "0").replace(/^-/, "−");

export function memo(p: WaveParams): MemoStep[] {
  if (p.mode === "waves") {
    const lambda = wavelength(p);
    return [
      { head: "The wave equation", lines: ["v = fλ", `λ = v/f = ${n2(p.v)}/${n2(p.f)} = ${n2(lambda)} m`] },
      { head: "The period", lines: [`T = 1/f = 1/${n2(p.f)} = ${n2(period(p))} s`] },
      {
        head: p.kind === "transverse" ? "A transverse wave" : "A longitudinal wave",
        lines: [
          p.kind === "transverse"
            ? "The particles move up and down, at right angles to the direction the wave travels."
            : "The particles move back and forth, parallel to the direction the wave travels.",
          p.kind === "transverse" ? `λ is the distance between two crests (or two troughs): ${n2(lambda)} m.` : `λ is the distance between two compressions (or two rarefactions): ${n2(lambda)} m.`,
        ],
      },
    ];
  }
  if (p.mode === "pulses") {
    const sum = p.left + p.right;
    return [
      { head: "The principle of superposition", lines: ["Where two pulses meet, the displacement is the algebraic sum of their displacements."] },
      {
        head: "When they overlap exactly",
        lines: [
          `${n2(p.left)} + (${n2(p.right)}) = ${n2(sum)} m`,
          p.left * p.right > 0 ? "Both on the same side: constructive interference, a bigger pulse." : p.left * p.right < 0 ? (Math.abs(sum) < 1e-9 ? "Equal and opposite: destructive interference, and for that instant the rope is flat." : "On opposite sides: destructive interference, a smaller pulse.") : "One pulse has no height, so the other is unchanged.",
          "Afterwards each pulse carries on unchanged, as if the other hadn't been there.",
        ],
      },
    ];
  }
  if (p.mode === "reflection") {
    return [
      {
        head: p.end === "fixed" ? "A fixed end" : "A free end",
        lines:
          p.end === "fixed"
            ? [`The pulse pulls ${p.left < 0 ? "down" : "up"} on the wall; by Newton's third law the wall pulls ${p.left < 0 ? "up" : "down"} on the rope.`, "So the pulse is reflected inverted: a phase change of 180°."]
            : [`The ring slides freely ${p.left < 0 ? "down" : "up"} the pole and the rope's end flicks back.`, "So the pulse is reflected the same way up: no phase change."],
      },
      { head: "Speed", lines: [`The reflected pulse travels back at the same speed, ${n2(p.v)} m·s⁻¹, in the same rope.`] },
    ];
  }
  const lambda = standingWavelength(p);
  return [
    { head: "Wavelength", lines: [`${p.harmonic} loop${p.harmonic > 1 ? "s" : ""} on the rope, each half a wavelength:`, `λ = 2L/n = 2(${LENGTH})/${p.harmonic} = ${n2(lambda)} m`] },
    { head: "Frequency", lines: ["f = v/λ", `f = ${n2(p.v)}/${n2(lambda)} = ${n2(standingFrequency(p))} Hz`] },
    { head: "Nodes and antinodes", lines: [`${p.harmonic + 1} nodes (N), where the rope never moves, and ${p.harmonic} antinodes (A), where it moves most: 2A = ${n2(2 * p.amp)} m.`] },
  ];
}
