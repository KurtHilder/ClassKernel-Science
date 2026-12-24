// The collision on the track, kept outside the view so leaving the screen
// doesn't lose the set-up or where the run had got to. This computer remembers
// the set-up and the display options (localStorage); nothing goes into the
// data folder.

import { create } from "zustand";
import { between, loadSaved, oneOf, remember } from "../../lib/saved";
import { CollParams, DEFAULT_PARAMS, EXAMPLES } from "./collisions";
import type { Positive } from "./memo";
import { STEPS } from "../shared/timeSteps";

export interface CollOptions {
  positive: Positive;
  /** Slow the run down through the contact, so the class can see it. */
  slowMo: boolean;
  /** The average force on B, dashed over its F–t curve. */
  average: boolean;
  values: boolean;
  question: boolean;
  /** How far one press of a step button moves the run, s (shared/timeSteps.ts). */
  step: number;
}

const DEFAULT_OPTIONS: CollOptions = { positive: "right", slowMo: true, average: true, values: true, question: false, step: 0.001 };

const PARAMS_KEY = "classkernel.collisions.params";
const OPTIONS_KEY = "classkernel.collisions.options";

/** The limits of the boxes in CollisionsView.tsx. */
const mass = between(0.01, 100000);
const velocity = between(-50, 50);

export interface CollState {
  params: CollParams;
  options: CollOptions;
  /** The example last loaded, or "" once anything is changed. */
  example: string;
  /** Time into the run, s. */
  t: number;
  running: boolean;
  /** An earlier contact's force on B, kept dashed to compare. */
  held: { dp: number; dt: number; label: string } | null;

  setParams(patch: Partial<CollParams>): void;
  setOptions(patch: Partial<CollOptions>): void;
  loadExample(id: string): void;
  setT(t: number): void;
  setRunning(running: boolean): void;
  /** Pause at a chosen moment (the step buttons, the slider). */
  goTo(t: number): void;
  reset(): void;
  hold(dp: number, dt: number, label: string): void;
  clearHeld(): void;
}

export const useCollisions = create<CollState>((set, get) => ({
  params: loadSaved(PARAMS_KEY, DEFAULT_PARAMS, {
    kind: oneOf(["stick", "elastic", "given", "explosion", "wall"]),
    massA: mass,
    massB: mass,
    uA: velocity,
    uB: velocity,
    vAGiven: velocity,
    contactTime: between(0.001, 2),
  }),
  options: loadSaved(OPTIONS_KEY, DEFAULT_OPTIONS, { positive: oneOf(["right", "left"]), step: oneOf<number>(STEPS) }),
  example: "",
  t: 0,
  running: false,
  held: null,

  // Any change starts the run again from the beginning.
  setParams: (patch) => set({ params: { ...get().params, ...patch }, example: "", t: 0, running: false }),
  setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
  loadExample: (id) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (ex) set({ params: { ...ex.params }, example: id, t: 0, running: false, held: null });
  },
  setT: (t) => set({ t }),
  setRunning: (running) => set({ running }),
  goTo: (t) => set({ t: Math.max(0, t), running: false }),
  reset: () => set({ t: 0, running: false }),
  hold: (dp, dt, label) => set({ held: { dp, dt, label } }),
  clearHeld: () => set({ held: null }),
}));

useCollisions.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
