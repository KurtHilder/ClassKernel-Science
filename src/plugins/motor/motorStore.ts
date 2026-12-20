// DC Motor's settings: the motor's values, the switch, which graph, and what
// the picture shows. The settings are remembered in localStorage; the motor's
// motion itself lives in the view (it changes every frame).

import { create } from "zustand";
import { DEFAULT_PARAMS, DEFAULT_SLOW, LIMITS, MotorParams, SLOWS } from "./motor";
import { knownStep } from "../shared/timeSteps";

export type GraphKind = "torque" | "speed" | "current";
export type HandRule = "right" | "fleming";

/** The graphs, with a short name for teacher mode's narrow panel (the graph's axes say the rest). */
export const GRAPHS: Array<{ id: GraphKind; name: string; short: string }> = [
  { id: "torque", name: "Torque–angle", short: "Torque" },
  { id: "speed", name: "Speed–time", short: "Speed" },
  { id: "current", name: "Current–time", short: "Current" },
];

interface Options {
  graph: GraphKind;
  /** Arrows for the current on the coil and in the circuit. */
  current: boolean;
  /** Arrows for the forces on the coil's sides. */
  forces: boolean;
  /** Show a hand rule beside the end view. */
  hand: boolean;
  rule: HandRule;
  question: boolean;
  values: boolean;
  /** The time scale: the picture runs this many times slower than the motor (one of SLOWS). */
  slow: number;
  /** How far a step back or on goes, s (one of STEPS). */
  step: number;
}

const PARAMS_KEY = "classkernel.dc-motor.params";
const OPTIONS_KEY = "classkernel.dc-motor.options";

function load(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered, but it still works.
  }
}

export function validParams(v: unknown): MotorParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const num = (k: keyof typeof LIMITS) => {
    const x = o[k];
    const [lo, hi] = LIMITS[k];
    return typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : DEFAULT_PARAMS[k];
  };
  return {
    voltage: num("voltage"),
    resistance: num("resistance"),
    reversed: o.reversed === true,
    field: num("field"),
    swapped: o.swapped === true,
    turns: Math.round(num("turns")),
    side: num("side"),
    load: num("load"),
    friction: num("friction"),
    backEmf: o.backEmf === true,
  };
}

export function validOptions(v: unknown): Options {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    graph: o.graph === "speed" || o.graph === "current" ? o.graph : "torque",
    current: o.current !== false,
    forces: o.forces !== false,
    hand: o.hand === true,
    rule: o.rule === "fleming" ? "fleming" : "right",
    question: o.question === true,
    values: o.values !== false,
    slow: (SLOWS as readonly unknown[]).includes(o.slow) ? (o.slow as number) : DEFAULT_SLOW,
    step: knownStep(o.step),
  };
}

interface MotorStore {
  params: MotorParams;
  options: Options;
  /** The switch: closed, so a current flows. */
  on: boolean;
  /** Paused (by Pause, or by stepping to a moment): the motor stands still in time. */
  paused: boolean;
  /** Bumped by Start again, so the view puts the coil back. */
  resets: number;
  setParams(patch: Partial<MotorParams>): void;
  setOptions(patch: Partial<Options>): void;
  setOn(on: boolean): void;
  setPaused(paused: boolean): void;
  reset(): void;
  /** Back to the values the motor started with. */
  defaults(): void;
}

export const useMotor = create<MotorStore>((set, get) => ({
  params: validParams(load(PARAMS_KEY)),
  options: validOptions(load(OPTIONS_KEY)),
  on: false,
  paused: false,
  resets: 0,
  setParams: (patch) => {
    const params = validParams({ ...get().params, ...patch });
    save(PARAMS_KEY, params);
    set({ params });
  },
  setOptions: (patch) => {
    const options = { ...get().options, ...patch };
    save(OPTIONS_KEY, options);
    set({ options });
  },
  setOn: (on) => set({ on }),
  setPaused: (paused) => set({ paused }),
  reset: () => set({ on: false, paused: false, resets: get().resets + 1 }),
  defaults: () => {
    save(PARAMS_KEY, DEFAULT_PARAMS);
    set({ params: { ...DEFAULT_PARAMS }, on: false, paused: false, resets: get().resets + 1 });
  },
}));
