// The circuit on the bench, kept outside the view so it is still there after
// a trip to another screen, with its undo history. This computer also keeps a
// copy (localStorage), so the circuit and the options come back next time;
// nothing goes into the teacher's data folder.

import { create } from "zustand";
import { loadSaved, oneOf, remember, savedText } from "../../lib/saved";
import { Circuit, PartType, Rot, fromFile, toFile } from "./circuit";
import { Precision } from "./drawing";
import { presetById } from "./presets";

export type Mode = "build" | "run";
export type Tool = "select" | "wire" | "erase" | PartType;
export type Selection = { kind: "part"; id: string } | { kind: "wire"; edges: string[] } | null;

/** How fast time runs while it runs: a hundredth (to watch a lamp's filament warm) to a hundred times (a resistor's). */
export const SPEEDS = [0.01, 0.1, 1, 10, 100] as const;
export type Speed = (typeof SPEEDS)[number];

export interface CircuitOptions {
  grid: boolean;
  junctionDots: boolean;
  /** Show the current moving round the circuit while it runs. */
  flow: boolean;
  /** Show it as electron flow (− to +) rather than conventional current. */
  electrons: boolean;
  precision: Precision;
  /** Readouts show "?" so the class can predict first. */
  hideReadings: boolean;
  /** Resistors and rheostats show their temperature: blue when cold, red at 150 °C. */
  heatColours: boolean;
  /** How fast time runs in Run. */
  speed: Speed;
}

const DEFAULT_OPTIONS: CircuitOptions = {
  grid: true,
  junctionDots: true,
  flow: true,
  electrons: false,
  precision: "dp2",
  hideReadings: false,
  heatColours: true,
  speed: 1,
};

const CIRCUIT_KEY = "classkernel.circuit.bench";
const OPTIONS_KEY = "classkernel.circuit.options";
const HISTORY = 100;

/** The circuit remembered here, or the example. */
function loadCircuit(): Circuit {
  return fromFile(savedText(CIRCUIT_KEY)) ?? presetById("series-parallel-lamps")!.make();
}

export interface CircuitState {
  circuit: Circuit;
  past: Circuit[];
  future: Circuit[];
  /** The last change's merge key and time: slider drags merge into one undo step. */
  lastKey: string | null;
  lastAt: number;
  mode: Mode;
  tool: Tool;
  /** Which way a new part goes: across (0) or down (1). */
  placeRot: Rot;
  selection: Selection;
  options: CircuitOptions;

  /** Make a change that Undo can take back. Changes with the same `key` within a second are one step. */
  commit(next: Circuit, key?: string): void;
  /** Change the circuit without a new undo step (a fuse blowing as a result of the last change). */
  amend(next: Circuit): void;
  undo(): void;
  redo(): void;
  setMode(mode: Mode): void;
  setTool(tool: Tool): void;
  setPlaceRot(rot: Rot): void;
  select(selection: Selection): void;
  setOptions(patch: Partial<CircuitOptions>): void;
}

export const useCircuit = create<CircuitState>((set, get) => ({
  circuit: loadCircuit(),
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  mode: "run",
  tool: "select",
  placeRot: 0,
  selection: null,
  options: loadSaved(OPTIONS_KEY, DEFAULT_OPTIONS, { precision: oneOf(["dp2", "sf3"]), speed: oneOf(SPEEDS) }),

  commit: (next, key) => {
    const s = get();
    if (next === s.circuit) return;
    const now = Date.now();
    const merge = key && key === s.lastKey && now - s.lastAt < 1000;
    set({
      circuit: next,
      past: merge ? s.past : [...s.past, s.circuit].slice(-HISTORY),
      future: [],
      lastKey: key ?? null,
      lastAt: now,
    });
  },
  amend: (next) => set({ circuit: next }),
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({ circuit: prev, past: s.past.slice(0, -1), future: [s.circuit, ...s.future], selection: null, lastKey: null });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({ circuit: next, past: [...s.past, s.circuit], future: s.future.slice(1), selection: null, lastKey: null });
  },
  setMode: (mode) => set({ mode, tool: "select" }),
  setTool: (tool) => set({ tool, selection: tool === "select" ? get().selection : null }),
  setPlaceRot: (placeRot) => set({ placeRot }),
  select: (selection) => set({ selection }),
  setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
}));

// Keep this computer's copy up to date.
useCircuit.subscribe((s, before) => {
  if (s.circuit !== before.circuit) remember(CIRCUIT_KEY, s.circuit, toFile);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
