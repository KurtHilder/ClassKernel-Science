// The reaction in the beaker, kept outside the view so leaving the screen
// doesn't lose the run. This computer remembers the conditions and the
// display options (localStorage); nothing goes into the data folder.

import { create } from "zustand";
import { between, loadSaved, oneOf, remember } from "../../lib/saved";
import type { Held } from "./drawing";
import { DEFAULT_PARAMS, RateParams, SOLIDS, Sim, Solid, createSim, setCatalyst, setTemperature } from "./rates";

export type Speed = 1 | 2 | 4 | 8;

export interface RateOptions {
  speed: Speed;
  /** Bars of the box's own particles under the Maxwell–Boltzmann curve. */
  histogram: boolean;
  values: boolean;
  question: boolean;
}

const DEFAULT_OPTIONS: RateOptions = { speed: 4, histogram: true, values: true, question: false };

const PARAMS_KEY = "classkernel.reactionRates.params";
const OPTIONS_KEY = "classkernel.reactionRates.options";

export interface RateState {
  params: RateParams;
  options: RateOptions;
  /** The run: a mutable simulation the view steps on each frame. */
  sim: Sim;
  seed: number;
  running: boolean;
  /** A run kept dashed to compare with, and its conditions. */
  held: Held | null;
  /** Bumped as the run goes on, so the readouts re-render. */
  version: number;

  setParams(patch: Partial<RateParams>): void;
  setOptions(patch: Partial<RateOptions>): void;
  setRunning(running: boolean): void;
  /** A fresh run in the same conditions. */
  reset(): void;
  hold(label: string): void;
  clearHeld(): void;
  bump(): void;
}

export const useRates = create<RateState>((set, get) => {
  // The numbers as far as the boxes in ReactionRates.tsx allow them.
  const params = loadSaved(PARAMS_KEY, DEFAULT_PARAMS, {
    reaction: oneOf(["acid", "peroxide"]),
    temperature: between(0, 100),
    concentration: between(0.5, 2),
    surface: oneOf(["lump", "pieces", "powder"]),
    solid: oneOf(Object.keys(SOLIDS) as Solid[]),
  });
  return {
    params,
    options: loadSaved(OPTIONS_KEY, DEFAULT_OPTIONS, { speed: oneOf<Speed>([1, 2, 4, 8]) }),
    sim: createSim(params, 1),
    seed: 1,
    running: false,
    held: null,
    version: 0,

    setParams: (patch) => {
      const s = get();
      const params = { ...s.params, ...patch };
      // Temperature and the catalyst change the run as it goes; more acid, a different metal, another
      // reaction or a different solid in the peroxide starts a new one.
      const fresh = (["concentration", "surface", "reaction", "solid"] as const).some((k) => k in patch && patch[k] !== s.params[k]);
      if (fresh) {
        set({ params, sim: createSim(params, s.seed + 1), seed: s.seed + 1, running: false });
        return;
      }
      if ("temperature" in patch) setTemperature(s.sim, params.temperature);
      if ("catalyst" in patch) setCatalyst(s.sim, params.catalyst);
      set({ params, version: s.version + 1 });
    },
    setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
    setRunning: (running) => set({ running }),
    reset: () => {
      const s = get();
      set({ sim: createSim(s.params, s.seed + 1), seed: s.seed + 1, running: false, version: s.version + 1 });
    },
    hold: (label) => {
      const s = get();
      set({
        held: {
          label,
          gas: [...s.sim.gas],
          temperature: s.sim.params.temperature,
          concentration: s.sim.params.concentration,
          surface: s.sim.params.surface,
          particles: s.sim.startAcid,
          catalyst: s.sim.params.catalyst,
          reaction: s.sim.params.reaction,
          solid: s.sim.params.solid,
        },
      });
    },
    clearHeld: () => set({ held: null }),
    bump: () => set({ version: get().version + 1 }),
  };
});

useRates.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
