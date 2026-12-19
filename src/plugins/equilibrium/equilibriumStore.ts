// The run, kept outside the view so leaving the screen doesn't lose it. This
// computer remembers the reaction, its starting conditions and the display
// options (localStorage); nothing goes into the data folder.

import { create } from "zustand";
import { Change, EqSim, REACTIONS, REACTION_IDS, ReactionId, applyChange, createSim, stepSim } from "./equilibrium";
import { ParticleBox, createBox } from "./particles";

export type Speed = 1 | 2 | 4 | 8;

/** What the run starts from: the reaction, the amounts (mol, in species order), the volume (dm³) and the temperature (°C). */
export interface EqParams {
  reaction: ReactionId;
  n: number[];
  V: number;
  T: number;
}

export interface EqOptions {
  speed: Speed;
  /** Numbers on the graphs' axes. */
  values: boolean;
  question: boolean;
}

const DEFAULT_OPTIONS: EqOptions = { speed: 4, values: true, question: false };

const PARAMS_KEY = "classkernel.equilibrium.params";
const OPTIONS_KEY = "classkernel.equilibrium.options";

export function defaultParams(reaction: ReactionId): EqParams {
  const r = REACTIONS[reaction];
  return { reaction, n: [...r.start.n], V: r.start.V, T: r.start.T };
}

function load<T extends object>(key: string, fallback: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>;
    const out = { ...fallback };
    for (const k of Object.keys(fallback) as Array<keyof T>) {
      if (typeof saved[k] === typeof fallback[k] && (typeof saved[k] !== "number" || Number.isFinite(saved[k]))) out[k] = saved[k] as T[keyof T];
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
    // Not remembered on this computer; it still works until the app closes.
  }
}

/** Saved settings that this version can use; anything out of range goes back to the reaction's defaults. */
export function validParams(saved: unknown): EqParams {
  const fallback = defaultParams("n2o4");
  if (!saved || typeof saved !== "object") return fallback;
  const p = saved as Partial<EqParams>;
  if (!REACTION_IDS.includes(p.reaction as ReactionId)) return fallback;
  const r = REACTIONS[p.reaction as ReactionId];
  const d = defaultParams(r.id);
  const n = Array.isArray(p.n) && p.n.length === r.species.length && p.n.every((x, i) => typeof x === "number" && x >= 0 && x <= r.species[i].max) ? p.n : d.n;
  const V = typeof p.V === "number" && p.V >= r.vMin && p.V <= r.vMax ? p.V : d.V;
  const T = typeof p.T === "number" && p.T >= r.tMin && p.T <= r.tMax ? p.T : d.T;
  return { reaction: r.id, n: [...n], V, T };
}

function loadParams(): EqParams {
  try {
    return validParams(JSON.parse(localStorage.getItem(PARAMS_KEY) ?? "null"));
  } catch {
    return defaultParams("n2o4");
  }
}

export interface EqStoreState {
  params: EqParams;
  options: EqOptions;
  /** The run: a mutable simulation the view steps on each frame. */
  sim: EqSim;
  /** Its particles, for the picture. */
  box: ParticleBox;
  seed: number;
  running: boolean;
  /** Bumped as the run goes on, so the readouts re-render. */
  version: number;

  setReaction(reaction: ReactionId): void;
  /** New starting conditions: a new run. */
  setStart(patch: Partial<Omit<EqParams, "reaction">>): void;
  setOptions(patch: Partial<EqOptions>): void;
  setRunning(running: boolean): void;
  /** A fresh run from the same start. */
  reset(): void;
  /** Make a change to the run as it is. */
  change(change: Change): void;
  /** Run on, as fast as it can, until this stretch settles. */
  skip(): void;
  bump(): void;
}

function fresh(params: EqParams, seed: number) {
  const sim = createSim(params.reaction, { n: params.n, V: params.V, T: params.T });
  return { sim, box: createBox(sim, seed), seed, running: false };
}

export const useEquilibrium = create<EqStoreState>((set, get) => {
  const params = loadParams();
  return {
    params,
    options: load(OPTIONS_KEY, DEFAULT_OPTIONS),
    ...fresh(params, 1),
    version: 0,

    setReaction: (reaction) => {
      const s = get();
      if (reaction === s.params.reaction) return;
      const params = defaultParams(reaction);
      set({ params, ...fresh(params, s.seed + 1), version: s.version + 1 });
    },
    setStart: (patch) => {
      const s = get();
      const params = { ...s.params, ...patch };
      set({ params, ...fresh(params, s.seed + 1), version: s.version + 1 });
    },
    setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
    setRunning: (running) => set({ running }),
    reset: () => {
      const s = get();
      set({ ...fresh(s.params, s.seed + 1), version: s.version + 1 });
    },
    change: (change) => {
      const s = get();
      if (applyChange(s.sim, change)) set({ version: s.version + 1 });
    },
    skip: () => {
      const s = get();
      const from = s.sim.t;
      while (s.sim.settledAt === null && s.sim.t - from < 1200) stepSim(s.sim, 0.25);
      set({ version: s.version + 1 });
    },
    bump: () => set({ version: get().version + 1 }),
  };
});

useEquilibrium.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
