// Limiting Reactants' state: the tab, the reaction, the amounts (kept for each
// reaction, as particles and as moles; grams are typed as grams but kept as
// moles), the prediction, and how far the reaction has got. The settings are
// remembered in localStorage.

import { create } from "zustand";
import { Mode, REACTIONS, ROWING, Reaction, reactionById } from "./limiting";

export type Tab = "rowing" | "reactions";

export const TABS: Array<{ id: Tab; name: string }> = [
  { id: "rowing", name: "Rowing crews" },
  { id: "reactions", name: "Reactions" },
];

export const MODES: Array<{ id: Mode; name: string }> = [
  { id: "particles", name: "Particles" },
  { id: "moles", name: "Moles" },
  { id: "grams", name: "Grams" },
];

/** The most of any one thing: particles drawn exactly, and parts. */
export const MAX_COUNT = 12;
export const MAX_MOLES = 10;

interface Amounts {
  particles: number[];
  moles: number[];
}

interface Settings {
  tab: Tab;
  reaction: string;
  mode: Mode;
  amounts: Record<string, Amounts>;
  /** The actual yield typed for each reaction, g (null: none). */
  actual: Record<string, number | null>;
}

interface Options {
  question: boolean;
  values: boolean;
}

const SETTINGS_KEY = "classkernel.limiting-reactants.settings";
const OPTIONS_KEY = "classkernel.limiting-reactants.options";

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

const startAmounts = (r: Reaction): Amounts => ({ particles: [...r.start.particles], moles: [...r.start.moles] });

function validAmounts(r: Reaction, v: unknown): Amounts {
  const start = startAmounts(r);
  if (!v || typeof v !== "object") return start;
  const o = v as Record<string, unknown>;
  const list = (x: unknown, fallback: number[], max: number, whole: boolean) =>
    Array.isArray(x) && x.length === fallback.length && x.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max)
      ? (x as number[]).map((n) => (whole ? Math.round(n) : n))
      : fallback;
  return { particles: list(o.particles, start.particles, MAX_COUNT, true), moles: list(o.moles, start.moles, MAX_MOLES * 10, false) };
}

export function validSettings(v: unknown): Settings {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const amounts: Record<string, Amounts> = {};
  const saved = o.amounts && typeof o.amounts === "object" ? (o.amounts as Record<string, unknown>) : {};
  for (const r of [ROWING, ...REACTIONS]) amounts[r.id] = validAmounts(r, saved[r.id]);
  const actual: Record<string, number | null> = {};
  const savedActual = o.actual && typeof o.actual === "object" ? (o.actual as Record<string, unknown>) : {};
  for (const r of REACTIONS) {
    const a = savedActual[r.id];
    actual[r.id] = typeof a === "number" && Number.isFinite(a) && a >= 0 ? a : null;
  }
  return {
    tab: o.tab === "rowing" ? "rowing" : "reactions",
    reaction: REACTIONS.some((r) => r.id === o.reaction) ? (o.reaction as string) : REACTIONS[0].id,
    mode: o.mode === "particles" || o.mode === "grams" ? o.mode : "moles",
    amounts,
    actual,
  };
}

export function validOptions(v: unknown): Options {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { question: o.question === true, values: o.values !== false };
}

/** The reaction on screen: the rowing recipe on the warm-up tab. */
export function current(s: Settings): Reaction {
  return s.tab === "rowing" ? ROWING : reactionById(s.reaction);
}

/** Counted in whole particles (or parts), or in moles. */
export function wholeCounts(s: Settings): boolean {
  return s.tab === "rowing" || s.mode === "particles";
}

/** The amounts now: particles or parts, or moles. */
export function amountsNow(s: Settings): number[] {
  const r = current(s);
  const a = s.amounts[r.id];
  return wholeCounts(s) ? a.particles : a.moles;
}

interface LimitingState {
  settings: Settings;
  options: Options;
  /** Which reactant the class thinks runs out first: its index, "exact", or null. */
  prediction: number | "exact" | null;
  /** Seconds since React was pressed (null: not yet). */
  reactT: number | null;
  version: number;
  setTab(tab: Tab): void;
  setReaction(id: string): void;
  setMode(mode: Mode): void;
  setAmount(i: number, value: number): void;
  setActual(grams: number | null): void;
  setOptions(patch: Partial<Options>): void;
  predict(p: number | "exact" | null): void;
  react(): void;
  again(): void;
  /** Runs the reaction on, until `end` seconds. */
  tick(dt: number, end: number): void;
}

export const useLimiting = create<LimitingState>((set, get) => {
  const persist = (settings: Settings) => {
    save(SETTINGS_KEY, settings);
    // A new set-up: back to before the reaction.
    set({ settings, reactT: null, prediction: null, version: get().version + 1 });
  };
  return {
    settings: validSettings(load(SETTINGS_KEY)),
    options: validOptions(load(OPTIONS_KEY)),
    prediction: null,
    reactT: null,
    version: 0,
    setTab: (tab) => persist({ ...get().settings, tab }),
    setReaction: (id) => persist({ ...get().settings, reaction: reactionById(id).id }),
    setMode: (mode) => persist({ ...get().settings, mode }),
    setAmount: (i, value) => {
      const s = get().settings;
      const r = current(s);
      const a = s.amounts[r.id];
      const whole = wholeCounts(s);
      const list = [...(whole ? a.particles : a.moles)];
      list[i] = whole ? Math.max(0, Math.min(MAX_COUNT, Math.round(value))) : Math.max(0, Math.min(MAX_MOLES * 10, value));
      persist({ ...s, amounts: { ...s.amounts, [r.id]: whole ? { ...a, particles: list } : { ...a, moles: list } } });
    },
    setActual: (grams) => {
      const s = get().settings;
      const settings = { ...s, actual: { ...s.actual, [s.reaction]: grams } };
      save(SETTINGS_KEY, settings);
      set({ settings, version: get().version + 1 });
    },
    setOptions: (patch) => {
      const options = { ...get().options, ...patch };
      save(OPTIONS_KEY, options);
      set({ options, version: get().version + 1 });
    },
    predict: (p) => set({ prediction: p, version: get().version + 1 }),
    react: () => set({ reactT: 0, version: get().version + 1 }),
    again: () => set({ reactT: null, prediction: null, version: get().version + 1 }),
    tick: (dt, end) => {
      const t = get().reactT;
      if (t !== null && t < end) set({ reactT: Math.min(end, t + dt) });
    },
  };
});
