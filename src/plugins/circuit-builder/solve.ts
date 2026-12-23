// Working out what every meter reads.
//
// The circuit is solved the way a simulator does it — nodal analysis — with
// the exam's ideal components:
//
// - Wires, ammeters, closed switches, intact fuses and conducting diodes have
//   no resistance, so the points they join are one electrical node. They are
//   merged first (union–find), which is what makes a wire across a lamp short
//   it out and an ammeter across a lamp take all the current.
// - Resistors, lamps and rheostats are conductances between nodes; a cell is
//   its emf in series with its internal resistance (a Norton source), or, with
//   none, an exact voltage source. One with no internal resistance and only
//   wire across it is given a micro-ohm, so the short circuit comes out as an
//   enormous current instead of a matrix that can't be solved — and is
//   reported as one.
// - Voltmeters, open switches, blown fuses, blocking diodes and burnt-out LEDs
//   carry nothing.
// - An LED is a real one: a junction whose current grows exponentially with
//   the pd across it, I = Is(e^(V/nVt) − 1), in series with a few ohms. That
//   isn't linear, so it is solved by Newton's method: each LED is replaced by
//   the straight line that touches its curve where it is, the circuit solved,
//   and again from there until nothing moves.
//
// The node voltages come from Gaussian elimination, one reference node per
// separate piece of circuit. The currents in the zero-resistance links (each
// wire step, each ammeter) then come from a second, smaller problem inside
// each merged node: the current that has to cross it, shared out over its
// links. A zero-resistance part with a bare wire across it carries nothing —
// the wire takes the current, the exam's "shorted out".
//
// Diodes are ideal: each is guessed on, the circuit solved, and any diode
// carrying current backwards (or blocking a forward voltage) is flipped until
// the guesses agree. Fuses blow one at a time, worst overload first, until
// none is over its rating.
//
// Heat: every resistor, rheostat and lamp warms with the power it converts.
// In an ohmic circuit (the exam's) that changes nothing but its colour and
// its glow; in a non-ohmic one its resistance rises with its temperature — a
// lamp's filament a lot, a resistor a little. solve() gives the circuit as it
// settles, once everything has warmed up; solveNow() the circuit at a moment,
// with the parts as warm as they are then (heat.ts moves the time on).

import { formatNumber } from "../numbers";
import { Circuit, LedColour, Part, edgeEnds, ptKey, terminals } from "./circuit";

/** What a cell with no internal resistance is given, so a short circuit stays solvable. */
export const IDEAL_R = 1e-6;
/** Above this a current is a short circuit, not a reading (only an ideal cell gets there). */
export const SHORT_CURRENT = 1e5;
const EPS = 1e-9;

// ---------- heat ----------

/** Room temperature, °C: where every part starts, and the temperature a resistor's value is given at. */
export const ROOM = 20;
/** A resistor or rheostat converting its rated power settles at this temperature, °C (drawn red). */
export const RATED_TEMP = 150;
/**
 * How much a resistor's resistance rises for each degree it warms, K⁻¹: that
 * of nichrome, the wire in wire-wound resistors and in the school's
 * resistance-wire practical. At 150 °C it is about 5 % up.
 */
export const ALPHA = 0.0004;
/** A filament lamp's cold resistance, as a fraction of its working resistance. */
export const FILAMENT_COLD = 0.2;

/** The temperature a resistor or rheostat settles at converting P watts: 150 °C at its rating, °C. */
export function settledTemperature(p: Pick<Part, "watts">, P: number): number {
  return ROOM + ((RATED_TEMP - ROOM) * Math.abs(P)) / Math.max(p.watts, EPS);
}

/** A resistance given at room temperature, at temperature T (°C), in a non-ohmic circuit: R(1 + α(T − 20 °C)). */
export function warmResistance(R: number, T: number): number {
  return Math.max(0, R * (1 + ALPHA * (T - ROOM)));
}

/**
 * A filament lamp's resistance with its filament warmed by `heat` watts (the
 * power it settles at, once it has caught up). Its resistance rises with its
 * temperature: R = R_cold + β·heat, with R_cold a fifth of the working
 * resistance R and β set so that R is the working resistance at the rated pd.
 */
export function filamentAt(p: Pick<Part, "R" | "ratedV">, heat: number): number {
  const hot = Math.max(p.R, EPS);
  const cold = FILAMENT_COLD * hot;
  const beta = ((hot - cold) * hot) / Math.max(p.ratedV * p.ratedV, EPS);
  return cold + beta * Math.max(0, heat);
}

/**
 * A filament lamp's resistance once it has settled with a pd V across it:
 * the heat it settles at is the power it converts, V²/R, so
 * R = R_cold + βV²/R, or R² − R_cold·R − βV² = 0.
 */
export function filamentResistance(p: Pick<Part, "R" | "ratedV">, V: number): number {
  const hot = Math.max(p.R, EPS);
  const cold = FILAMENT_COLD * hot;
  const beta = ((hot - cold) * hot) / Math.max(p.ratedV * p.ratedV, EPS);
  return (cold + Math.sqrt(cold * cold + 4 * beta * V * V)) / 2;
}

/**
 * How warm the parts are at a moment: what solveNow() takes. A part that
 * isn't listed is cold (at room temperature).
 */
export interface Warmth {
  /** Resistors and rheostats: temperature, °C. */
  T: Record<string, number>;
  /** Lamps: the power their filament has warmed to, W (once it catches up, the power it converts). */
  filament: Record<string, number>;
}

// ---------- LEDs ----------

/** Each colour's pd at its working current (20 mA), V: about 2 V red to green, 3 V blue and white. */
export const LED_VOLTS: Record<LedColour, number> = { red: 2.0, yellow: 2.1, green: 2.2, blue: 3.2, white: 3.2 };
/** An LED's working current, A: full brightness. */
export const LED_RATED = 0.02;
/** The most an LED can take, A: more than this for a moment and it burns out. */
export const LED_MAX = 0.05;
/** n·kT/q for the junction, V (an ideality factor n of about 2 at room temperature). */
const LED_NVT = 0.05;
/** The resistance in series with the junction (its leads and the chip), Ω. */
export const LED_RS = 10;
/** A whisker of conductance across each junction, S, so a blocking LED still joins the circuit's arithmetic. */
const GMIN = 1e-12;

/** The junction's saturation current, A, set so that the LED carries its working current at its colour's pd. */
function ledIs(colour: LedColour): number {
  const vj = LED_VOLTS[colour] - LED_RATED * LED_RS;
  return LED_RATED / Math.expm1(vj / LED_NVT);
}

/** The knee of a junction's curve, V: where Newton starts its pd with nothing better to go on. */
const critical = (Is: number) => LED_NVT * Math.log(LED_NVT / (Math.SQRT2 * Is));

/** The current through the junction (A) with pd v across it, and its slope dI/dv (S). */
function junction(Is: number, v: number): { I: number; g: number } {
  const e = Math.exp(Math.min(v / LED_NVT, 200));
  return { I: Is * (e - 1), g: (Is * e) / LED_NVT };
}

/**
 * Keep a Newton step on a junction's exponential sensible (the simulators'
 * "pnjlim"): far up the curve, a step in pd becomes the step in pd that the
 * same change in current would make, so e^(V/nVt) never runs away.
 */
function limitStep(next: number, last: number, Is: number): number {
  const knee = critical(Is);
  if (next > knee && Math.abs(next - last) > 2 * LED_NVT) {
    if (last > 0) {
      const arg = 1 + (next - last) / LED_NVT;
      return arg > 0 ? last + LED_NVT * Math.log(arg) : knee;
    }
    return LED_NVT * Math.log(next / LED_NVT);
  }
  return next;
}

/** The current an LED carries with a pd V across it (anode + by V), A: its I–V curve, for the tests and the guide. */
export function ledCurrent(colour: LedColour, V: number): number {
  // I = Is(e^((V − I·Rs)/nVt) − 1): solved for I by Newton, from below.
  const Is = ledIs(colour);
  if (V <= 0) return junction(Is, V).I;
  let I = 0;
  for (let k = 0; k < 200; k++) {
    const j = junction(Is, V - I * LED_RS);
    const f = j.I - I;
    const step = f / (1 + j.g * LED_RS);
    I += step;
    if (Math.abs(step) < 1e-15) break;
  }
  return I;
}

export interface PartReading {
  /** Current through the part from terminal a to terminal b, in A (for a cell: from − to + inside it). */
  I: number;
  /** V(a) − V(b): the potential difference across the part, in V. */
  V: number;
  /** Power converted in the part, in W: I²R for a resistor or lamp, VI for an LED; for a cell, what it delivers to the rest of the circuit. */
  P: number;
  /** Resistor, rheostat and lamp: its resistance now, Ω (in a non-ohmic circuit, at its temperature). LED: V/I (∞ while it is off). */
  R: number;
  /** Resistor and rheostat: its temperature, °C. */
  T: number;
  /** Lamp: brightness as a fraction of full glow (its filament's heat / glowAt), uncapped. LED: as a fraction of its brightness at 20 mA. */
  glow: number;
  /** Diode: conducting. */
  on: boolean;
  /** Voltmeter (or anything carrying no current): its two ends are in parts of the circuit with no connection at all. */
  floating: boolean;
}

export interface Solution {
  parts: Record<string, PartReading>;
  /** Current along each wire edge, positive in the direction of increasing x (h) or y (v). */
  wires: Record<string, number>;
  /** Fuses that blow in this circuit as it stands (on top of any already blown). */
  blown: string[];
  /** LEDs carrying more than they can take (LED_MAX): left like that, they burn out. */
  overloaded: string[];
  /** Cells with nothing but wire (or other zero-resistance parts) across them. */
  shorted: string[];
  /** False when the diodes never settled, or Newton never did for the LEDs (it shouldn't happen; the last guess is shown). */
  settled: boolean;
}

/** Union–find over point indices. */
class Sets {
  parent: number[] = [];
  add(): number {
    this.parent.push(this.parent.length);
    return this.parent.length - 1;
  }
  find(i: number): number {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }
  union(a: number, b: number): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent[ra] = rb;
    return true;
  }
}

/**
 * Solve A·x = b in place by Gaussian elimination with partial pivoting.
 * A is small (one row per node), so nothing cleverer is needed. A zero pivot
 * leaves that unknown at 0 rather than failing.
 */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    if (Math.abs(A[pivot][col]) < 1e-300) continue;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let row = col + 1; row < n; row++) {
      const f = A[row][col] / A[col][col];
      if (f === 0) continue;
      for (let k = col; k < n; k++) A[row][k] -= f * A[col][k];
      b[row] -= f * b[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    if (Math.abs(A[row][row]) < 1e-300) continue;
    let s = b[row];
    for (let k = row + 1; k < n; k++) s -= A[row][k] * x[k];
    x[row] = s / A[row][row];
  }
  return x;
}

/**
 * Currents along the edges of a graph of equal, zero-ish resistances that
 * carry away what each vertex pushes out into the rest of the circuit
 * (outflow): the edges' share of a merged node's current. Solved as potentials
 * on the graph's Laplacian, one connected piece at a time; on a tree (the
 * usual case) the answer is forced and exact. Flow is from an edge's first
 * vertex to its second.
 */
function shareFlows(vertexCount: number, edges: Array<[number, number]>, outflow: (v: number) => number): number[] {
  const flows = new Array<number>(edges.length).fill(0);
  if (!edges.length) return flows;
  const pieces = new Sets();
  for (let v = 0; v < vertexCount; v++) pieces.add();
  for (const [a, b] of edges) pieces.union(a, b);
  const members = new Map<number, number[]>();
  for (const [a, b] of edges)
    for (const v of [a, b]) {
      const root = pieces.find(v);
      if (!members.has(root)) members.set(root, []);
      if (!members.get(root)!.includes(v)) members.get(root)!.push(v);
    }
  const potential = new Array<number>(vertexCount).fill(0);
  for (const vertices of members.values()) {
    const local = new Map(vertices.map((v, i) => [v, i - 1])); // the first is the reference
    const m = vertices.length - 1;
    const L = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    const rhs = vertices.slice(1).map((v) => -outflow(v));
    for (const [a, b] of edges) {
      const ia = local.get(a);
      const ib = local.get(b);
      if (ia === undefined || ib === undefined) continue;
      if (ia >= 0) L[ia][ia] += 1;
      if (ib >= 0) L[ib][ib] += 1;
      if (ia >= 0 && ib >= 0) {
        L[ia][ib] -= 1;
        L[ib][ia] -= 1;
      }
    }
    const phi = solveLinear(L, rhs);
    vertices.forEach((v, i) => (potential[v] = i > 0 ? phi[i - 1] : 0));
  }
  edges.forEach(([a, b], k) => (flows[k] = potential[a] - potential[b]));
  return flows;
}

type Role = "link" | "conductor" | "cell" | "led" | "open";

/** A resistor's, rheostat's or lamp's resistance as set, Ω (a rheostat: the part of its winding in use). */
const resistanceOf = (p: Part) => (p.type === "rheostat" ? Math.min(p.R, p.Rmax) : p.R);

/** How a part behaves electrically, given which fuses are blown and which diodes conduct. */
function roleOf(p: Part, blown: Set<string>, diodeOn: Map<string, boolean>): Role {
  switch (p.type) {
    case "cell":
      return "cell";
    case "resistor":
    case "lamp":
    case "rheostat":
      return resistanceOf(p) > EPS ? "conductor" : "link";
    case "ammeter":
      return "link";
    case "voltmeter":
      return "open";
    case "switch":
      return p.closed ? "link" : "open";
    case "fuse":
      return blown.has(p.id) ? "open" : "link";
    case "diode":
      return diodeOn.get(p.id) ? "link" : "open";
    case "led":
      return p.blown ? "open" : "led";
  }
}

/** How solveWith() is to take the parts that warm. */
interface How {
  /** Each resistor's, rheostat's and lamp's resistance now, Ω. */
  Rof: (p: Part) => number;
  /** Each resistor's and rheostat's temperature now, °C. Left out: where the power it converts now settles it. */
  T?: (p: Part) => number;
  /** Each lamp's filament heat now, W. Left out: the power it converts now (it has settled). */
  heat?: (p: Part) => number;
  /** Each LED junction's pd, V: where Newton starts, and is left where it ends. */
  vj: Record<string, number>;
  /** Work out the current along each wire step (only the drawing needs them). */
  wires: boolean;
}

interface Fixed {
  readings: Record<string, PartReading>;
  wires: Record<string, number>;
  /** V(a) − V(b) for each part, whether or not it conducts. */
  across: Record<string, number>;
  /** False when Newton ran out of steps before the LEDs settled. */
  converged: boolean;
}

/** One solve with the diodes and fuses fixed (and, for the LEDs, Newton until it settles). */
function solveFixed(c: Circuit, blown: Set<string>, diodeOn: Map<string, boolean>, how: How): Fixed {
  // Points, and the zero-resistance links that merge them into nodes.
  const index = new Map<string, number>();
  const sets = new Sets();
  const at = (x: number, y: number) => {
    const k = ptKey(x, y);
    let i = index.get(k);
    if (i === undefined) {
      i = sets.add();
      index.set(k, i);
    }
    return i;
  };
  const ends = c.parts.map((p) => {
    const t = terminals(p);
    return { a: at(t.a.x, t.a.y), b: at(t.b.x, t.b.y) };
  });
  const wireEnds = c.wires.map((w) => {
    const [p, q] = edgeEnds(w);
    return { a: at(p.x, p.y), b: at(q.x, q.y) };
  });
  const roles = c.parts.map((p) => roleOf(p, blown, diodeOn));
  const Rnow = c.parts.map((p, i) => (roles[i] === "conductor" ? Math.max(how.Rof(p), EPS) : 0));
  for (const w of wireEnds) sets.union(w.a, w.b);
  c.parts.forEach((_, i) => roles[i] === "link" && sets.union(ends[i].a, ends[i].b));

  // Nodes, and the separate pieces of circuit (joined by anything that conducts).
  const nodeOf: number[] = [];
  const nodeIds = new Map<number, number>();
  for (let i = 0; i < sets.parent.length; i++) {
    const root = sets.find(i);
    if (!nodeIds.has(root)) nodeIds.set(root, nodeIds.size);
    nodeOf[i] = nodeIds.get(root)!;
  }
  const nodeCount = nodeIds.size;
  const pieces = new Sets();
  for (let i = 0; i < nodeCount; i++) pieces.add();
  c.parts.forEach((_, i) => {
    if (roles[i] === "conductor" || roles[i] === "cell" || roles[i] === "led") pieces.union(nodeOf[ends[i].a], nodeOf[ends[i].b]);
  });
  // One reference node (0 V) per piece; the rest are unknowns.
  const unknown = new Array<number>(nodeCount).fill(-1);
  let count = 0;
  const seenPiece = new Set<number>();
  for (let n = 0; n < nodeCount; n++) {
    const piece = pieces.find(n);
    if (seenPiece.has(piece)) unknown[n] = count++;
    else seenPiece.add(piece);
  }
  // Each LED has a node of its own inside it, between its series resistance (from a) and its junction (to b).
  const leds = c.parts.flatMap((_, i) => (roles[i] === "led" ? [i] : []));
  const inner = new Map(leds.map((i, k) => [i, count + k]));
  const nodeUnknowns = count + leds.length;

  // A cell with no internal resistance is an exact voltage source (an extra
  // row: V+ − V− = emf, and its current as an extra unknown) — unless wire
  // joins its terminals, or it closes a loop of such cells (two in parallel):
  // the matrix would then have no solution, so every cell in that group gets
  // IDEAL_R instead, and shares the current as real cells would.
  const idealGroups = new Sets();
  for (let i = 0; i < nodeCount; i++) idealGroups.add();
  const idealCells = c.parts.flatMap((p, i) => (roles[i] === "cell" && p.r <= EPS ? [i] : []));
  for (const i of idealCells) idealGroups.union(nodeOf[ends[i].a], nodeOf[ends[i].b]);
  const groupNodes = new Map<number, number>();
  const groupCells = new Map<number, number>();
  for (let n = 0; n < nodeCount; n++) {
    const g = idealGroups.find(n);
    groupNodes.set(g, (groupNodes.get(g) ?? 0) + 1);
  }
  for (const i of idealCells) {
    const g = idealGroups.find(nodeOf[ends[i].a]);
    groupCells.set(g, (groupCells.get(g) ?? 0) + 1);
  }
  const sourceRow = new Map<number, number>(); // part index → its current's unknown
  for (const i of idealCells) {
    const g = idealGroups.find(nodeOf[ends[i].a]);
    if (groupCells.get(g)! <= groupNodes.get(g)! - 1) sourceRow.set(i, nodeUnknowns + sourceRow.size);
  }
  const size = nodeUnknowns + sourceRow.size;

  // Stamp the conductances, the cells' source currents and the exact sources.
  const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const rhs = new Array<number>(size).fill(0);
  /** A conductance g between two unknowns (−1: the reference node, 0 V). */
  const stamp = (M: number[][], ia: number, ib: number, g: number) => {
    if (ia >= 0) M[ia][ia] += g;
    if (ib >= 0) M[ib][ib] += g;
    if (ia >= 0 && ib >= 0) {
      M[ia][ib] -= g;
      M[ib][ia] -= g;
    }
  };
  const inject = (n: number, current: number) => {
    if (unknown[n] >= 0) rhs[unknown[n]] += current;
  };
  c.parts.forEach((p, i) => {
    const a = nodeOf[ends[i].a];
    const b = nodeOf[ends[i].b];
    if (roles[i] === "conductor") stamp(A, unknown[a], unknown[b], 1 / Rnow[i]);
    else if (roles[i] === "led") stamp(A, unknown[a], inner.get(i)!, 1 / LED_RS);
    else if (sourceRow.has(i)) {
      // Its current I (a → b inside the cell) leaves node a and arrives at node b; V(b) − V(a) = emf.
      const k = sourceRow.get(i)!;
      if (unknown[a] >= 0) {
        A[unknown[a]][k] += 1;
        A[k][unknown[a]] -= 1;
      }
      if (unknown[b] >= 0) {
        A[unknown[b]][k] -= 1;
        A[k][unknown[b]] += 1;
      }
      rhs[k] = p.emf;
    } else if (roles[i] === "cell") {
      const r = Math.max(p.r, IDEAL_R);
      stamp(A, unknown[a], unknown[b], 1 / r);
      // The emf drives p.emf / r from the − terminal (a) round to the + terminal (b).
      inject(b, p.emf / r);
      inject(a, -p.emf / r);
    }
  });

  // Solve. With LEDs, each junction is first replaced by the straight line
  // touching its curve at its pd now — a conductance and a current source —
  // and the pd that solve gives is the next guess (kept from running away up
  // the exponential), until no junction's pd moves.
  const Is = leds.map((i) => ledIs(c.parts[i].colour));
  const vj = leds.map((i, k) => {
    const v = how.vj[c.parts[i].id];
    return typeof v === "number" && Number.isFinite(v) ? v : critical(Is[k]);
  });
  const below = (i: number) => unknown[nodeOf[ends[i].b]];
  let solved: number[] = [];
  let converged = true;
  for (let step = 0; ; step++) {
    const M = leds.length ? A.map((row) => row.slice()) : A;
    const r = leds.length ? rhs.slice() : rhs;
    leds.forEach((i, k) => {
      const m = inner.get(i)!;
      const nb = below(i);
      const j = junction(Is[k], vj[k]);
      const Ieq = j.I - j.g * vj[k]; // the line's current at 0 V
      stamp(M, m, nb, j.g + GMIN);
      r[m] -= Ieq;
      if (nb >= 0) r[nb] += Ieq;
    });
    solved = solveLinear(M, r);
    if (!leds.length) break;
    let moved = 0;
    leds.forEach((i, k) => {
      const nb = below(i);
      const next = limitStep(solved[inner.get(i)!] - (nb >= 0 ? solved[nb] : 0), vj[k], Is[k]);
      moved = Math.max(moved, Math.abs(next - vj[k]));
      vj[k] = next;
    });
    if (moved < 1e-9) break;
    if (step >= 200) {
      converged = false;
      break;
    }
  }
  leds.forEach((i, k) => (how.vj[c.parts[i].id] = vj[k]));
  const V = unknown.map((u) => (u >= 0 ? solved[u] : 0));

  // Each part's current, and what it pushes out of each point into the non-link parts.
  const readings: Record<string, PartReading> = {};
  const across: Record<string, number> = {};
  const outflow = new Array<number>(sets.parent.length).fill(0);
  c.parts.forEach((p, i) => {
    const a = nodeOf[ends[i].a];
    const b = nodeOf[ends[i].b];
    const floating = pieces.find(a) !== pieces.find(b);
    const v = floating ? 0 : V[a] - V[b];
    across[p.id] = v;
    let I = 0;
    let P = 0;
    if (roles[i] === "conductor") {
      I = v / Rnow[i];
      P = (v * v) / Rnow[i];
    } else if (roles[i] === "led") {
      I = (V[a] - solved[inner.get(i)!]) / LED_RS;
      P = v * I;
    } else if (roles[i] === "cell") {
      // v = V(a) − V(b) = −(terminal voltage)
      I = sourceRow.has(i) ? solved[sourceRow.get(i)!] : (p.emf + v) / Math.max(p.r, IDEAL_R);
      P = -v * I; // terminal voltage × current: what it delivers to the rest
    }
    if (roles[i] !== "link") {
      outflow[ends[i].a] += I;
      outflow[ends[i].b] -= I;
    }
    const on = p.type === "diode" ? !!diodeOn.get(p.id) : false;
    readings[p.id] = { I, V: v, P, R: Rnow[i], T: ROOM, glow: 0, on, floating };
  });

  // Inside each node, in two steps so the arithmetic stays exact. First the
  // zero-resistance parts between the islands of plain wire: one with both
  // ends on the same island is shorted out by that wire and carries nothing.
  const islands = new Sets();
  for (let i = 0; i < sets.parent.length; i++) islands.add();
  for (const w of wireEnds) islands.union(w.a, w.b);
  const islandIds = new Map<number, number>();
  const islandOf = sets.parent.map((_, i) => {
    const root = islands.find(i);
    if (!islandIds.has(root)) islandIds.set(root, islandIds.size);
    return islandIds.get(root)!;
  });
  const islandOut = new Array<number>(islandIds.size).fill(0);
  outflow.forEach((f, pt) => (islandOut[islandOf[pt]] += f));
  const linkParts = c.parts.flatMap((p, i) =>
    roles[i] === "link" && islandOf[ends[i].a] !== islandOf[ends[i].b] ? [{ id: p.id, a: ends[i].a, b: ends[i].b }] : [],
  );
  c.parts.forEach((p, i) => roles[i] === "link" && (readings[p.id].I = 0));
  const linkFlows = shareFlows(
    islandIds.size,
    linkParts.map((l) => [islandOf[l.a], islandOf[l.b]]),
    (v) => islandOut[v],
  );
  linkParts.forEach((l, k) => (readings[l.id].I = linkFlows[k]));
  const wires: Record<string, number> = {};
  if (how.wires) {
    // Then the wire steps within each island, carrying what the parts and those links push in and out.
    const pointOut = [...outflow];
    linkParts.forEach((l, k) => {
      pointOut[l.a] += linkFlows[k];
      pointOut[l.b] -= linkFlows[k];
    });
    const wireFlows = shareFlows(
      sets.parent.length,
      wireEnds.map((w) => [w.a, w.b]),
      (v) => pointOut[v],
    );
    c.wires.forEach((w, i) => (wires[w] = wireFlows[i]));
  }
  return { readings, wires, across, converged };
}

/** Clean rounding noise to exact zeros, so an idle meter reads 0,00 and not −0,00. */
function tidy(n: number, scale: number): number {
  return Math.abs(n) < 1e-9 * Math.max(1, scale) ? 0 : n;
}

/** The current at which an LED counts as lit (on), A. */
const LED_LIT = 0.001;

/** Solve the circuit with each part's resistance (and warmth) as `how` gives it: the diodes settled and any overloaded fuse blown. */
function solveWith(c: Circuit, how: How): Solution {
  const blown = new Set(c.parts.filter((p) => p.type === "fuse" && p.blown).map((p) => p.id));
  const newlyBlown: string[] = [];
  const diodes = c.parts.filter((p) => p.type === "diode");
  let result: Fixed | null = null;
  let settled = true;

  for (let round = 0; round <= c.parts.length; round++) {
    // Diodes: start each guessed on and flip the worst disagreement until none is left.
    const diodeOn = new Map(diodes.map((d) => [d.id, true]));
    settled = false;
    for (let tries = 0; tries < 4 * diodes.length + 8; tries++) {
      result = solveFixed(c, blown, diodeOn, how);
      let worst: string | null = null;
      let worstBy = EPS;
      for (const d of diodes) {
        const by = diodeOn.get(d.id) ? -result.readings[d.id].I : result.across[d.id];
        if (by > worstBy) {
          worstBy = by;
          worst = d.id;
        }
      }
      if (!worst) {
        settled = true;
        break;
      }
      diodeOn.set(worst, !diodeOn.get(worst));
    }
    // Fuses: blow the most overloaded, then look again.
    let worstFuse: string | null = null;
    let worstRatio = 1 + 1e-9;
    for (const f of c.parts) {
      if (f.type !== "fuse" || blown.has(f.id)) continue;
      const ratio = Math.abs(result!.readings[f.id].I) / Math.max(f.rating, 1e-9);
      if (ratio > worstRatio) {
        worstRatio = ratio;
        worstFuse = f.id;
      }
    }
    if (!worstFuse) break;
    blown.add(worstFuse);
    newlyBlown.push(worstFuse);
  }

  const readings: Record<string, PartReading> = result?.readings ?? {};
  const wires: Record<string, number> = result?.wires ?? {};
  const scale = Math.max(1, ...c.parts.map((p) => (p.type === "cell" ? p.emf : 0)));
  const shorted: string[] = [];
  const overloaded: string[] = [];
  for (const p of c.parts) {
    const r = readings[p.id];
    if (!r) continue;
    r.I = tidy(r.I, 1);
    r.V = tidy(r.V, scale);
    r.P = tidy(r.P, 1);
    if (p.type === "resistor" || p.type === "rheostat") r.T = how.T ? how.T(p) : settledTemperature(p, r.P);
    if (p.type === "lamp") r.glow = c.glowAt > 0 ? (how.heat ? how.heat(p) : r.P) / c.glowAt : 0;
    if (p.type === "led") {
      r.R = r.I !== 0 ? r.V / r.I : Infinity;
      r.glow = Math.max(0, r.I) / LED_RATED;
      r.on = r.I >= LED_LIT;
      if (r.I > LED_MAX) overloaded.push(p.id);
    }
    // A cell is short-circuited when nothing but zero-resistance links joins its terminals.
    // Or when it drives a current only a short could (two cells with no internal resistance fighting in parallel).
    if (p.type === "cell" && p.emf > 0 && Math.abs(r.I) > 0 && (Math.abs(r.V) < 1e-6 * p.emf || Math.abs(r.I) >= SHORT_CURRENT)) shorted.push(p.id);
  }
  for (const k of Object.keys(wires)) wires[k] = tidy(wires[k], 1);
  return { parts: readings, wires, blown: newlyBlown, overloaded, shorted, settled: settled && !!result?.converged };
}

/** A resistor's, rheostat's or lamp's resistance now, Ω: as set in an ohmic circuit; in a non-ohmic one, at its warmth (cold if `w` doesn't say). */
export function resistanceNow(c: Circuit, p: Part, w?: Warmth): number {
  const R = resistanceOf(p);
  if (!c.nonOhmic) return R;
  if (p.type === "lamp") return filamentAt(p, w?.filament[p.id] ?? 0);
  if (p.type === "resistor" || p.type === "rheostat") return warmResistance(R, w?.T[p.id] ?? ROOM);
  return R;
}

/**
 * Solve the circuit as it settles, once everything has warmed up: every part's
 * current, voltage and power, every wire's current, and each resistor's
 * temperature. In a non-ohmic circuit the parts' resistances depend on how
 * warm they are, which depends on the power they convert, which depends on
 * their resistances: so guess (lamps at their working resistance, resistors
 * cold), solve, warm each part halfway to where that power settles it, and
 * repeat until nothing changes.
 */
export function solve(c: Circuit): Solution {
  const vj: Record<string, number> = {};
  const warms = (p: Part) => (p.type === "resistor" || p.type === "rheostat" || p.type === "lamp") && resistanceOf(p) > EPS;
  const heated = c.nonOhmic ? c.parts.filter(warms) : [];
  if (heated.length === 0) return solveWith(c, { Rof: resistanceOf, vj, wires: true });
  const w: Warmth = { T: {}, filament: {} };
  for (const p of heated) {
    if (p.type === "lamp") w.filament[p.id] = (p.ratedV * p.ratedV) / p.R;
    else w.T[p.id] = ROOM;
  }
  const Rof = (p: Part) => resistanceNow(c, p, w);
  for (let round = 0; round < 300; round++) {
    const sol = solveWith(c, { Rof, vj, wires: false });
    const k = round < 200 ? 0.5 : 1;
    let change = 0;
    for (const p of heated) {
      const P = Math.abs(sol.parts[p.id]?.P ?? 0);
      const before = Rof(p);
      if (p.type === "lamp") w.filament[p.id] += k * (P - w.filament[p.id]);
      else w.T[p.id] += k * (settledTemperature(p, P) - w.T[p.id]);
      change = Math.max(change, Math.abs(Rof(p) - before) / Math.max(before, EPS));
    }
    if (change < 1e-10) break;
  }
  return solveNow(c, w, vj);
}

/**
 * Solve the circuit at a moment, with its parts as warm as `w` says (a part it
 * doesn't list is cold): what heat.ts shows as time runs. In an ohmic circuit
 * only the temperatures and the lamps' glow depend on it. LEDs start Newton
 * from `vj`, which is left where they ended, for next time.
 */
export function solveNow(c: Circuit, w: Warmth, vj: Record<string, number> = {}, wires = true): Solution {
  return solveWith(c, {
    Rof: (p) => resistanceNow(c, p, w),
    T: (p) => w.T[p.id] ?? ROOM,
    heat: (p) => w.filament[p.id] ?? 0,
    vj,
    wires,
  });
}

/** What a meter shows: the size of its current or voltage (digital meters in an exam read positive). */
export function meterValue(p: Part, r: PartReading | undefined): number {
  if (!r) return 0;
  return p.type === "ammeter" ? Math.abs(r.I) : Math.abs(r.V);
}

/**
 * The memo's three lines for a cell. `fmt` writes a value as the readings do, with `more` figures beyond them: the numbers
 * inside a line get as many more as it needs to give its printed answer. A negative current: a stronger cell drives this
 * one backwards, so it takes energy in.
 */
export function cellWorking(p: Pick<Part, "emf" | "r">, f: ReturnType<typeof cellFigures>, delivered: number, alone: boolean, fmt: (v: number, more: number) => string) {
  const show = (v: number) => fmt(v, 0);
  const read = (s: string) => Number(s.replace(/\s/g, "").replace(",", ".").replace("−", "-"));
  // Does a calculator's result round to the printed answer, a half going up as a learner rounds it? The 1e-6 makes up
  // for the computer holding 7,385 as 7,38499999….
  const gives = (result: number, answer: string) => {
    const scale = 10 ** (answer.split(",")[1]?.length ?? 0);
    return Math.sign(result) * Math.round(Math.abs(result) * scale + 1e-6) === Math.round(read(answer) * scale);
  };
  const back = f.current < -EPS;
  const emf = formatNumber(p.emf, 3);
  const r = formatNumber(p.r, 3);
  const external = Math.abs(f.external);
  // Does the pair of lines work out, with the numbers in them given `more` figures, and the answers `v` and `o` more?
  const multipliesOut = (more: number, v: number, o: number) => {
    const I = read(fmt(Math.abs(f.current), more));
    const R = fmt(external, o);
    const sum = gives(read(emf) + (back ? 1 : -1) * I * read(r), fmt(f.terminal, v));
    // No R line, or none to check: no current, or R printed as ∞.
    return sum && (!alone || I === 0 || !Number.isFinite(read(R)) || gives(read(fmt(f.terminal, more)) / I, R));
  };
  // The answers stay as the readings give them unless no figures inside will do: a reading that rounded an exact half down.
  const [more, v, o] = [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([v, o]) => [0, 1, 2, 3, 4].map((m) => [m, v, o])).find((c) => multipliesOut(c[0], c[1], c[2])) ?? [0, 0, 0];
  const V = fmt(f.terminal, v);
  const R = fmt(external, o);
  const I = fmt(Math.abs(f.current), more);
  const lost = p.r > 0 ? ` — ${show(f.lost)} V are “lost” inside the cell` : "";
  const why = back ? ": a stronger cell drives the current backwards through this one" : lost;
  return {
    terminal: `V = ε ${back ? "+" : "−"} Ir = ${emf} ${back ? "+" : "−"} (${I})(${r}) = ${V} V${why}`,
    external: alone ? `R = V ÷ I = ${fmt(f.terminal, more)} ÷ ${I} = ${R} Ω` : "",
    power: back
      ? `${show(Math.abs(delivered))} W taken in from the circuit (VI): ${show(Math.abs(f.total))} W stored (εI) and ${show(f.current ** 2 * p.r)} W heats the cell (I²r)`
      : f.terminal < -EPS
        ? `${show(Math.abs(f.total))} W made by the emf (εI) and ${show(Math.abs(delivered))} W taken in from the circuit (VI): all ${show(f.current ** 2 * p.r)} W heats the cell (I²r)`
        : `${show(Math.abs(f.total))} W made by the emf (εI); ${show(Math.abs(delivered))} W delivered to the circuit (VI)`,
  };
}

/** The cell's own figures for the memo: terminal voltage, lost volts and the external resistance it sees. */
export function cellFigures(p: Part, r: PartReading) {
  const terminal = -r.V;
  const lost = p.emf - terminal;
  return {
    current: r.I,
    terminal,
    lost,
    external: Math.abs(r.I) > EPS ? terminal / r.I : Infinity,
    total: p.emf * r.I,
  };
}
