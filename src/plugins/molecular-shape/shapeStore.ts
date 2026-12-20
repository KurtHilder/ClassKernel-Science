// Molecular Shape's settings: a molecule from the list, or one built from
// bonding and lone pairs, and what the model shows. Remembered in
// localStorage. The model's rotation is the view's own (it isn't a setting).

import { create } from "zustand";
import { BuildParams, MOLECULES, maxLone } from "./vsepr";

export type ShapeMode = "molecules" | "build";

export interface ShapeParams extends BuildParams {
  mode: ShapeMode;
  molecule: string;
}

export interface ShapeOptions {
  /** The lone pairs drawn as lobes on the central atom. */
  lone: boolean;
  /** δ⁺ and δ⁻, the bond dipoles and the net dipole. */
  dipoles: boolean;
  /** The model turns slowly by itself. */
  spin: boolean;
  question: boolean;
}

export const DEFAULT_PARAMS: ShapeParams = { mode: "molecules", molecule: "ch4", bonding: 3, lone: 1, polarBonds: true };

const PARAMS_KEY = "classkernel.molecular-shape.params";
const OPTIONS_KEY = "classkernel.molecular-shape.options";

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

export function validParams(v: unknown): ShapeParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const int = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : d);
  const bonding = int(o.bonding, 1, 6, DEFAULT_PARAMS.bonding);
  return {
    mode: o.mode === "build" ? "build" : "molecules",
    molecule: typeof o.molecule === "string" && MOLECULES.some((m) => m.id === o.molecule) ? o.molecule : DEFAULT_PARAMS.molecule,
    bonding,
    // More bonds leave room for fewer lone pairs: cut them back to fit.
    lone: Math.min(maxLone(bonding), int(o.lone, 0, 3, DEFAULT_PARAMS.lone)),
    polarBonds: o.polarBonds !== false,
  };
}

export function validOptions(v: unknown): ShapeOptions {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { lone: o.lone !== false, dipoles: o.dipoles !== false, spin: o.spin !== false, question: o.question === true };
}

interface ShapeStore {
  params: ShapeParams;
  options: ShapeOptions;
  setParams(patch: Partial<ShapeParams>): void;
  setOptions(patch: Partial<ShapeOptions>): void;
}

export const useShape = create<ShapeStore>((set, get) => ({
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
}));
