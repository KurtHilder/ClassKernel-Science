// Time: how the parts warm up after the circuit is switched on.
//
// Every resistor, rheostat and lamp heads for the temperature that the power
// it converts would settle it at, but takes time to get there: each moves a
// fraction of the way at a time (exponentially, with its own time constant),
// a resistor over a minute or so, a lamp's filament in a tenth of a second.
// In a non-ohmic circuit its resistance follows its temperature, which
// changes the currents, which changes where it is heading. An LED doesn't warm
// in this model, but carry more than it can take for a moment and it burns out.
//
// A fuse blows the moment its current passes its rating, as in solve().

import { Circuit, Part, updatePart } from "./circuit";
import { LED_MAX, ROOM, Solution, Warmth, settledTemperature, solveNow } from "./solve";

/** How long each kind of part takes to warm up or cool down, s: its time constant (it gets about 63 % of the way in that time). */
export const WARM_TIME = {
  /** A resistor or rheostat: settled in a couple of minutes. */
  resistor: 30,
  /** A lamp's filament: settled in under half a second. */
  lamp: 0.1,
  /** An overloaded LED: burnt out within about a tenth of a second. */
  led: 0.1,
};

/** A moment after switch-on: the time, and how warm each part is. */
export interface Moment extends Warmth {
  /** Time since switch-on, s. */
  t: number;
  /** LEDs: the current each has been carrying lately, A (it lags the current now); past LED_MAX it burns out. */
  over: Record<string, number>;
  /** LEDs: each junction's pd at the last solve, V, where the next one starts. */
  vj: Record<string, number>;
}

/** The moment the circuit is switched on: no time gone, everything at room temperature. */
export function switchOn(): Moment {
  return { t: 0, T: {}, filament: {}, over: {}, vj: {} };
}

/** The circuit and its readings a moment later. */
export interface Step {
  moment: Moment;
  /** The circuit, with any fuse that blew or LED that burnt out along the way marked so (the same object if none did). */
  circuit: Circuit;
  /** The readings at the end. */
  solution: Solution;
}

/** How long a part takes to warm, s (Infinity: it doesn't). */
function warmTime(p: Part): number {
  if (p.type === "resistor" || p.type === "rheostat") return WARM_TIME.resistor;
  if (p.type === "lamp") return WARM_TIME.lamp;
  if (p.type === "led") return WARM_TIME.led;
  return Infinity;
}

/**
 * Move x towards `target` for h seconds, with time constant tau: exact while
 * the target holds still. However long the step, it keeps at least 30 % of
 * the gap, so a part far quicker than the step settles over a few steps and
 * doesn't swing past where it is heading.
 */
function relax(x: number, target: number, h: number, tau: number): number {
  return target + (x - target) * Math.max(Math.exp(-h / tau), 0.3);
}

/** At most this many solves for one step of time, however long the step. */
const MAX_STEPS = 200;

/**
 * Move a moment on by dt seconds with the circuit as it stands. The time is cut
 * into steps of a quarter of the quickest part's warm-up time (or fewer, at
 * most MAX_STEPS), and each step solves the circuit and warms each part
 * towards where its power now is taking it.
 */
export function advance(c: Circuit, m: Moment, dt: number): Step {
  const next: Moment = { t: m.t, T: { ...m.T }, filament: { ...m.filament }, over: { ...m.over }, vj: { ...m.vj } };
  let circuit = c;
  if (dt > 0) {
    const quickest = Math.min(Infinity, ...c.parts.map(warmTime));
    const n = Number.isFinite(quickest) ? Math.min(MAX_STEPS, Math.max(1, Math.ceil(dt / (quickest / 4)))) : 1;
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      const s = solveNow(circuit, next, next.vj, false);
      for (const id of s.blown) circuit = updatePart(circuit, id, { blown: true });
      for (const p of circuit.parts) {
        const r = s.parts[p.id];
        if (!r) continue;
        if (p.type === "resistor" || p.type === "rheostat") {
          next.T[p.id] = relax(next.T[p.id] ?? ROOM, settledTemperature(p, r.P), h, WARM_TIME.resistor);
        } else if (p.type === "lamp") {
          next.filament[p.id] = relax(next.filament[p.id] ?? 0, Math.abs(r.P), h, WARM_TIME.lamp);
        } else if (p.type === "led" && !p.blown) {
          const lately = relax(next.over[p.id] ?? 0, Math.max(0, r.I), h, WARM_TIME.led);
          next.over[p.id] = lately;
          if (lately > LED_MAX) {
            circuit = updatePart(circuit, p.id, { blown: true });
            delete next.over[p.id];
          }
        }
      }
      next.t += h;
    }
  }
  return { moment: next, circuit, solution: solveNow(circuit, next, next.vj) };
}
