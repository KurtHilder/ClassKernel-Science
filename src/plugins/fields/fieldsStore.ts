// What is on the board, kept outside the view so leaving the screen doesn't
// lose it. This computer remembers each tab's set-up and the display options
// (localStorage); nothing goes into the data folder.

import { create } from "zustand";
import {
  BOARD_H,
  BOARD_W,
  Body,
  CHARGE_UNITS,
  ChargeUnit,
  GridSetup,
  MAX_HEIGHT_R,
  PLANETS,
  PRESETS,
  PlanetId,
  PresetId,
  Setup,
  Tab,
  Vec,
  isFree,
  planetById,
  preset,
  snap,
} from "./fields";

export interface FieldsOptions {
  lines: boolean;
  vectors: boolean;
  distances: boolean;
  /** Numbers on the graphs' axes. */
  values: boolean;
  question: boolean;
}

const DEFAULT_OPTIONS: FieldsOptions = { lines: true, vectors: true, distances: true, values: true, question: false };

/** At most this many charges or masses on the board. */
export const MAX_BODIES = 4;

const TAB_KEY = "classkernel.fields.tab";
const SETUPS_KEY = "classkernel.fields.setups";
const OPTIONS_KEY = "classkernel.fields.options";

function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered on this computer; it still works until the app closes.
  }
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

const num = (x: unknown, lo: number, hi: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

/** A saved set-up this version can use, or null. */
export function validSetup(saved: unknown, tab: Tab): Setup | null {
  if (!saved || typeof saved !== "object") return null;
  const s = saved as Partial<Setup>;
  if (s.tab !== tab || !PRESETS.some((p) => p.id === s.preset && p.tab === tab)) return null;
  if (s.kind === "planet") {
    const p = s as Partial<{ planet: PlanetId; mass: number; height: number }>;
    if (!PLANETS.some((q) => q.id === p.planet)) return null;
    const planet = planetById(p.planet as PlanetId);
    if (!num(p.mass, 0.001, 1e6) || !num(p.height, 0, MAX_HEIGHT_R * planet.radius)) return null;
    return { kind: "planet", tab: "gravity", preset: "planet", planet: planet.id, mass: p.mass, height: p.height };
  }
  if (s.kind !== "grid") return null;
  const g = s as Partial<GridSetup>;
  if (!num(g.square, 1e-3, 1e10) || !(g.chargeUnit && g.chargeUnit in CHARGE_UNITS) || !num(g.massUnit, 1, 1e24)) return null;
  if (!Array.isArray(g.bodies) || g.bodies.length < 1 || g.bodies.length > MAX_BODIES) return null;
  const bodies: Body[] = [];
  for (const b of g.bodies as unknown[]) {
    const x = b as Partial<Body>;
    if (!num(x.x, 0, BOARD_W) || !num(x.y, 0, BOARD_H) || !num(x.amount, tab === "gravity" ? 1e-30 : -1e30, 1e30)) return null;
    bodies.push({ x: x.x, y: x.y, amount: x.amount, ...(typeof x.name === "string" ? { name: x.name } : {}) });
  }
  if (!g.p || !num(g.p.x, 0, BOARD_W) || !num(g.p.y, 0, BOARD_H)) return null;
  const target = g.target === "P" || (typeof g.target === "number" && Number.isInteger(g.target) && g.target >= 0 && g.target < bodies.length) ? g.target : null;
  if (target === null) return null;
  return { kind: "grid", tab, preset: g.preset as PresetId, square: g.square, chargeUnit: g.chargeUnit as ChargeUnit, massUnit: g.massUnit, bodies, p: { x: g.p.x, y: g.p.y }, target };
}

function loadOptions(): FieldsOptions {
  const saved = read(OPTIONS_KEY) as Partial<FieldsOptions> | null;
  const out = { ...DEFAULT_OPTIONS };
  if (saved && typeof saved === "object") for (const k of Object.keys(out) as Array<keyof FieldsOptions>) if (typeof saved[k] === "boolean") out[k] = saved[k] as boolean;
  return out;
}

function loadSetups(): Record<Tab, Setup> {
  const saved = (read(SETUPS_KEY) ?? {}) as Partial<Record<Tab, unknown>>;
  return {
    electric: validSetup(saved.electric, "electric") ?? preset("right"),
    gravity: validSetup(saved.gravity, "gravity") ?? preset("pair"),
  };
}

/** A free spot for a new body: the nearest to the middle of the board. */
export function freeSpot(setup: GridSetup): Vec | null {
  let best: Vec | null = null;
  let d = Infinity;
  for (let y = 1; y < BOARD_H; y += 1) {
    for (let x = 1; x < BOARD_W; x += 1) {
      const v = { x, y };
      if (!isFree(setup, v, -1) || setup.bodies.some((b) => Math.hypot(b.x - x, b.y - y) < 2)) continue;
      const di = Math.hypot(x - BOARD_W / 2, y - BOARD_H / 2);
      if (di < d) {
        d = di;
        best = v;
      }
    }
  }
  return best;
}

export interface FieldsState {
  tab: Tab;
  setups: Record<Tab, Setup>;
  options: FieldsOptions;
  /** Which body the graphs are for (null: the first); not remembered. */
  graphSource: number | null;

  setTab(tab: Tab): void;
  choosePreset(id: PresetId): void;
  /** The tab's preset as it started. */
  startAgain(): void;
  /** Change the set-up on this tab. */
  update(patch: Partial<GridSetup> | Partial<Setup>): void;
  /** Move a body, or P, to a board point (snapped); false if the spot is taken. */
  move(what: "P" | number, to: Vec): boolean;
  setAmount(i: number, amount: number): void;
  addBody(): void;
  removeBody(i: number): void;
  setTarget(target: "P" | number): void;
  setOptions(patch: Partial<FieldsOptions>): void;
  setGraphSource(source: number | null): void;
}

export const useFields = create<FieldsState>((set, get) => {
  const tab = read(TAB_KEY) === "gravity" ? "gravity" : "electric";
  const put = (setup: Setup) => {
    const s = get();
    set({ setups: { ...s.setups, [s.tab]: setup } });
  };
  const grid = (): GridSetup | null => {
    const s = get().setups[get().tab];
    return s.kind === "grid" ? s : null;
  };
  return {
    tab,
    setups: loadSetups(),
    options: loadOptions(),
    graphSource: null,

    setTab: (tab) => set({ tab, graphSource: null }),
    choosePreset: (id) => {
      const s = get();
      const p = PRESETS.find((x) => x.id === id);
      if (!p || p.tab !== s.tab) return;
      set({ setups: { ...s.setups, [s.tab]: preset(id) }, graphSource: null });
    },
    startAgain: () => {
      const s = get();
      set({ setups: { ...s.setups, [s.tab]: preset(s.setups[s.tab].preset) }, graphSource: null });
    },
    update: (patch) => {
      const s = get().setups[get().tab];
      put({ ...s, ...patch } as Setup);
    },
    move: (what, to) => {
      const g = grid();
      if (!g) return false;
      const v = snap(to);
      const now = what === "P" ? g.p : g.bodies[what];
      if (!now || (now.x === v.x && now.y === v.y)) return false;
      if (!isFree(g, v, what)) return false;
      if (what === "P") put({ ...g, p: v });
      else put({ ...g, bodies: g.bodies.map((b, i) => (i === what ? { ...b, ...v } : b)) });
      return true;
    },
    setAmount: (i, amount) => {
      const g = grid();
      if (!g || !g.bodies[i]) return;
      put({ ...g, bodies: g.bodies.map((b, j) => (j === i ? { ...b, amount } : b)) });
    },
    addBody: () => {
      const g = grid();
      if (!g || g.bodies.length >= MAX_BODIES) return;
      const at = freeSpot(g);
      if (!at) return;
      const amount = g.tab === "electric" ? 1 * CHARGE_UNITS[g.chargeUnit] : g.massUnit === 1 ? 1 : 1e24;
      put({ ...g, bodies: [...g.bodies, { ...at, amount }] });
    },
    removeBody: (i) => {
      const g = grid();
      if (!g || g.bodies.length <= 1 || !g.bodies[i]) return;
      const bodies = g.bodies.filter((_, j) => j !== i);
      // The force on the body that went: work out the field at P instead.
      let target: "P" | number = g.target;
      if (target === i || bodies.length < 2) target = "P";
      else if (typeof target === "number" && target > i) target -= 1;
      set({ graphSource: null });
      put({ ...g, bodies, target });
    },
    setTarget: (target) => {
      const g = grid();
      if (!g) return;
      if (target !== "P" && (!g.bodies[target] || g.bodies.length < 2)) return;
      set({ graphSource: null });
      put({ ...g, target });
    },
    setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
    setGraphSource: (graphSource) => set({ graphSource }),
  };
});

useFields.subscribe((s, before) => {
  if (s.tab !== before.tab) remember(TAB_KEY, s.tab);
  if (s.setups !== before.setups) remember(SETUPS_KEY, s.setups);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});
