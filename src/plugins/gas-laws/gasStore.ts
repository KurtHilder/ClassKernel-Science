// Gas Laws' settings: the law, the gas and the bath, each law's readings, and
// what the picture and graph show. Settings are remembered in localStorage;
// the readings last for the lesson (until the browser tab is closed).

import { create } from "zustand";
import { DEFAULT_PARAMS, GasParams, GraphKind, LIMITS, Law, Reading, takeReading } from "./gasModel";
import { readKept, sameShape } from "../shared/useKept";

interface Options {
  /** Each law's graph: the raw one (p–V, V–θ, p–θ) or its straight-line form. */
  graph: Record<Law, GraphKind>;
  /** The gas's particles drawn moving in the syringe. */
  particles: boolean;
  /** The law's own line (an ideal gas) drawn faintly on the graph. */
  theory: boolean;
  question: boolean;
  values: boolean;
}

/** The most readings a table holds. */
export const MAX_READINGS = 12;

const PARAMS_KEY = "classkernel.gas-laws.params";
const OPTIONS_KEY = "classkernel.gas-laws.options";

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

export function validParams(v: unknown): GasParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const num = (k: keyof typeof LIMITS) => {
    const x = o[k];
    const [lo, hi] = LIMITS[k];
    return typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : DEFAULT_PARAMS[k];
  };
  return {
    law: o.law === "charles" || o.law === "pressure" ? o.law : "boyle",
    n: num("n"),
    volume: num("volume"),
    temp: Math.round(num("temp")),
    errors: o.errors === true,
  };
}

export function validOptions(v: unknown): Options {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const g = o.graph && typeof o.graph === "object" ? (o.graph as Record<string, unknown>) : {};
  const kind = (k: Law): GraphKind => (g[k] === "second" ? "second" : "first");
  return {
    graph: { boyle: kind("boyle"), charles: kind("charles"), pressure: kind("pressure") },
    particles: o.particles !== false,
    theory: o.theory === true,
    question: o.question === true,
    values: o.values !== false,
  };
}

interface GasStore {
  params: GasParams;
  options: Options;
  readings: Record<Law, Reading[]>;
  setParams(patch: Partial<GasParams>): void;
  setOptions(patch: Partial<Options>): void;
  setGraph(kind: GraphKind): void;
  /** Add the gas now to the law's table (until it is full). */
  record(): void;
  /** Take the last reading off the table. */
  undo(): void;
  clear(): void;
  defaults(): void;
}

/** A table with a reading in it, to hold what the tab kept against. */
const TABLE: Reading[] = [{ p: 0, V: 0, theta: 0, n: 0 }];

export const useGas = create<GasStore>((set, get) => ({
  params: validParams(load(PARAMS_KEY)),
  options: validOptions(load(OPTIONS_KEY)),
  readings: readKept<Record<Law, Reading[]>>("gas-laws", "readings", { boyle: [], charles: [], pressure: [] }, (kept) =>
    sameShape(kept, { boyle: TABLE, charles: TABLE, pressure: TABLE }),
  ),
  setParams: (patch) => {
    const params = validParams({ ...get().params, ...patch });
    save(PARAMS_KEY, params);
    set({ params });
  },
  setOptions: (patch) => {
    const options = { ...get().options, ...patch };
    save(OPTIONS_KEY, options);
    set({ options });
  },
  setGraph: (kind) => {
    const { options, params } = get();
    get().setOptions({ graph: { ...options.graph, [params.law]: kind } });
  },
  record: () => {
    const { params, readings } = get();
    const list = readings[params.law];
    if (list.length >= MAX_READINGS) return;
    set({ readings: { ...readings, [params.law]: [...list, takeReading(params, list.length)] } });
  },
  undo: () => {
    const { params, readings } = get();
    set({ readings: { ...readings, [params.law]: readings[params.law].slice(0, -1) } });
  },
  clear: () => {
    const { params, readings } = get();
    set({ readings: { ...readings, [params.law]: [] } });
  },
  defaults: () => {
    const params = { ...DEFAULT_PARAMS, law: get().params.law };
    save(PARAMS_KEY, params);
    set({ params });
  },
}));
