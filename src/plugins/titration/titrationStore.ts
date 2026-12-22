// The titration in progress, kept outside the view so leaving the screen
// mid-titration doesn't empty the burette. Titration.tsx has the browser tab
// keep it too, so a reload doesn't either.

import { create } from "zustand";
import { readKept, sameShape } from "../shared/useKept";
import { indicatorById, soluteById } from "./chemistry";
import { Titre, readBurette } from "./titres";

/** A class burette. */
export const BURETTE_CAPACITY = 50;

export interface Reading {
  volume: number;
  pH: number;
}

export interface TitrationState {
  buretteSolute: string;
  buretteConcentration: number;
  flaskSolute: string;
  flaskConcentration: number;
  flaskVolume: number;
  /** An indicator id, "universal", or null for none. */
  indicator: string | null;
  /** cm³ run in from the burette; the flask is swirled as it goes, so it is always mixed. */
  added: number;
  /** The burette's reading before this titration, cm³ (0 unless refilled for the next titration). */
  startReading: number;
  /** The titres recorded so far: the first is the rough one. */
  titres: Titre[];
  tapOpen: boolean;
  /** cm³ per second with the tap open. */
  tapRate: number;
  /** The flask's concentration is the unknown the class must find. */
  hideFlaskConcentration: boolean;
  showWholeCurve: boolean;
  readings: Reading[];
  /** Bumped on each addition, so the view can play a drop. */
  drops: number;

  set(patch: Partial<TitrationState>): void;
  add(volume: number): void;
  swap(): void;
  record(pH: number): void;
  removeReading(index: number): void;
  /** Refill the burette and start again with the same solutions. */
  reset(): void;
  /** Write this titration's readings into the titres table. */
  recordTitre(): void;
  /** A fresh flask, and the burette refilled to a reading near zero, as at the bench. */
  nextTitration(): void;
  removeTitre(index: number): void;
  clearTitres(): void;
}

const FRESH = {
  added: 0,
  startReading: 0,
  tapOpen: false,
  readings: [] as Reading[],
  drops: 0,
};

export const START = {
  buretteSolute: "naoh",
  buretteConcentration: 0.1,
  flaskSolute: "hcl",
  flaskConcentration: 0.1,
  flaskVolume: 25,
  indicator: "phenolphthalein" as string | null,
  tapRate: 1,
  hideFlaskConcentration: false,
  showWholeCurve: false,
  titres: [] as Titre[],
  ...FRESH,
};

/** Can this version show the titration that the browser tab kept? It throws at a solution it doesn't know. */
export function fitsTitration(kept: unknown): boolean {
  const { buretteSolute, flaskSolute, indicator } = kept as typeof START;
  soluteById(buretteSolute);
  soluteById(flaskSolute);
  if (indicator !== null && indicator !== "universal" && !indicatorById(indicator)) return false;
  return sameShape(kept, { ...START, indicator, titres: [{ initial: 0, final: 0 }], readings: [{ volume: 0, pH: 0 }] });
}

export const useTitration = create<TitrationState>((set, get) => ({
  ...readKept("ph-curves", "titration", START, fitsTitration),

  set: (patch) => set(patch),
  add: (volume) => {
    const { added, startReading } = get();
    // The burette runs dry at its last graduation, however full it was filled.
    const next = Math.min(BURETTE_CAPACITY - startReading, added + Math.max(0, volume));
    if (next === added) {
      set({ tapOpen: false });
      return;
    }
    set({
      added: next,
      drops: get().drops + 1,
      tapOpen: next >= BURETTE_CAPACITY - startReading ? false : get().tapOpen,
    });
  },
  swap: () => {
    const s = get();
    set({
      buretteSolute: s.flaskSolute,
      buretteConcentration: s.flaskConcentration,
      flaskSolute: s.buretteSolute,
      flaskConcentration: s.buretteConcentration,
      ...FRESH,
    });
  },
  record: (pH) => set({ readings: [...get().readings, { volume: get().added, pH }] }),
  removeReading: (index) => set({ readings: get().readings.filter((_, i) => i !== index) }),
  reset: () => set({ ...FRESH }),
  recordTitre: () => {
    const { added, startReading, titres } = get();
    if (added <= 0) return;
    set({ titres: [...titres, { initial: readBurette(startReading), final: readBurette(startReading + added) }], tapOpen: false });
  },
  nextTitration: () => {
    // Filled to just below the zero mark: somewhere from 0,00 to 1,50 cm³, read to 0,05.
    const startReading = readBurette(Math.random() * 1.5);
    set({ ...FRESH, startReading, readings: [] });
  },
  removeTitre: (index) => set({ titres: get().titres.filter((_, i) => i !== index) }),
  clearTitres: () => set({ titres: [] }),
}));
