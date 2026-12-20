// The Wave Machine's settings, remembered in localStorage.

import { create } from "zustand";
import type { WaveParams } from "./waveModel";
import { knownStep } from "../shared/timeSteps";

export type WaveGraph = "position" | "time";

export interface WaveOptions {
  /** Displacement against position (a snapshot of the rope), or the red particle's against time. */
  graph: WaveGraph;
  /** The time scale: how many times slower than real time it runs (one of SLOWS). */
  slow: number;
  /** How far a step back or on goes, s (one of WAVE_STEPS). */
  step: number;
  /** Crests and troughs, compressions and rarefactions, λ, nodes and antinodes marked. */
  labels: boolean;
  /** The parts that add up, drawn dashed: each pulse, or a standing wave's two travelling waves. */
  parts: boolean;
  question: boolean;
  values: boolean;
}

export const LIMITS = { f: [0.2, 2], v: [0.5, 5], amp: [0.1, 0.8], left: [-0.8, 0.8], right: [-0.8, 0.8], harmonic: [1, 6], mark: [0, 10] } as const;

export const DEFAULT_PARAMS: WaveParams = { mode: "waves", kind: "transverse", f: 0.5, v: 2, amp: 0.4, left: 0.5, right: 0.3, end: "fixed", harmonic: 3, mark: 5 };
/** The step sizes offered, s: the shared ones and half a second, as a wave moves only millimetres in a millisecond. */
export const WAVE_STEPS = [0.001, 0.01, 0.1, 0.5] as const;

/** The time scales offered: real time, or 2, 4 or 10 times slower. */
export const SLOWS = [1, 2, 4, 10] as const;

export const DEFAULT_OPTIONS: WaveOptions = { graph: "position", slow: 1, step: 0.5, labels: true, parts: true, question: false, values: true };

const PARAMS_KEY = "classkernel.wave-machine.params";
const OPTIONS_KEY = "classkernel.wave-machine.options";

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

export function validParams(v: unknown): WaveParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const num = (k: keyof typeof LIMITS) => {
    const x = o[k];
    const [lo, hi] = LIMITS[k];
    return typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : DEFAULT_PARAMS[k];
  };
  return {
    mode: o.mode === "pulses" || o.mode === "reflection" || o.mode === "standing" ? o.mode : "waves",
    kind: o.kind === "longitudinal" ? "longitudinal" : "transverse",
    f: num("f"),
    v: num("v"),
    amp: num("amp"),
    left: num("left"),
    right: num("right"),
    end: o.end === "free" ? "free" : "fixed",
    harmonic: Math.round(num("harmonic")),
    mark: num("mark"),
  };
}

export function validOptions(v: unknown): WaveOptions {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    graph: o.graph === "time" ? "time" : "position",
    // Slow motion was once a switch, at a quarter of real speed.
    slow: o.slow === true ? 4 : (SLOWS as readonly unknown[]).includes(o.slow) ? (o.slow as number) : 1,
    step: knownStep(o.step, WAVE_STEPS, DEFAULT_OPTIONS.step),
    labels: o.labels !== false,
    parts: o.parts !== false,
    question: o.question === true,
    values: o.values !== false,
  };
}

interface WaveStore {
  params: WaveParams;
  options: WaveOptions;
  setParams(patch: Partial<WaveParams>): void;
  setOptions(patch: Partial<WaveOptions>): void;
}

export const useWaves = create<WaveStore>((set, get) => ({
  params: validParams(load(PARAMS_KEY)),
  options: validOptions(load(OPTIONS_KEY)),
  setParams: (patch) => {
    const params = validParams({ ...get().params, ...patch });
    save(PARAMS_KEY, params);
    set({ params });
  },
  setOptions: (patch) => {
    const options = validOptions({ ...get().options, ...patch });
    save(OPTIONS_KEY, options);
    set({ options });
  },
}));
