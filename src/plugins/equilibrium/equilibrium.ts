// Chemical equilibrium in a closed system, as Paper 2 has it: a reversible
// reaction in a closed container reaches a dynamic equilibrium, where the
// forward and reverse reactions go on at equal rates and the concentrations
// stay constant. Disturb it (a substance added or removed, the volume or the
// temperature changed) and the system favours the reaction that opposes the
// change until it settles again (Le Chatelier's principle).
//
// The model is the reaction's own rate laws, in mol·dm⁻³: the forward rate is
// k_f[A]^a[B]^b and the reverse rate k_r[C]^c[D]^d, with k_f/k_r = K_c. The
// amounts (mol) change by the reaction's coefficients times the extent of the
// reaction, so atoms are never made or lost.
//
// - K_c at each temperature comes from K_c at a reference temperature and ΔH
//   (the van 't Hoff equation). The gases' values are textbook data; the
//   cobalt chloride values are illustrative.
// - The rate constants follow the Arrhenius equation, with the reverse
//   activation energy E_a(forward) − ΔH, so heating speeds up both reactions,
//   the endothermic one more. The activation energies are smaller than the real
//   ones, so a change of temperature doesn't make the graphs jump off the scale.
// - A catalyst lowers both activation energies by the same amount: both rate
//   constants rise by the same factor, and K_c doesn't change.
// - The time scale is illustrative: each reaction settles in about 15 s here.
//   The shapes of the graphs are right; the times are not a real reaction's.
//
// Water in the cobalt reaction is the solvent, so it is left out of K_c and the
// rates, as the data sheet says of pure liquids.

/** The universal gas constant, J·K⁻¹·mol⁻¹, as everywhere on the site (it isn't on the IEB data sheet). */
export const R_GAS = 8.31;
/** In kJ, as ΔH and Eₐ are. */
const R = R_GAS / 1000;

/** The data sheet's conversion: T (K) = t (°C) + 273. */
export const kelvin = (celsius: number) => celsius + 273;

export type ReactionId = "n2o4" | "hi" | "haber" | "cobalt";
export const REACTION_IDS: ReactionId[] = ["n2o4", "hi", "haber", "cobalt"];

export interface Species {
  /** As it goes inside square brackets: NO₂, Co(H₂O)₆²⁺. */
  formula: string;
  name: string;
  state: "g" | "aq";
  /** The coefficient, negative on the left: −1 for N₂O₄, +2 for NO₂. */
  nu: number;
  /** For its line on the graph and its particles. */
  colour: string;
  /** The amount one press of Add or Remove changes it by, mol (0: not offered). */
  portion: number;
  /** The most there can be of it, mol (so the picture stays readable). */
  max: number;
  /** Drawn on the concentration–time graph (chloride, forty times the rest, is not). */
  plotted: boolean;
}

export interface ReactionData {
  id: ReactionId;
  /** For the reaction picker. */
  short: string;
  /** The balanced equation with states, as the paper writes it. */
  equation: string;
  species: Species[];
  /** The forward reaction's ΔH, kJ·mol⁻¹. */
  dH: number;
  /** K_c at tRef. */
  kcRef: number;
  /** °C */
  tRef: number;
  /** The forward reaction's activation energy for the rates, kJ·mol⁻¹ (illustrative). */
  eaForward: number;
  /** The starting conditions: amounts (mol, in species order), volume (dm³), temperature (°C). */
  start: { n: number[]; V: number; T: number };
  /** The temperatures it can be taken to, °C, in steps of tStep. */
  tMin: number;
  tMax: number;
  tStep: number;
  /** The starting volumes offered, dm³. */
  vMin: number;
  vMax: number;
  /** Gases in a syringe (pressure, a catalyst); otherwise a solution in a beaker. */
  gas: boolean;
  /** Where the values come from, for the notes. */
  source: string;
}

export const REACTIONS: Record<ReactionId, ReactionData> = {
  n2o4: {
    id: "n2o4",
    short: "N₂O₄ ⇌ 2NO₂",
    equation: "N₂O₄(g) ⇌ 2NO₂(g)",
    species: [
      { formula: "N₂O₄", name: "dinitrogen tetroxide", state: "g", nu: -1, colour: "#5d6b7a", portion: 0.04, max: 0.6, plotted: true },
      { formula: "NO₂", name: "nitrogen dioxide", state: "g", nu: 2, colour: "#b0522a", portion: 0.02, max: 0.4, plotted: true },
    ],
    dH: 57.2,
    kcRef: 4.63e-3,
    tRef: 25,
    eaForward: 62,
    start: { n: [0.2, 0], V: 2, T: 25 },
    tMin: 0,
    tMax: 100,
    tStep: 25,
    vMin: 0.5,
    vMax: 5,
    gas: true,
    source: "K_c = 4,63 × 10⁻³ at 25 °C; ΔH = +57,2 kJ·mol⁻¹",
  },
  hi: {
    id: "hi",
    short: "H₂ + I₂ ⇌ 2HI",
    equation: "H₂(g) + I₂(g) ⇌ 2HI(g)",
    species: [
      { formula: "H₂", name: "hydrogen", state: "g", nu: -1, colour: "#6f7c88", portion: 0.04, max: 0.4, plotted: true },
      { formula: "I₂", name: "iodine", state: "g", nu: -1, colour: "#7b3fa6", portion: 0.04, max: 0.4, plotted: true },
      { formula: "HI", name: "hydrogen iodide", state: "g", nu: 2, colour: "#0f8a8c", portion: 0.1, max: 0.8, plotted: true },
    ],
    dH: -9.5,
    kcRef: 54.3,
    tRef: 430,
    eaForward: 20,
    start: { n: [0.2, 0.2, 0], V: 2, T: 430 },
    tMin: 330,
    tMax: 630,
    tStep: 50,
    vMin: 0.5,
    vMax: 5,
    gas: true,
    source: "K_c = 54,3 at 430 °C; ΔH = −9,5 kJ·mol⁻¹ (gaseous iodine)",
  },
  haber: {
    id: "haber",
    short: "N₂ + 3H₂ ⇌ 2NH₃ (Haber)",
    equation: "N₂(g) + 3H₂(g) ⇌ 2NH₃(g)",
    species: [
      { formula: "N₂", name: "nitrogen", state: "g", nu: -1, colour: "#2f5fb3", portion: 0.2, max: 3, plotted: true },
      { formula: "H₂", name: "hydrogen", state: "g", nu: -3, colour: "#6f7c88", portion: 0.6, max: 9, plotted: true },
      { formula: "NH₃", name: "ammonia", state: "g", nu: 2, colour: "#2e8b57", portion: 0.2, max: 3, plotted: true },
    ],
    dH: -92,
    kcRef: 6.0e-2,
    tRef: 500,
    eaForward: 30,
    start: { n: [1, 3, 0], V: 1, T: 500 },
    tMin: 350,
    tMax: 700,
    tStep: 50,
    vMin: 0.5,
    vMax: 5,
    gas: true,
    source: "K_c = 6,0 × 10⁻² at 500 °C; ΔH = −92 kJ·mol⁻¹",
  },
  cobalt: {
    id: "cobalt",
    short: "Cobalt chloride: pink ⇌ blue",
    equation: "[Co(H₂O)₆]²⁺(aq) + 4Cl⁻(aq) ⇌ [CoCl₄]²⁻(aq) + 6H₂O(ℓ)",
    species: [
      { formula: "Co(H₂O)₆²⁺", name: "hexaaquacobalt(II) (pink)", state: "aq", nu: -1, colour: "#d0457a", portion: 0, max: 1, plotted: true },
      { formula: "Cl⁻", name: "chloride", state: "aq", nu: -4, colour: "#3a9a4a", portion: 0, max: 5, plotted: false },
      { formula: "CoCl₄²⁻", name: "tetrachlorocobaltate(II) (blue)", state: "aq", nu: 1, colour: "#2753c9", portion: 0, max: 1, plotted: true },
    ],
    dH: 50,
    kcRef: 1.7e-3,
    tRef: 25,
    eaForward: 60,
    start: { n: [0.01, 0.4, 0], V: 0.1, T: 25 },
    tMin: 0,
    tMax: 100,
    tStep: 25,
    vMin: 0.05,
    vMax: 0.2,
    gas: false,
    source: "K_c and ΔH (about +50 kJ·mol⁻¹) are illustrative",
  },
};

/** The cobalt reaction's own changes. */
export const COBALT = {
  /** 20 cm³ of concentrated hydrochloric acid (10 mol·dm⁻³). */
  hcl: { chloride: 0.2, volume: 0.02 },
  /** 50 cm³ of water. */
  water: 0.05,
  /** Silver nitrate: Ag⁺ + Cl⁻ → AgCl(s), taking this much chloride out as a white precipitate. */
  agno3: 0.1,
  /** The beaker holds 250 cm³. */
  vMax: 0.25,
  chloride: 1,
};

/** The amount of each species that counts as none left, mol. */
const TINY = 1e-12;

// ---------- the thermodynamics and the rates ----------

/** K_c at this temperature: van 't Hoff, ln(K₂/K₁) = −(ΔH/R)(1/T₂ − 1/T₁). */
export function kc(r: ReactionData, celsius: number): number {
  return r.kcRef * Math.exp((-r.dH / R) * (1 / kelvin(celsius) - 1 / kelvin(r.tRef)));
}

/** Q_c from the amounts now: the same expression as K_c with the concentrations as they are. */
export function qc(r: ReactionData, n: number[], V: number): number {
  let top = 1;
  let bottom = 1;
  r.species.forEach((s, i) => {
    const c = Math.max(0, n[i]) / V;
    if (s.nu > 0) top *= c ** s.nu;
    else bottom *= c ** -s.nu;
  });
  if (bottom === 0) return top === 0 ? NaN : Infinity;
  return top / bottom;
}

/** A catalyst multiplies both rate constants by this at the reference temperature. */
export const CATALYST_FACTOR = 2.5;

/** The relaxation rate each reaction is scaled to at its starting equilibrium, s⁻¹: settled to 1 % in about 15 s. */
const RELAX = 0.3;

const kfRefCache = new Map<ReactionId, number>();

/** k_f at the reference temperature, chosen so the default run settles in about 15 s. */
function kfRef(r: ReactionData): number {
  const cached = kfRefCache.get(r.id);
  if (cached) return cached;
  const eq = equilibrium(r, r.start.n, r.start.V, r.start.T);
  // λ/k_f at the starting equilibrium, at the starting temperature.
  const perKf = relaxation(r, eq, r.start.V, { kf: 1, kr: 1 / kc(r, r.start.T) });
  const arr = Math.exp((-r.eaForward / R) * (1 / kelvin(r.start.T) - 1 / kelvin(r.tRef)));
  const k = RELAX / (perKf * arr);
  kfRefCache.set(r.id, k);
  return k;
}

/** The forward and reverse rate constants (in mol·dm⁻³ and s units) at this temperature. */
export function rateConstants(r: ReactionData, celsius: number, catalyst: boolean): { kf: number; kr: number } {
  const T = kelvin(celsius);
  const Tr = kelvin(r.tRef);
  let kf = kfRef(r) * Math.exp((-r.eaForward / R) * (1 / T - 1 / Tr));
  // Lowering both activation energies by R·T_ref·ln(factor): the same factor on both.
  if (catalyst) kf *= CATALYST_FACTOR ** (Tr / T);
  return { kf, kr: kf / kc(r, celsius) };
}

/** The forward and reverse rates now, mol·dm⁻³·s⁻¹ (per unit of reaction). */
export function rates(r: ReactionData, n: number[], V: number, k: { kf: number; kr: number }): { rf: number; rr: number } {
  let rf = k.kf;
  let rr = k.kr;
  r.species.forEach((s, i) => {
    const c = Math.max(0, n[i]) / V;
    if (s.nu < 0) rf *= c ** -s.nu;
    else rr *= c ** s.nu;
  });
  return { rf, rr };
}

/**
 * How fast the reaction closes in on equilibrium from here, s⁻¹: minus the
 * derivative of d(extent)/dt with respect to the extent. It sets the step.
 */
function relaxation(r: ReactionData, n: number[], V: number, k: { kf: number; kr: number }): number {
  const c = n.map((x) => Math.max(0, x) / V);
  let lambda = 0;
  r.species.forEach((s, i) => {
    // ∂(rate)/∂cᵢ, written without dividing by cᵢ (which may be zero).
    const a = Math.abs(s.nu);
    let d = (s.nu < 0 ? k.kf : k.kr) * a * c[i] ** (a - 1);
    r.species.forEach((o, j) => {
      if (j !== i && Math.sign(o.nu) === Math.sign(s.nu)) d *= c[j] ** Math.abs(o.nu);
    });
    lambda += a * d;
  });
  return lambda;
}

/** The extents the reaction can run to from these amounts, mol: forward until a reactant runs out, back until a product does. */
function extentRange(r: ReactionData, n: number[]): [number, number] {
  let lo = -Infinity;
  let hi = Infinity;
  r.species.forEach((s, i) => {
    const x = Math.max(0, n[i]) / Math.abs(s.nu);
    if (s.nu < 0) hi = Math.min(hi, x);
    else lo = Math.max(lo, -x);
  });
  return [lo, hi];
}

/**
 * The amounts at equilibrium from these amounts, volume and temperature: the
 * extent at which Q_c = K_c, found by halving the interval (ln Q_c rises with
 * the extent). The run closes in on this; the tests and the memo check it.
 */
export function equilibrium(r: ReactionData, n: number[], V: number, celsius: number): number[] {
  const [lo0, hi0] = extentRange(r, n);
  if (!(hi0 > lo0)) return [...n];
  const lnK = Math.log(kc(r, celsius));
  const lnQ = (x: number) => r.species.reduce((sum, s, i) => sum + s.nu * Math.log(Math.max(0, n[i] + s.nu * x) / V), 0);
  let lo = lo0;
  let hi = hi0;
  for (let i = 0; i < 200 && hi - lo > 1e-15 * (Math.abs(lo) + Math.abs(hi) + 1e-9); i++) {
    const mid = (lo + hi) / 2;
    const g = lnQ(mid);
    if (g < lnK || Number.isNaN(g)) lo = mid;
    else hi = mid;
  }
  const x = (lo + hi) / 2;
  return r.species.map((s, i) => Math.max(0, n[i] + s.nu * x));
}

// ---------- the run ----------

export interface EqState {
  /** mol, in species order. */
  n: number[];
  /** dm³ */
  V: number;
  /** °C */
  T: number;
  catalyst: boolean;
}

export interface Sample {
  t: number;
  /** mol·dm⁻³, in species order. */
  c: number[];
  rf: number;
  rr: number;
  /** Taken at a change (just before or just after): kept when the samples are thinned. */
  edge?: boolean;
}

export type Change =
  | { kind: "add" | "remove"; species: number }
  | { kind: "heat" | "cool" | "compress" | "expand" | "hcl" | "water" | "agno3" }
  | { kind: "catalyst"; on: boolean };

export interface ChangeMark {
  t: number;
  change: Change;
  /** For the graphs' dashed line: "NO₂ added". */
  label: string;
  before: EqState;
  after: EqState;
}

export interface EqSim {
  reaction: ReactionId;
  state: EqState;
  /** The starting volume: the syringe can be taken to half or double it. */
  v0: number;
  t: number;
  samples: Sample[];
  /** Seconds between samples (doubles as the run gets long). */
  every: number;
  nextSample: number;
  changes: ChangeMark[];
  /** Where the latest stretch began: the start, or the latest change. */
  stretch: { t: number; state: EqState };
  /** The amounts this stretch settles at. */
  target: number[];
  /** When this stretch reached equilibrium (null: not yet). */
  settledAt: number | null;
}

/** Samples kept before they are thinned to every second one. */
const MAX_SAMPLES = 2400;

const copy = (s: EqState): EqState => ({ ...s, n: [...s.n] });

function sampleOf(r: ReactionData, s: EqState, t: number, edge = false): Sample {
  const { rf, rr } = rates(r, s.n, s.V, rateConstants(r, s.T, s.catalyst));
  return { t, c: s.n.map((x) => x / s.V), rf, rr, ...(edge ? { edge } : {}) };
}

export function createSim(reaction: ReactionId, start?: Partial<EqState>): EqSim {
  const r = REACTIONS[reaction];
  const state: EqState = {
    n: [...(start?.n ?? r.start.n)],
    V: start?.V ?? r.start.V,
    T: start?.T ?? r.start.T,
    catalyst: start?.catalyst ?? false,
  };
  const sim: EqSim = {
    reaction,
    state,
    v0: state.V,
    t: 0,
    samples: [sampleOf(r, state, 0)],
    every: 0.1,
    nextSample: 0.1,
    changes: [],
    stretch: { t: 0, state: copy(state) },
    target: equilibrium(r, state.n, state.V, state.T),
    settledAt: null,
  };
  checkSettled(sim);
  return sim;
}

/** Are the amounts within 0,5 % of where this stretch settles (or a hair of the largest amount)? */
export function atEquilibrium(n: number[], target: number[]): boolean {
  const big = Math.max(...target, ...n);
  return n.every((x, i) => Math.abs(x - target[i]) <= Math.max(0.005 * target[i], 1e-4 * big, TINY));
}

function checkSettled(sim: EqSim) {
  if (sim.settledAt === null && atEquilibrium(sim.state.n, sim.target)) {
    sim.settledAt = sim.t;
    // The last half a per cent, too small to see on the graphs: so that Q_c reads K_c exactly once it says "at equilibrium".
    sim.state.n = [...sim.target];
  }
}

/** Run the reaction on by dt seconds: RK4 on the extent, in steps small enough for how fast it's changing. */
export function stepSim(sim: EqSim, dt: number) {
  const r = REACTIONS[sim.reaction];
  const s = sim.state;
  const k = rateConstants(r, s.T, s.catalyst);
  const nu = r.species.map((x) => x.nu);
  const at = (x: number) => s.n.map((v, i) => v + nu[i] * x);
  const f = (x: number) => {
    const { rf, rr } = rates(r, at(x), s.V, k);
    return s.V * (rf - rr);
  };
  let left = dt;
  let steps = 0;
  while (left > 1e-12) {
    const lambda = relaxation(r, s.n, s.V, k);
    let h = Math.min(left, sim.nextSample - sim.t);
    if (lambda > 0) h = Math.min(h, 0.4 / lambda);
    h = Math.max(h, 1e-9);
    if (++steps > 20000) {
      // Far faster than the screen can show: it is at equilibrium within this frame.
      s.n = [...sim.target];
      sim.t += left;
      left = 0;
    } else {
      const k1 = f(0);
      const k2 = f((h * k1) / 2);
      const k3 = f((h * k2) / 2);
      const k4 = f(h * k3);
      let x = (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
      // Never past the end of a reactant or a product.
      const [lo, hi] = extentRange(r, s.n);
      x = Math.min(hi, Math.max(lo, x));
      s.n = at(x).map((v) => Math.max(0, v));
      sim.t += h;
      left -= h;
    }
    if (sim.t >= sim.nextSample - 1e-9) {
      sim.samples.push(sampleOf(r, s, sim.t));
      sim.nextSample += sim.every;
      if (sim.samples.length > MAX_SAMPLES) {
        sim.samples = sim.samples.filter((p, i) => p.edge || i % 2 === 0 || i === sim.samples.length - 1);
        sim.every *= 2;
        sim.nextSample = sim.t + sim.every;
      }
    }
    checkSettled(sim);
  }
}

/** Can this change be made now (within the syringe, the beaker, the temperatures offered)? */
export function canApply(sim: EqSim, change: Change): boolean {
  const r = REACTIONS[sim.reaction];
  const s = sim.state;
  const eps = 1e-9;
  switch (change.kind) {
    case "add": {
      const sp = r.species[change.species];
      return sp.portion > 0 && s.n[change.species] + sp.portion <= sp.max + eps;
    }
    case "remove": {
      const sp = r.species[change.species];
      return sp.portion > 0 && s.n[change.species] >= 1.2 * sp.portion;
    }
    case "heat":
      return s.T < r.tMax - eps;
    case "cool":
      return s.T > r.tMin + eps;
    case "compress":
      return r.gas && s.V / 2 >= sim.v0 / 2 - eps;
    case "expand":
      return r.gas && s.V * 2 <= sim.v0 * 2 + eps;
    case "catalyst":
      return r.gas && s.catalyst !== change.on;
    case "hcl":
      return r.id === "cobalt" && s.V + COBALT.hcl.volume <= COBALT.vMax + eps;
    case "water":
      return r.id === "cobalt" && s.V + COBALT.water <= COBALT.vMax + eps;
    case "agno3":
      return r.id === "cobalt" && s.n[COBALT.chloride] >= 1.5 * COBALT.agno3;
  }
}

/** The state straight after the change, before the reaction has responded. */
export function changed(r: ReactionData, s: EqState, change: Change): EqState {
  const out = copy(s);
  switch (change.kind) {
    case "add":
      out.n[change.species] += r.species[change.species].portion;
      break;
    case "remove":
      out.n[change.species] = Math.max(0, out.n[change.species] - r.species[change.species].portion);
      break;
    case "heat":
      out.T = Math.min(r.tMax, s.T + r.tStep);
      break;
    case "cool":
      out.T = Math.max(r.tMin, s.T - r.tStep);
      break;
    case "compress":
      out.V = s.V / 2;
      break;
    case "expand":
      out.V = s.V * 2;
      break;
    case "catalyst":
      out.catalyst = change.on;
      break;
    case "hcl":
      out.n[COBALT.chloride] += COBALT.hcl.chloride;
      out.V = s.V + COBALT.hcl.volume;
      break;
    case "water":
      out.V = s.V + COBALT.water;
      break;
    case "agno3":
      out.n[COBALT.chloride] = Math.max(0, out.n[COBALT.chloride] - COBALT.agno3);
      break;
  }
  return out;
}

/** The short label on the graphs' dashed line. */
export function changeLabel(r: ReactionData, change: Change, after: EqState): string {
  switch (change.kind) {
    case "add":
      return `${r.species[change.species].formula} added`;
    case "remove":
      return `${r.species[change.species].formula} removed`;
    case "heat":
      return `Heated to ${after.T} °C`;
    case "cool":
      return `Cooled to ${after.T} °C`;
    case "compress":
      return "Volume halved";
    case "expand":
      return "Volume doubled";
    case "catalyst":
      return change.on ? "Catalyst added" : "Catalyst removed";
    case "hcl":
      return "HCl added";
    case "water":
      return "Water added";
    case "agno3":
      return "AgNO₃ added";
  }
}

/** Make the change now: marked on the graphs, and a new stretch begins. */
export function applyChange(sim: EqSim, change: Change): ChangeMark | null {
  if (!canApply(sim, change)) return null;
  const r = REACTIONS[sim.reaction];
  const before = copy(sim.state);
  const after = changed(r, before, change);
  // A sample either side of the change at the same moment, so the graphs show its jump as a vertical line.
  const last = sim.samples[sim.samples.length - 1];
  if (last && last.t === sim.t) sim.samples[sim.samples.length - 1] = sampleOf(r, before, sim.t, true);
  else sim.samples.push(sampleOf(r, before, sim.t, true));
  sim.state = after;
  sim.samples.push(sampleOf(r, after, sim.t, true));
  const mark: ChangeMark = { t: sim.t, change, label: changeLabel(r, change, after), before, after: copy(after) };
  sim.changes.push(mark);
  sim.stretch = { t: sim.t, state: copy(after) };
  sim.target = equilibrium(r, after.n, after.V, after.T);
  sim.settledAt = null;
  checkSettled(sim);
  return mark;
}

/** Concentrations now, mol·dm⁻³. */
export function concentrations(s: EqState): number[] {
  return s.n.map((x) => x / s.V);
}

/** Σν over the gases (or the dissolved particles): the change in the number of moles of gas from left to right. */
export function molesChange(r: ReactionData): number {
  return r.species.reduce((sum, s) => sum + s.nu, 0);
}
