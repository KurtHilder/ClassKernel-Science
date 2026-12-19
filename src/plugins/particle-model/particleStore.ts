// The particle model's runs, kept outside the view so leaving the screen
// doesn't lose them. This browser remembers the tab, the substance, the
// set-ups and the display options (localStorage); nothing is uploaded.

import { create } from "zustand";
import { Box, createBox } from "./particles";
import { HEAT_BOX } from "./drawing";
import { HeatRun, Heater, SUBSTANCES, SUBSTANCE_IDS, SubstanceId, boils, createRun, setHeater, stateAt } from "./matter";
import { States, createStates, setSquash } from "./states";
import { DIFFUSION_SETUPS, DiffusionSetup, DiffusionSim, createDiffusion, lift, rerun, setTemperature } from "./diffusion";
import { N_MAX, N_MIN, N_START, PressureSim, T_MAX, T_MIN, T_START, V_FULL, V_MIN, createPressure, setCount, setGasTemperature, setVolume } from "./pressure";

export type Tab = "states" | "heating" | "diffusion" | "pressure";
export const TABS: Array<{ id: Tab; name: string }> = [
  { id: "states", name: "States" },
  { id: "heating", name: "Heating and cooling" },
  { id: "diffusion", name: "Diffusion" },
  { id: "pressure", name: "Gas pressure" },
];

export type HeatSpeed = 10 | 30 | 60;
export type DiffusionSpeed = 1 | 2 | 4;

export interface Options {
  question: boolean;
  /** States: one particle's path, and the forces between neighbours. */
  trace: boolean;
  forces: boolean;
  heatSpeed: HeatSpeed;
  diffusionSpeed: DiffusionSpeed;
  /** Numbers on the graphs' axes. */
  values: boolean;
}

export interface Settings {
  tab: Tab;
  substance: SubstanceId;
  diffusionSetup: DiffusionSetup;
  /** °C, for the diffusion set-ups. */
  diffusionTemperature: number;
}

const DEFAULT_OPTIONS: Options = { question: false, trace: false, forces: false, heatSpeed: 30, diffusionSpeed: 1, values: true };
const DEFAULT_SETTINGS: Settings = { tab: "states", substance: "water", diffusionSetup: "gases", diffusionTemperature: 25 };

const SETTINGS_KEY = "classkernel.particle-model.settings";
const OPTIONS_KEY = "classkernel.particle-model.options";

/** The diffusion set-ups' temperature range, °C. */
export const DIFFUSION_T = { min: 0, max: 100 };

function load(key: string): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function remember(key: string, value: object) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered on this computer; it still works until the page closes.
  }
}

/** Saved settings this version can use; anything else goes back to the defaults. */
export function validSettings(saved: Record<string, unknown>): Settings {
  const out = { ...DEFAULT_SETTINGS };
  if (TABS.some((t) => t.id === saved.tab)) out.tab = saved.tab as Tab;
  if (SUBSTANCE_IDS.includes(saved.substance as SubstanceId)) out.substance = saved.substance as SubstanceId;
  if (DIFFUSION_SETUPS.some((d) => d.id === saved.diffusionSetup)) out.diffusionSetup = saved.diffusionSetup as DiffusionSetup;
  const t = saved.diffusionTemperature;
  if (typeof t === "number" && t >= DIFFUSION_T.min && t <= DIFFUSION_T.max) out.diffusionTemperature = Math.round(t);
  return out;
}

export function validOptions(saved: Record<string, unknown>): Options {
  const out = { ...DEFAULT_OPTIONS };
  for (const k of ["question", "trace", "forces", "values"] as const) if (typeof saved[k] === "boolean") out[k] = saved[k] as boolean;
  if ([10, 30, 60].includes(saved.heatSpeed as number)) out.heatSpeed = saved.heatSpeed as HeatSpeed;
  if ([1, 2, 4].includes(saved.diffusionSpeed as number)) out.diffusionSpeed = saved.diffusionSpeed as DiffusionSpeed;
  return out;
}

/** The box of particles for a heating run as it stands. */
export function heatingBox(run: HeatRun, seed: number): Box {
  const s = SUBSTANCES[run.substance];
  const st = stateAt(s, run.E);
  const role = st.boiled > 0.5 ? "gas" : st.melted > 0.5 ? "liquid" : "solid";
  return createBox(HEAT_BOX, role, st.T + 273.15, seed);
}

export interface ParticleState {
  settings: Settings;
  options: Options;
  states: States;
  run: HeatRun;
  box: Box;
  diffusion: DiffusionSim;
  /** A diffusion run kept to compare with the next. */
  held: { history: Array<[number, number]>; label: string } | null;
  gas: PressureSim;
  running: boolean;
  seed: number;
  /** Bumped as the runs go on, so the readouts re-render. */
  version: number;

  setTab(tab: Tab): void;
  setOptions(patch: Partial<Options>): void;
  setRunning(running: boolean): void;
  bump(): void;
  // States
  squash(on: boolean): void;
  // Heating and cooling
  setSubstance(substance: SubstanceId): void;
  setHeater(heater: Heater): void;
  /** Start again: a cold solid to heat, or (to cool) a hot gas (a hot liquid, if it doesn't boil). */
  startHeating(from: "bottom" | "top"): void;
  // Diffusion
  setDiffusionSetup(setup: DiffusionSetup): void;
  setDiffusionTemperature(celsius: number): void;
  liftPartition(): void;
  restartDiffusion(): void;
  keepRun(): void;
  // Gas pressure
  setGas(patch: { temperature?: number; volume?: number; count?: number }): void;
  restartGas(): void;
}

export const useParticles = create<ParticleState>((set, get) => {
  const settings = validSettings(load(SETTINGS_KEY));
  const run = createRun(settings.substance);
  return {
    settings,
    options: validOptions(load(OPTIONS_KEY)),
    states: createStates(1),
    run,
    box: heatingBox(run, 1),
    diffusion: createDiffusion(settings.diffusionSetup, settings.diffusionTemperature, 1),
    held: null,
    gas: createPressure(1),
    running: true,
    seed: 1,
    version: 0,

    setTab: (tab) => set({ settings: { ...get().settings, tab } }),
    setOptions: (patch) => set({ options: { ...get().options, ...patch } }),
    setRunning: (running) => set({ running }),
    bump: () => set({ version: get().version + 1 }),

    squash: (on) => {
      setSquash(get().states, on);
      get().bump();
    },

    setSubstance: (substance) => {
      const s = get();
      if (substance === s.settings.substance) return;
      const run = createRun(substance);
      set({ settings: { ...s.settings, substance }, run, box: heatingBox(run, s.seed + 1), seed: s.seed + 1, version: s.version + 1 });
    },
    setHeater: (heater) => {
      setHeater(get().run, heater);
      get().bump();
    },
    startHeating: (from) => {
      const s = get();
      const run = createRun(s.settings.substance, from);
      set({ run, box: heatingBox(run, s.seed + 1), seed: s.seed + 1, version: s.version + 1 });
    },

    setDiffusionSetup: (setup) => {
      const s = get();
      if (setup === s.settings.diffusionSetup) return;
      set({
        settings: { ...s.settings, diffusionSetup: setup },
        diffusion: createDiffusion(setup, s.settings.diffusionTemperature, s.seed + 1),
        held: null,
        seed: s.seed + 1,
        version: s.version + 1,
      });
    },
    setDiffusionTemperature: (celsius) => {
      const s = get();
      const t = Math.max(DIFFUSION_T.min, Math.min(DIFFUSION_T.max, Math.round(celsius)));
      setTemperature(s.diffusion, t);
      set({ settings: { ...s.settings, diffusionTemperature: t }, version: s.version + 1 });
    },
    liftPartition: () => {
      lift(get().diffusion);
      // Lifting starts it, also after Keep to compare, which waits for it.
      set({ running: true });
      get().bump();
    },
    restartDiffusion: () => {
      const s = get();
      set({ diffusion: createDiffusion(s.settings.diffusionSetup, s.settings.diffusionTemperature, s.seed + 1), seed: s.seed + 1, version: s.version + 1 });
    },
    keepRun: () => {
      const s = get();
      if (s.diffusion.setup === "tube" || !s.diffusion.open) return;
      const held = { history: [...s.diffusion.history], label: `kept run (${s.diffusion.temperature} °C)` };
      // The next run starts from the same place (a fair test), and waits while the temperature is changed.
      set({ held, diffusion: rerun(s.diffusion, s.settings.diffusionTemperature), running: false, version: s.version + 1 });
    },

    setGas: (patch) => {
      const g = get().gas;
      if (patch.temperature !== undefined) setGasTemperature(g, Math.max(T_MIN, Math.min(T_MAX, Math.round(patch.temperature))));
      if (patch.volume !== undefined) setVolume(g, Math.max(V_MIN, Math.min(V_FULL, Math.round(patch.volume))));
      if (patch.count !== undefined) setCount(g, Math.max(N_MIN, Math.min(N_MAX, patch.count)));
      get().bump();
    },
    restartGas: () => {
      const s = get();
      set({ gas: createPressure(s.seed + 1, N_START, T_START, V_FULL), seed: s.seed + 1, version: s.version + 1 });
    },
  };
});

useParticles.subscribe((s, before) => {
  if (s.settings !== before.settings) remember(SETTINGS_KEY, s.settings);
  if (s.options !== before.options) remember(OPTIONS_KEY, s.options);
});

/** Does this substance end a heating run as a gas (or, not boiling, as a liquid)? */
export function topState(substance: SubstanceId): "gas" | "liquid" {
  return boils(SUBSTANCES[substance]) ? "gas" : "liquid";
}
