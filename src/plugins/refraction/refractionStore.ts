// Refraction and TIR's settings: the set-up and each one's own settings,
// remembered in localStorage, and the block practical's readings, which last
// until the browser tab is closed.

import { create } from "zustand";
import { BlockReading, BlockWay, COLOURS, MEDIA, Setup, blockAngles } from "./optics";
import { readKept, sameShape } from "../shared/useKept";

export type FlatGraph = "angles" | "sines";

export interface RefractionParams {
  setup: Setup;
  /** The boundary: the media above and below, and the angle of incidence. */
  top: string;
  bottom: string;
  angle: number;
  /** The block: its refractive index, which face the light meets first, and the angle at the flat face. */
  blockN: number;
  way: BlockWay;
  blockAngle: number;
  /** The fibre: its core's and cladding's refractive indices, and the angle the light enters at. */
  core: number;
  cladding: number;
  entry: number;
  /** The prism: the angle of incidence, and white light or one colour. */
  incidence: number;
  light: string;
  /** The colours' spread exaggerated four times, so it can be seen. */
  spread: boolean;
}

export interface RefractionOptions {
  flatGraph: FlatGraph;
  question: boolean;
  values: boolean;
}

export const LIMITS = { angle: [0, 89], blockN: [1.3, 2], blockAngle: [0, 89], core: [1.4, 1.7], cladding: [1.3, 1.6], entry: [0, 80], incidence: [20, 85] } as const;

export const DEFAULT_PARAMS: RefractionParams = {
  setup: "flat",
  top: "air",
  bottom: "glass",
  angle: 40,
  blockN: 1.5,
  way: "flat",
  blockAngle: 30,
  core: 1.5,
  cladding: 1.4,
  entry: 20,
  incidence: 50,
  light: "white",
  spread: true,
};

export const MAX_READINGS = 12;

const PARAMS_KEY = "classkernel.refraction.params";
const OPTIONS_KEY = "classkernel.refraction.options";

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

export function validParams(v: unknown): RefractionParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const num = (k: keyof typeof LIMITS) => {
    const x = o[k];
    const [lo, hi] = LIMITS[k];
    return typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : DEFAULT_PARAMS[k];
  };
  const medium = (x: unknown, d: string) => (typeof x === "string" && MEDIA.some((m) => m.id === x) ? x : d);
  return {
    setup: o.setup === "block" || o.setup === "fibre" || o.setup === "prism" ? o.setup : "flat",
    top: medium(o.top, DEFAULT_PARAMS.top),
    bottom: medium(o.bottom, DEFAULT_PARAMS.bottom),
    angle: num("angle"),
    blockN: num("blockN"),
    way: o.way === "curved" ? "curved" : "flat",
    blockAngle: num("blockAngle"),
    core: num("core"),
    cladding: num("cladding"),
    entry: num("entry"),
    incidence: num("incidence"),
    light: typeof o.light === "string" && (o.light === "white" || COLOURS.some((c) => c.name === o.light)) ? o.light : "white",
    spread: o.spread !== false,
  };
}

export function validOptions(v: unknown): RefractionOptions {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { flatGraph: o.flatGraph === "sines" ? "sines" : "angles", question: o.question === true, values: o.values !== false };
}

interface RefractionStore {
  params: RefractionParams;
  options: RefractionOptions;
  readings: BlockReading[];
  setParams(patch: Partial<RefractionParams>): void;
  setOptions(patch: Partial<RefractionOptions>): void;
  /** Read the block's angles off its protractor, to the nearest degree, into the table. */
  record(): void;
  undo(): void;
  clear(): void;
}

/** The readings this tab kept, unless another tab has changed the block since: they are the old block's then. */
function keptReadings(blockN: number): BlockReading[] {
  const none: { blockN: number; readings: BlockReading[] } = { blockN, readings: [] };
  const kept = readKept("refraction", "practical", none, (k) => sameShape(k, { blockN, readings: [{ air: 0, glass: 0 }] }));
  return kept.blockN === blockN ? kept.readings : [];
}

export const useRefraction = create<RefractionStore>((set, get) => ({
  params: validParams(load(PARAMS_KEY)),
  options: validOptions(load(OPTIONS_KEY)),
  readings: keptReadings(validParams(load(PARAMS_KEY)).blockN),
  setParams: (patch) => {
    const params = validParams({ ...get().params, ...patch });
    save(PARAMS_KEY, params);
    // A different block makes the old readings another experiment's.
    const readings = params.blockN !== get().params.blockN ? [] : get().readings;
    set({ params, readings });
  },
  setOptions: (patch) => {
    const options = validOptions({ ...get().options, ...patch });
    save(OPTIONS_KEY, options);
    set({ options });
  },
  record: () => {
    const { params: p, readings } = get();
    const a = blockAngles(p.way, p.blockN, p.blockAngle);
    if (a.air === null || readings.length >= MAX_READINGS) return;
    set({ readings: [...readings, { air: Math.round(a.air), glass: Math.round(a.glass) }] });
  },
  undo: () => set({ readings: get().readings.slice(0, -1) }),
  clear: () => set({ readings: [] }),
}));
