// Energy on a Track's settings: the grade, the track's shape, the cart and
// friction, and what is shown. Remembered in localStorage; the run itself is
// the view's (it starts again whenever the track or the cart changes).

import { create } from "zustand";
import { DEFAULT_PARAMS, Grade, LIMITS, MAX_H, POINTS, PRESETS, PresetId, TrackParams } from "./trackModel";

export type GraphKind = "bars" | "position" | "time";

export interface TrackOptions {
  graph: GraphKind;
  /** A quarter of real speed. */
  slow: boolean;
  /** The height marker and the velocity arrow on the cart. */
  arrows: boolean;
  question: boolean;
  values: boolean;
}

const PARAMS_KEY = "classkernel.energy-track.params";
const OPTIONS_KEY = "classkernel.energy-track.options";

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

export function validParams(v: unknown): TrackParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const num = (k: keyof typeof LIMITS) => {
    const x = o[k];
    const [lo, hi] = LIMITS[k];
    return typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : DEFAULT_PARAMS[k];
  };
  const hs = Array.isArray(o.heights) && o.heights.length === POINTS && o.heights.every((h) => typeof h === "number" && Number.isFinite(h) && h >= 0 && h <= MAX_H) ? (o.heights as number[]) : null;
  const presetOk = (x: unknown): x is PresetId => x === "custom" || PRESETS.some((p) => p.id === x);
  return {
    grade: (o.grade === "g12" ? "g12" : "g10") as Grade,
    preset: hs && presetOk(o.preset) ? o.preset : DEFAULT_PARAMS.preset,
    heights: hs ? [...hs] : [...DEFAULT_PARAMS.heights],
    mass: num("mass"),
    friction: num("friction"),
    release: num("release"),
  };
}

export function validOptions(v: unknown): TrackOptions {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    graph: o.graph === "position" || o.graph === "time" ? o.graph : "bars",
    slow: o.slow === true,
    arrows: o.arrows !== false,
    question: o.question === true,
    values: o.values !== false,
  };
}

interface TrackStore {
  params: TrackParams;
  options: TrackOptions;
  setParams(patch: Partial<TrackParams>): void;
  setOptions(patch: Partial<TrackOptions>): void;
  /** One of the preset tracks, with its release point. */
  usePreset(id: Exclude<PresetId, "custom">): void;
  /** Drag one point of the track: it becomes a track of your own. */
  setHeight(i: number, h: number): void;
}

export const useTrack = create<TrackStore>((set, get) => ({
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
  usePreset: (id) => {
    const p = PRESETS.find((x) => x.id === id)!;
    get().setParams({ preset: id, heights: [...p.heights], release: p.release });
  },
  setHeight: (i, h) => {
    const heights = [...get().params.heights];
    heights[i] = Math.round(Math.max(0, Math.min(MAX_H, h)) * 10) / 10;
    get().setParams({ preset: "custom", heights });
  },
}));
