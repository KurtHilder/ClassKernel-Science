// Heating and cooling a substance: the energy put in (or taken out) sets its
// temperature and how much of it has melted and boiled. Between the melting
// and boiling points the energy warms it (Q = mcΔT); at them it changes the
// state instead (Q = mL), so the temperature stays put while it melts or boils.
// That gives the heating curve its flat parts, of the right lengths: water's
// boiling plateau is about seven times as long as its melting one.
//
// The box is sealed, so the gas stays in the picture; the heater (or the
// cooler) gives or takes energy at a steady rate, so heating and cooling are
// mirror images. A real tube cooling in air slows down as it nears room
// temperature; the textbook curve here doesn't.

import { formatNumber } from "../numbers";

export type SubstanceId = "water" | "ethanol" | "stearic";

/** A temperature in °C, whole degrees, with a proper minus sign: "−114". */
export function deg(T: number): string {
  return formatNumber(Math.round(T) === 0 ? 0 : T, 0).replace(/^-/, "−");
}

export interface Substance {
  id: SubstanceId;
  name: string;
  /** The melting and boiling points, °C. */
  mp: number;
  bp: number;
  /** Specific heat capacities, J·kg⁻¹·K⁻¹. */
  cSolid: number;
  cLiquid: number;
  cGas: number;
  /** Latent heats of fusion and vaporisation, J·kg⁻¹. */
  lf: number;
  lv: number;
  /** The range shown, °C: it starts here as a solid, and heating stops at the top. */
  tMin: number;
  tMax: number;
  /** The heater's (and the cooler's) power, W: chosen so each run takes about ten minutes. */
  power: number;
  /** Where its values come from, for the notes. */
  source: string;
}

/** The mass in the box, kg. */
export const MASS = 0.1;

export const SUBSTANCES: Record<SubstanceId, Substance> = {
  water: {
    id: "water",
    name: "Water",
    mp: 0,
    bp: 100,
    cSolid: 2100,
    cLiquid: 4200,
    cGas: 2000,
    lf: 334e3,
    lv: 2260e3,
    tMin: -20,
    tMax: 120,
    power: 500,
    source: "textbook values",
  },
  ethanol: {
    id: "ethanol",
    name: "Ethanol",
    mp: -114,
    bp: 78,
    cSolid: 1400,
    cLiquid: 2440,
    cGas: 1420,
    lf: 106e3,
    lv: 838e3,
    tMin: -130,
    tMax: 100,
    power: 250,
    source: "approximate values from the NIST Chemistry WebBook",
  },
  stearic: {
    id: "stearic",
    name: "Stearic acid",
    mp: 69,
    // It boils far above the range shown (and decomposes near there), so it never boils here.
    bp: 361,
    cSolid: 1600,
    cLiquid: 2300,
    cGas: 2000,
    lf: 200e3,
    lv: 0,
    tMin: 20,
    tMax: 100,
    power: 50,
    source: "approximate values; it melts at about 69 °C",
  },
};

export const SUBSTANCE_IDS: SubstanceId[] = ["water", "ethanol", "stearic"];

export type Phase = "solid" | "melting" | "liquid" | "boiling" | "gas";

export interface MatterState {
  /** Temperature, °C. */
  T: number;
  /** How much has melted (is liquid or gas), 0–1. */
  melted: number;
  /** How much has boiled (is gas), 0–1. */
  boiled: number;
  phase: Phase;
}

/** Does it boil within the range shown? */
export function boils(s: Substance): boolean {
  return s.bp < s.tMax;
}

/** The energy (J, from a solid at the bottom of the range) where each stretch ends. */
export function stages(s: Substance): { warmSolid: number; melt: number; warmLiquid: number; boil: number; top: number } {
  const warmSolid = MASS * s.cSolid * (s.mp - s.tMin);
  const melt = warmSolid + MASS * s.lf;
  if (!boils(s)) {
    const top = melt + MASS * s.cLiquid * (s.tMax - s.mp);
    return { warmSolid, melt, warmLiquid: top, boil: top, top };
  }
  const warmLiquid = melt + MASS * s.cLiquid * (s.bp - s.mp);
  const boil = warmLiquid + MASS * s.lv;
  const top = boil + MASS * s.cGas * (s.tMax - s.bp);
  return { warmSolid, melt, warmLiquid, boil, top };
}

/** The state after E joules have gone in, from a solid at the bottom of the range. */
export function stateAt(s: Substance, E: number): MatterState {
  const st = stages(s);
  const e = Math.max(0, Math.min(st.top, E));
  if (e < st.warmSolid) return { T: s.tMin + e / (MASS * s.cSolid), melted: 0, boiled: 0, phase: "solid" };
  if (e < st.melt) return { T: s.mp, melted: (e - st.warmSolid) / (st.melt - st.warmSolid), boiled: 0, phase: "melting" };
  if (!boils(s) || e < st.warmLiquid) return { T: s.mp + (e - st.melt) / (MASS * s.cLiquid), melted: 1, boiled: 0, phase: "liquid" };
  if (e < st.boil) return { T: s.bp, melted: 1, boiled: (e - st.warmLiquid) / (st.boil - st.warmLiquid), phase: "boiling" };
  return { T: s.bp + (e - st.boil) / (MASS * s.cGas), melted: 1, boiled: 1, phase: "gas" };
}

/** The energy for a temperature, on the warming stretches (a solid below the melting point, and so on). */
export function energyAt(s: Substance, T: number): number {
  const st = stages(s);
  const t = Math.max(s.tMin, Math.min(s.tMax, T));
  if (t <= s.mp) return MASS * s.cSolid * (t - s.tMin);
  if (!boils(s) || t <= s.bp) return st.melt + MASS * s.cLiquid * (t - s.mp);
  return st.boil + MASS * s.cGas * (t - s.bp);
}

export type Heater = "heat" | "off" | "cool";

/** What the heater is doing to the change of state, in words: melting when heating, freezing when cooling. */
export function phaseName(phase: Phase, heater: Heater): string {
  if (phase === "melting") return heater === "cool" ? "freezing" : heater === "heat" ? "melting" : "solid and liquid";
  if (phase === "boiling") return heater === "cool" ? "condensing" : heater === "heat" ? "boiling" : "liquid and gas";
  return phase;
}

/** The run: the energy in the box, the heater, and the temperature against time. */
export interface HeatRun {
  substance: SubstanceId;
  /** J, from a solid at the bottom of the range. */
  E: number;
  heater: Heater;
  /** Model time, s. */
  t: number;
  /** [t (s), T (°C), the phase name], about every model second, and wherever the phase changes. */
  history: Array<[number, number, string]>;
  /** Why the heater switched itself off, if it did. */
  stopped: string | null;
}

/** A new run: a solid at the bottom of the range, ready to heat; or (to cool) at the top. */
export function createRun(substance: SubstanceId, from: "bottom" | "top" = "bottom"): HeatRun {
  const s = SUBSTANCES[substance];
  const E = from === "bottom" ? 0 : stages(s).top;
  const heater: Heater = from === "bottom" ? "heat" : "cool";
  const st = stateAt(s, E);
  return { substance, E, heater, t: 0, history: [[0, st.T, phaseName(st.phase, heater)]], stopped: null };
}

/**
 * Move the run on by dt seconds of model time. Once the heater has switched itself off the run is over: its clock stands
 * still, so the graph keeps its shape, until the heater is set again.
 */
export function stepRun(run: HeatRun, dt: number): void {
  if (dt <= 0 || run.stopped) return;
  const s = SUBSTANCES[run.substance];
  const top = stages(s).top;
  const sign = run.heater === "heat" ? 1 : run.heater === "cool" ? -1 : 0;
  // Steps of at most half a second, so the history keeps the corners of the curve.
  let left = dt;
  while (left > 1e-12) {
    const h = Math.min(0.5, left);
    left -= h;
    run.t += h;
    run.E = Math.max(0, Math.min(top, run.E + sign * s.power * h));
    const now = stateAt(s, run.E);
    const name = phaseName(now.phase, run.heater);
    const last = run.history[run.history.length - 1];
    if (run.t - last[0] >= 1 || name !== last[2]) run.history.push([run.t, now.T, name]);
    if (sign > 0 && run.E >= top) {
      run.heater = "off";
      run.stopped = `It reached ${deg(s.tMax)} °C, the top of the range: the heater switched off.`;
      run.history.push([run.t, now.T, phaseName(now.phase, "off")]);
      break;
    }
    if (sign < 0 && run.E <= 0) {
      run.heater = "off";
      run.stopped = `It reached ${deg(s.tMin)} °C, the bottom of the range: the cooling switched off.`;
      run.history.push([run.t, now.T, phaseName(now.phase, "off")]);
      break;
    }
  }
}

/** Turn the heater on (heat), off, or to cooling, recording the change. */
export function setHeater(run: HeatRun, heater: Heater): void {
  if (run.heater === heater) return;
  run.heater = heater;
  run.stopped = null;
  const s = SUBSTANCES[run.substance];
  const now = stateAt(s, run.E);
  run.history.push([run.t, now.T, phaseName(now.phase, heater)]);
}

/** What the energy is doing now, in words. */
export function energyText(s: Substance, st: MatterState, heater: Heater): string {
  if (heater === "off") return "The heater is off, so the temperature stays the same. The particles keep moving.";
  const heating = heater === "heat";
  const t = `${deg(st.T)} °C`;
  const mp = `${deg(s.mp)} °C`;
  const bp = `${deg(s.bp)} °C`;
  switch (st.phase) {
    case "melting":
      return heating
        ? `It is melting at ${mp}. The energy goes into overcoming the forces that hold the particles in place, not into making them move faster, so the temperature stays at ${mp} until it has all melted.`
        : `It is freezing at ${mp}. As the particles settle into a regular pattern, the forces between them pull them together and energy is given out, so the temperature stays at ${mp} until it has all frozen.`;
    case "boiling":
      return heating
        ? `It is boiling at ${bp}. The energy goes into pulling the particles right away from each other, so the temperature stays at ${bp} until it has all boiled.`
        : `It is condensing at ${bp}. As the particles come together, energy is given out, so the temperature stays at ${bp} until it has all condensed.`;
    case "solid":
      return heating
        ? `A solid at ${t}. The energy makes the particles vibrate faster, so the temperature rises.`
        : `A solid at ${t}. The particles vibrate more slowly as energy is taken away, so the temperature falls.`;
    case "liquid":
      return heating
        ? `A liquid at ${t}. The energy makes the particles move faster, so the temperature rises.`
        : `A liquid at ${t}. The particles move more slowly as energy is taken away, so the temperature falls.`;
    case "gas":
      return heating
        ? `A gas at ${t}. The energy makes the particles move faster, so the temperature rises.`
        : `A gas at ${t}. The particles move more slowly as energy is taken away, so the temperature falls.`;
  }
}
