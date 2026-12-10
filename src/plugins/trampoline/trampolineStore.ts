// The trampoline run, kept outside the view so leaving the screen doesn't lose
// the set-up or where the run had got to. This computer remembers the set-up
// and the display options (localStorage); nothing goes into the data folder.

import { create } from "zustand";
import { DEFAULT_PARAMS, RELEASES, TrampParams, canLetGo } from "./trampoline";
import { STEPS } from "../shared/timeSteps";
import type { Positive } from "./memo";

export interface TrampOptions {
  positive: Positive;
  /** How fast the run plays: 1 real time, 0,5 or 0,25 slowed down. */
  rate: number;
  showX: boolean;
  showV: boolean;
  showA: boolean;
  values: boolean;
  question: boolean;
  /** How far one press of a step button moves the run, s. */
  step: number;
}

const DEFAULT_OPTIONS: TrampOptions = { positive: "up", rate: 0.5, showX: true, showV: true, showA: true, values: true, question: false, step: 0.001 };

const PARAMS_KEY = "classkernel.trampoline.params";
const OPTIONS_KEY = "classkernel.trampoline.options";

/** The values a remembered choice may take; anything else (an older version's) falls back to the default. */
const CHOICES: Record<string, readonly unknown[]> = {
  hold: ["head", "chest"],
  mat: ["springy", "instant"],
  release: RELEASES.map((r) => r.id),
  positive: ["up", "down"],
  rate: [1, 0.5, 0.25],
  step: [...STEPS],
};

function load<T extends object>(key: string, fallback: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>;
    const out = { ...fallback };
    for (const k of Object.keys(fallback) as Array<keyof T>) {
      const v = saved[k];
      if (typeof v !== typeof fallback[k] || (typeof v === "number" && !Number.isFinite(v))) continue;
      const allowed = CHOICES[k as string];
      if (allowed && !allowed.includes(v)) continue;
      out[k] = v as T[keyof T];
    }
    return out;
  } catch {
    return { ...fallback };
  }
}

function remember(key: string, value: object) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered on this computer; it still works until the page closes.
  }
}

export interface TrampState {
  params: TrampParams;
  options: TrampOptions;
  /** Time into the run, s. */
  t: number;
  running: boolean;
  /** When Let go was pressed (with the button), or null. */
  pressedAt: number | null;
  /** The furthest the run has got, s: how far the time slider reaches while the end isn't known yet. */
  reached: number;

  setParams(patch: Partial<TrampParams>): void;
  setOptions(patch: Partial<TrampOptions>): void;
  setT(t: number): void;
  setRunning(running: boolean): void;
  /** Pause at a chosen moment (the step buttons, the slider). */
  goTo(t: number): void;
  letGo(): void;
  reset(): void;
}

export const useTrampoline = create<TrampState>((set, get) => ({
  params: load(PARAMS_KEY, DEFAULT_PARAMS),
  options: load(OPTIONS_KEY, DEFAULT_OPTIONS),
  t: 0,
  running: false,
  pressedAt: null,
  reached: 0,

  // Any change starts the run again from the beginning.
  setParams: (patch) => set({ params: { ...get().params, ...patch }, t: 0, running: false, pressedAt: null, reached: 0 }),
  setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
  setT: (t) => set({ t, reached: Math.max(get().reached, t) }),
  setRunning: (running) => set({ running }),
  goTo: (t) => set({ t: Math.max(0, t), running: false, reached: Math.max(get().reached, t) }),
  // Going back to before the moment Let go was pressed and pressing it again moves letting go to now.
  letGo: () => {
    const s = get();
    if (canLetGo(s.params, s.pressedAt, s.t)) set({ pressedAt: s.t });
  },
  reset: () => set({ t: 0, running: false, pressedAt: null, reached: 0 }),
}));

useTrampoline.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
