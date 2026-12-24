// The slope on the bench, kept outside the view so leaving the screen doesn't
// lose the set-up or the run. This computer also remembers the set-up and the
// display options (localStorage); nothing goes into the data folder.

import { create } from "zustand";
import { between, loadSaved, oneOf, remember } from "../../lib/saved";
import { LabelStyle, Sample } from "./drawing";
import { DEFAULT_PARAMS, MAX_ANGLE, Motion, SlopeParams, startMotion } from "./slope";

export type Speed = 0.25 | 0.5 | 1;

export interface SlopeOptions {
  labels: LabelStyle;
  /** Write each force's size beside it on the free-body diagrams. */
  sizes: boolean;
  /** Draw the forces on the block in the picture too. */
  forcesInPicture: boolean;
  velocity: boolean;
  /** Write the angle's value in the picture (or just θ). */
  angleValue: boolean;
  /** Hide the numbers and the memo for the class to work them out. */
  question: boolean;
  /** What teacher mode's sheet shows beside the readouts: one of the diagrams, or the v–t graph. */
  classGraph: ClassGraph;
}

export type ClassGraph = "block" | "resolved" | "hanging" | "vt";
const CLASS_GRAPHS: ClassGraph[] = ["block", "resolved", "hanging", "vt"];

const DEFAULT_OPTIONS: SlopeOptions = { labels: "symbols", sizes: true, forcesInPicture: false, velocity: true, angleValue: true, question: false, classGraph: "block" };

const PARAMS_KEY = "classkernel.slope.params";
const OPTIONS_KEY = "classkernel.slope.options";

/** The set-up remembered here, as far as the boxes in SlopeSimulator.tsx allow it. */
function loadParams(): SlopeParams {
  const p = loadSaved(PARAMS_KEY, DEFAULT_PARAMS, {
    setup: oneOf(["block", "pulley"]),
    mass: between(0.1, 100),
    hangingMass: between(0.1, 100),
    angle: between(0, MAX_ANGLE),
    muS: between(0, 1.5),
    muK: between(0, 1.5),
    force: between(0, 1000),
    forceDir: oneOf(["up", "down"]),
    forceAngle: between(-90, 90),
    length: between(1, 20),
    start: between(0, 20),
    v0: between(-20, 20),
  });
  return { ...p, muK: Math.min(p.muK, p.muS), start: Math.min(p.start, p.length) };
}

export interface SlopeState {
  params: SlopeParams;
  motion: Motion;
  running: boolean;
  tilting: boolean;
  speed: Speed;
  samples: Sample[];
  options: SlopeOptions;
  /** The example last loaded, for its note. */
  exampleId: string;

  /** Change the set-up. Where the block starts and how fast restart the run; the rest act at once. */
  setParams(patch: Partial<SlopeParams>): void;
  load(params: SlopeParams, exampleId: string): void;
  setMotion(motion: Motion, sample?: boolean): void;
  setRunning(running: boolean): void;
  setTilting(tilting: boolean): void;
  setSpeed(speed: Speed): void;
  setOptions(patch: Partial<SlopeOptions>): void;
  reset(): void;
}

const RESTART: Array<keyof SlopeParams> = ["setup", "start", "v0", "length"];

export const useSlope = create<SlopeState>((set, get) => {
  const params = loadParams();
  const fresh = (p: SlopeParams) => {
    const motion = startMotion(p);
    return { motion, samples: [{ t: 0, v: motion.v }], running: false, tilting: false };
  };
  return {
    params,
    ...fresh(params),
    speed: 1,
    options: loadSaved(OPTIONS_KEY, DEFAULT_OPTIONS, { labels: oneOf(["symbols", "words"]), classGraph: oneOf(CLASS_GRAPHS) }),
    exampleId: "",

    setParams: (patch) => {
      const params = { ...get().params, ...patch };
      if (params.muK > params.muS && !("muK" in patch)) params.muK = params.muS;
      const restart = RESTART.some((k) => k in patch && patch[k] !== get().params[k]);
      set({ params, ...(restart ? fresh(params) : {}) });
    },
    load: (params, exampleId) => set({ params, exampleId, ...fresh(params) }),
    setMotion: (motion, sample = false) => {
      const samples = get().samples;
      set({ motion, samples: sample ? [...samples, { t: motion.t, v: motion.v }].slice(-2000) : samples });
    },
    setRunning: (running) => set({ running, tilting: running ? false : get().tilting }),
    setTilting: (tilting) => set({ tilting, running: tilting ? false : get().running }),
    setSpeed: (speed) => set({ speed }),
    setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
    reset: () => set(fresh(get().params)),
  };
});

useSlope.subscribe((s, before) => {
  if (s.params !== before.params) remember(PARAMS_KEY, s.params);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
