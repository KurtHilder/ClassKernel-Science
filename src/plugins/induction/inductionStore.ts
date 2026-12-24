// The induction tool's set-up and results, kept outside the view so leaving
// the screen doesn't lose the observations or the trials. This computer
// remembers the set-up (localStorage); the results last until the browser tab
// is closed.

import { create } from "zustand";
import { loadSaved, oneOf, remember } from "../../lib/saved";
import { DROP_TURNS, MAGNETS, PUSH_RANGES, PUSH_TURNS, Speed, Supply, Trial } from "./induction";
import { STEPS } from "../shared/timeSteps";
import { readKept, sameShape } from "../shared/useKept";

export type Tab = "push" | "drop" | "ring";

export interface InductionParams {
  /** EM-04: the magnet's strength (a MAGNETS id), the coil's turns (a PUSH_TURNS value), the galvanometer's range (a PUSH_RANGES value, V), the pole facing the coil, how fast. */
  pushMagnet: string;
  pushTurns: number;
  pushRange: number;
  pole: "N" | "S";
  speed: Speed;
  /** EM-05: the coil, the magnet and the drop height (m, from the magnet's lower end to the coil's top). */
  dropTurns: number;
  dropMagnet: string;
  height: number;
  /** Play the drop at a tenth of real speed. */
  slow: boolean;
  /** How far one press of a step button moves the drop, s (shared/timeSteps.ts). */
  step: number;
  /** EM-06: the primary's supply, and the AC's (slowed) frequency, Hz. */
  supply: Supply;
  frequency: number;
}

export interface Observation {
  action: string;
  /** The largest emf during it, V, with its sign (0 for none). */
  peak: number;
  /** The range the galvanometer was on when it was read, V (EM-04 only). */
  fullScale?: number;
}

export const DEFAULT_PARAMS: InductionParams = {
  pushMagnet: "standard",
  pushTurns: 200,
  pushRange: PUSH_RANGES[0],
  pole: "N",
  speed: "slow",
  dropTurns: DROP_TURNS[0],
  dropMagnet: "standard",
  height: 0.005,
  slow: true,
  step: 0.001,
  supply: "dc",
  frequency: 1,
};

const PARAMS_KEY = "classkernel.induction.params";

/** The set-up remembered here. A value that is no longer offered (the old 150 turns) falls back to the default. */
function loadParams(): InductionParams {
  const p = loadSaved(PARAMS_KEY, DEFAULT_PARAMS, {
    pushMagnet: (id) => MAGNETS.some((m) => m.id === id),
    pushTurns: oneOf(PUSH_TURNS),
    pushRange: oneOf(PUSH_RANGES),
    pole: oneOf(["N", "S"]),
    speed: oneOf(["slow", "fast"]),
    dropTurns: oneOf(DROP_TURNS),
    dropMagnet: (id) => MAGNETS.some((m) => m.id === id),
    step: oneOf<number>(STEPS),
    supply: oneOf(["dc", "ac"]),
  });
  return { ...p, height: Math.min(0.3, Math.max(0, p.height)), frequency: Math.min(2, Math.max(0.2, p.frequency)) };
}

export interface InductionState {
  tab: Tab;
  params: InductionParams;
  question: boolean;
  /** EM-04's and EM-06's tables: what was done and what the galvanometer did. */
  pushLog: Observation[];
  ringLog: Observation[];
  /** EM-05's recorded first peaks. */
  trials: Trial[];

  setTab(tab: Tab): void;
  setParams(patch: Partial<InductionParams>): void;
  setQuestion(on: boolean): void;
  logPush(o: Observation): void;
  logRing(o: Observation): void;
  clearPushLog(): void;
  clearRingLog(): void;
  addTrial(t: Trial): void;
  removeLastTrial(): void;
  clearTrials(): void;
}

/** Each coil gets at most this many trials in the table. */
export const TRIALS_PER_COIL = 3;

type Results = Pick<InductionState, "pushLog" | "ringLog" | "trials">;
const NO_RESULTS: Results = { pushLog: [], ringLog: [], trials: [] };
/** One result of each kind, to hold what the tab kept against. */
const LOG: Observation[] = [{ action: "", peak: 0 }];
const RESULTS: Results = { pushLog: LOG, ringLog: LOG, trials: [{ turns: 0, peak: 0, magnetId: "", height: 0 }] };

export const useInduction = create<InductionState>((set, get) => ({
  tab: "push",
  params: loadParams(),
  question: false,
  ...readKept("faradays-law", "results", NO_RESULTS, (kept) => sameShape(kept, RESULTS)),

  setTab: (tab) => set({ tab }),
  setParams: (patch) => set({ params: { ...get().params, ...patch } }),
  setQuestion: (on) => set({ question: on }),
  logPush: (o) => set({ pushLog: [...get().pushLog, o] }),
  logRing: (o) => set({ ringLog: [...get().ringLog, o] }),
  clearPushLog: () => set({ pushLog: [] }),
  clearRingLog: () => set({ ringLog: [] }),
  addTrial: (t) => {
    if (get().trials.filter((x) => x.turns === t.turns).length >= TRIALS_PER_COIL) return;
    set({ trials: [...get().trials, t] });
  },
  removeLastTrial: () => set({ trials: get().trials.slice(0, -1) }),
  clearTrials: () => set({ trials: [] }),
}));

useInduction.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
});
