// What a change does to an equilibrium, in Paper 2's terms: which reaction is
// favoured and why (Le Chatelier's principle: the system opposes the change),
// what happens to K_c, and what the concentration–time and rate–time graphs
// show. The shift comes from the rules a learner uses; the graphs' sentences
// come from the model's own numbers, so they always match what is drawn.
// Text with K_c and Q_c is written for the Sub component (K_c → K with a
// subscript c).

import { formatSigFigs } from "../numbers";
import { Change, EqState, ReactionData, atEquilibrium, equilibrium, kc, molesChange, qc, rateConstants, rates } from "./equilibrium";

export type Shift = "forward" | "reverse" | "none";

/** Which reaction a change favours, by Le Chatelier's principle. */
export function shiftAfter(r: ReactionData, change: Change): Shift {
  const reactant = (i: number) => r.species[i].nu < 0;
  const dn = molesChange(r);
  switch (change.kind) {
    case "add":
      return reactant(change.species) ? "forward" : "reverse";
    case "remove":
      return reactant(change.species) ? "reverse" : "forward";
    case "heat":
      return r.dH > 0 ? "forward" : "reverse";
    case "cool":
      return r.dH > 0 ? "reverse" : "forward";
    case "compress":
      // Towards fewer moles of gas.
      return dn < 0 ? "forward" : dn > 0 ? "reverse" : "none";
    case "expand":
      return dn < 0 ? "reverse" : dn > 0 ? "forward" : "none";
    case "catalyst":
      return "none";
    case "hcl":
      return "forward";
    case "water":
    case "agno3":
      return "reverse";
  }
}

const NOT_SETTLED = "The system wasn't at equilibrium yet, so Le Chatelier's principle doesn't say what happens: compare Q_c with K_c.";

/** Was the system at equilibrium? Not if nothing could react: there was no equilibrium to disturb. */
function wasSettled(r: ReactionData, s: EqState): boolean {
  const q = qc(r, s.n, s.V);
  return Number.isFinite(q) && q > 0 && atEquilibrium(s.n, equilibrium(r, s.n, s.V, s.T));
}

/** Before equilibrium: the reaction that is faster straight after the change, by Q_c against K_c. */
function fasterAfter(r: ReactionData, after: EqState, final: number[]): Shift {
  const q = qc(r, after.n, after.V);
  if (Number.isNaN(q) || atEquilibrium(after.n, final)) return "none";
  return q < kc(r, after.T) ? "forward" : "reverse";
}

/** The K_c sentences for a change made before equilibrium. */
function kcBefore(r: ReactionData, change: Change, before: EqState, after: EqState, shift: Shift): string {
  if (change.kind === "catalyst") return `K_c and Q_c don't change: equilibrium is reached ${change.on ? "sooner" : "more slowly"}.`;
  const k0 = kc(r, before.T);
  const k1 = kc(r, after.T);
  const lead =
    change.kind === "heat" || change.kind === "cool"
      ? `K_c changes with temperature: it ${k1 > k0 ? "increases" : "decreases"} from ${sig(k0)} to ${sig(k1)}.`
      : "K_c doesn't change: only a change of temperature changes K_c.";
  const q = qc(r, after.n, after.V);
  if (Number.isNaN(q)) return `${lead} Nothing can react yet, so Q_c has no value.`;
  if (q === Infinity) {
    const gone = r.species.filter((s, i) => s.nu < 0 && after.n[i] <= 0).map((s) => s.formula);
    return `${lead} Straight after the change there is no ${gone.join(" or ")}, so Q_c can't be worked out: only the reverse reaction can run, until Q_c = K_c.`;
  }
  if (shift === "none") return `${lead} Straight after the change Q_c = K_c: the system is at equilibrium.`;
  return `${lead} Straight after the change Q_c = ${sig(q)}, ${q < k1 ? "less" : "more"} than K_c = ${sig(k1)}, so ${reactionName(shift)} runs faster until Q_c = K_c.`;
}

const sig = (x: number) => formatSigFigs(x, 3);

/** "2 mol NO₂ → 1 mol N₂O₄": the gas moles on each side. */
function gasMoles(r: ReactionData, side: "left" | "right"): string {
  const sum = r.species.filter((s) => (side === "left" ? s.nu < 0 : s.nu > 0)).reduce((a, s) => a + Math.abs(s.nu), 0);
  return `${sum} mol`;
}

const reactionName = (s: Shift) => (s === "forward" ? "the forward reaction" : "the reverse reaction");

/** Le Chatelier: what changed and which reaction is favoured, and why. */
function principle(r: ReactionData, change: Change, shift: Shift): string {
  const favoured = `${reactionName(shift)} is favoured`;
  const dn = molesChange(r);
  const fewer = dn < 0 ? "forward" : "reverse";
  const left = gasMoles(r, "left");
  const right = gasMoles(r, "right");
  const sideWithFewer = fewer === "forward" ? `${left} of gas → ${right}` : `${right} of gas → ${left}`;
  const sideWithMore = fewer === "forward" ? `${right} of gas → ${left}` : `${left} of gas → ${right}`;
  switch (change.kind) {
    case "add": {
      const x = r.species[change.species].formula;
      return `Adding ${x} increases [${x}]. The system opposes the change by using up some of the added ${x}: ${favoured}.`;
    }
    case "remove": {
      const x = r.species[change.species].formula;
      return `Removing ${x} lowers [${x}]. The system opposes the change by making more ${x}: ${favoured}.`;
    }
    case "heat":
    case "cool": {
      const up = change.kind === "heat";
      const endo = r.dH > 0 ? "forward" : "reverse";
      const kind = up ? "endothermic" : "exothermic";
      const which = up ? endo : endo === "forward" ? "reverse" : "forward";
      return `${up ? "Raising" : "Lowering"} the temperature: the system opposes the change by favouring the ${kind} reaction, which ${up ? "absorbs" : "releases"} heat. ΔH is ${r.dH > 0 ? "positive" : "negative"}, so the forward reaction is ${r.dH > 0 ? "endothermic" : "exothermic"}: the ${which} reaction is favoured.`;
    }
    case "compress":
      if (dn === 0) return `Halving the volume doubles every concentration, so the pressure increases. Both sides have ${left} of gas, so neither reaction is favoured: the equilibrium doesn't shift.`;
      return `Halving the volume doubles every concentration, so the pressure increases. The system opposes the change by favouring the reaction that makes fewer moles of gas, which lowers the pressure: ${favoured} (${sideWithFewer}).`;
    case "expand":
      if (dn === 0) return `Doubling the volume halves every concentration, so the pressure decreases. Both sides have ${left} of gas, so neither reaction is favoured: the equilibrium doesn't shift.`;
      return `Doubling the volume halves every concentration, so the pressure decreases. The system opposes the change by favouring the reaction that makes more moles of gas, which raises the pressure: ${favoured} (${sideWithMore}).`;
    case "catalyst":
      return change.on
        ? "A catalyst lowers the activation energy of the forward and the reverse reactions by the same amount, so both rates increase by the same factor. Neither reaction is favoured: the equilibrium doesn't shift. If it isn't at equilibrium yet, it gets there sooner."
        : "Without the catalyst both rates fall by the same factor. Neither reaction is favoured: the equilibrium doesn't shift.";
    case "hcl":
      return `Concentrated hydrochloric acid adds Cl⁻ ions, so [Cl⁻] increases. The system opposes the change by using up some of the Cl⁻: ${favoured}, making more blue CoCl₄²⁻.`;
    case "water":
      return `Adding water dilutes every ion. The system opposes the dilution by favouring the reaction that makes more ions in solution (1 CoCl₄²⁻ → 1 Co(H₂O)₆²⁺ + 4 Cl⁻): ${favoured}, making more pink Co(H₂O)₆²⁺.`;
    case "agno3":
      return `Silver ions take Cl⁻ out of the solution as a white precipitate of silver chloride (Ag⁺ + Cl⁻ → AgCl), so [Cl⁻] decreases. The system opposes the change by making more Cl⁻: ${favoured}, making more pink Co(H₂O)₆²⁺.`;
  }
}

/** What happens to K_c, and what Q_c does straight after the change. */
function kcSentence(r: ReactionData, change: Change, before: EqState, after: EqState, shift: Shift): string {
  const k0 = kc(r, before.T);
  const k1 = kc(r, after.T);
  if (change.kind === "heat" || change.kind === "cool") {
    const up = k1 > k0;
    return `K_c changes with temperature: it ${up ? "increases" : "decreases"} from ${sig(k0)} to ${sig(k1)}, because ${reactionName(shift)} is favoured: at the new equilibrium there are ${up ? "more products and fewer reactants" : "fewer products and more reactants"}.`;
  }
  const q = qc(r, after.n, after.V);
  const lead = "K_c doesn't change: only a change of temperature changes K_c.";
  if (!Number.isFinite(q)) return lead;
  if (shift === "none") return `${lead} Q_c doesn't change either: Q_c = K_c, so the system stays at equilibrium.`;
  const less = q < k1;
  return `${lead} Straight after the change Q_c = ${sig(q)}, ${less ? "less" : "more"} than K_c = ${sig(k1)}, so ${reactionName(less ? "forward" : "reverse")} runs faster until Q_c = K_c again.`;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : a > 0 ? Infinity : 1);
const same = (x: number) => Math.abs(x - 1) < 1e-6;

/** [A] and [B]; [A], [B] and [C]. */
function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** What the concentration–time graph shows. */
function concentrationSentence(r: ReactionData, change: Change, before: EqState, after: EqState, final: number[], shift: Shift, settled: boolean): string {
  const cB = before.n.map((x) => x / before.V);
  const cA = after.n.map((x) => x / after.V);
  const cF = final.map((x) => x / after.V);
  const all = r.species.map((_, i) => i);
  const shown = all.filter((i) => r.species[i].plotted);
  const name = (i: number) => `[${r.species[i].formula}]`;
  const named = (i: number) => (r.species[i].plotted ? name(i) : `${name(i)} (not on the graph)`);
  const jumps = all.map((i) => ratio(cA[i], cB[i]));
  const out: string[] = [];
  if (jumps.every(same)) {
    if (!settled && (change.kind === "catalyst" || shift === "none")) out.push("No concentration jumps.");
    else if (change.kind === "catalyst") out.push("No concentration jumps, and at equilibrium none of them changes: the lines stay flat.");
    else out.push("No concentration jumps: the change acts through the rates, so the concentrations change gradually.");
  } else if (jumps.every((j) => Math.abs(j - jumps[0]) < 1e-6)) {
    const j = jumps[0];
    const word = Math.abs(j - 2) < 1e-6 ? "doubles" : Math.abs(j - 0.5) < 1e-6 ? "halves" : j > 1 ? "rises" : "drops";
    out.push(`Every concentration ${word} at once: a vertical jump in every line.`);
  } else {
    const up = all.filter((i) => jumps[i] > 1 + 1e-6).map(named);
    const down = all.filter((i) => jumps[i] < 1 - 1e-6).map(named);
    const parts: string[] = [];
    if (up.length) parts.push(`${list(up)} ${up.length > 1 ? "jump" : "jumps"} up`);
    if (down.length) parts.push(`${list(down)} ${down.length > 1 ? "drop" : "drops"}`);
    const drawn = all.some((i) => r.species[i].plotted && !same(jumps[i]));
    out.push(`At once ${parts.join(" and ")}${drawn ? ": a vertical jump on the graph" : ""}.`);
  }
  if (shift === "none") {
    if (!settled) out.push("Then they stay constant.");
    else if (change.kind !== "catalyst") out.push("Then they stay constant: there is no shift.");
  } else {
    const rise = shown.filter((i) => cF[i] > cA[i] * 1.01).map(name);
    const fall = shown.filter((i) => cF[i] < cA[i] * 0.99).map(name);
    const parts: string[] = [];
    if (fall.length) parts.push(`${list(fall)} ${fall.length > 1 ? "fall" : "falls"}`);
    if (rise.length) parts.push(`${list(rise)} ${rise.length > 1 ? "rise" : "rises"}`);
    if (parts.length) out.push(`Then ${parts.join(" and ")} gradually, until the lines level off at ${settled ? "the new equilibrium" : "equilibrium"}.`);
    else if (!settled) out.push("Then they change only slightly, until the lines level off at equilibrium.");
    if (settled && (change.kind === "add" || change.kind === "remove")) {
      const i = change.species;
      if (r.species[i].plotted) {
        const higher = cF[i] > cB[i];
        out.push(`${name(i)} doesn't go all the way back: it ends ${higher ? "higher" : "lower"} than before, because the system only partly opposes the change.`);
      }
    }
  }
  return out.join(" ");
}

/** What the rate–time graph shows. */
function rateSentence(r: ReactionData, change: Change, before: EqState, after: EqState, final: number[], shift: Shift, settled: boolean): string {
  const r0 = rates(r, before.n, before.V, rateConstants(r, before.T, before.catalyst));
  const kA = rateConstants(r, after.T, after.catalyst);
  const r1 = rates(r, after.n, after.V, kA);
  const r2 = rates(r, final, after.V, kA);
  const jf = ratio(r1.rf, r0.rf);
  const jr = ratio(r1.rr, r0.rr);
  const out: string[] = [];
  // Heat or a catalyst moves only one rate when the other reaction has nothing to react yet: that isn't a change of concentration.
  const particles = !["heat", "cool", "catalyst"].includes(change.kind);
  const why = (up: boolean) =>
    !particles ? "" : up ? " (more particles per unit volume: more effective collisions per unit time)" : " (fewer particles per unit volume: fewer effective collisions per unit time)";
  if (same(jf) && same(jr)) out.push("Neither rate jumps.");
  else if (Math.abs(jf - jr) < 1e-6 * Math.max(jf, jr)) {
    out.push(`Both rates ${jf > 1 ? "jump up" : "drop"} at once by the same factor${settled ? " and stay equal: the two lines stay together" : ""}.`);
  } else if (same(jr)) out.push(`The forward rate ${jf > 1 ? "jumps up" : "drops"} at once${why(jf > 1)}; the reverse rate doesn't jump.`);
  else if (same(jf)) out.push(`The reverse rate ${jr > 1 ? "jumps up" : "drops"} at once${why(jr > 1)}; the forward rate doesn't jump.`);
  else if (jf > 1 && jr > 1) out.push(`Both rates jump up at once, the ${jf > jr ? "forward" : "reverse"} rate more.`);
  else if (jf < 1 && jr < 1) out.push(`Both rates drop at once, the ${jf < jr ? "forward" : "reverse"} rate more.`);
  else out.push(`At once the ${jf > 1 ? "forward" : "reverse"} rate jumps up and the ${jf > 1 ? "reverse" : "forward"} rate drops.`);
  if ((change.kind === "heat" || change.kind === "cool") && !(r1.rf > 0 && r1.rr > 0)) {
    if (r1.rf > 0 || r1.rr > 0) {
      const [can, cannot] = r1.rf > 0 ? ["forward", "reverse"] : ["reverse", "forward"];
      out.push(`A ${change.kind === "heat" ? "higher" : "lower"} temperature makes the ${can} reaction ${change.kind === "heat" ? "faster" : "slower"}: there is nothing for the ${cannot} reaction yet.`);
    }
  } else if (change.kind === "heat" || change.kind === "cool") {
    out.push(`A ${change.kind === "heat" ? "higher" : "lower"} temperature ${change.kind === "heat" ? "increases" : "decreases"} both rates: the endothermic reaction (here ${r.dH > 0 ? "the forward" : "the reverse"}) changes more.`);
  }
  if (shift !== "none" && !settled) {
    const other = shift === "forward" ? "reverse" : "forward";
    out.push(`Then the ${shift} rate decreases and the ${other} rate increases until they are equal, at equilibrium.`);
  } else if (shift !== "none") {
    const eq = r2.rf;
    const vs = eq > r0.rf * (1 + 1e-3) ? "higher than" : eq < r0.rf * (1 - 1e-3) ? "lower than" : "the same as";
    const other = shift === "forward" ? "reverse" : "forward";
    out.push(`Then the ${shift} rate (the faster) decreases and the ${other} rate increases until they are equal again: a new dynamic equilibrium, at a rate ${vs} before.`);
  }
  return out.join(" ");
}

/** "darker at once, then gradually lighter": what an observer sees as the coloured species' concentration changes. */
function intensity([more, less]: [string, string], cB: number, cA: number, cF: number, settled: boolean): string {
  const dir = (a: number, b: number, tol: number) => (a > b * (1 + tol) ? more : a < b * (1 - tol) ? less : "");
  const now = dir(cA, cB, 1e-6);
  const then = dir(cF, cA, 0.01);
  if (!now && !then) return "";
  if (!now) return `gradually ${then}.`;
  if (!then) return `${now} at once, and stays so.`;
  const net = dir(cF, cB, 0.01);
  if (!settled) return `${now} at once, then gradually ${then}${now === then ? " still" : ""}.`;
  return `${now} at once, then gradually ${then}: it ends ${net ? `${net} than` : "the same as"} at the start.`;
}

/** What can be seen happen, where a species is coloured. */
function colourSentence(r: ReactionData, before: EqState, after: EqState, final: number[], settled: boolean): string | undefined {
  const c = (s: EqState | number[], i: number) => (Array.isArray(s) ? s[i] / after.V : s.n[i] / s.V);
  if (r.id === "n2o4") {
    const s = intensity(["darker", "lighter"], c(before, 1), c(after, 1), c(final, 1), settled);
    return s ? `NO₂ is brown and N₂O₄ colourless: the gas turns ${s}` : undefined;
  }
  if (r.id === "hi") {
    const s = intensity(["darker", "lighter"], c(before, 1), c(after, 1), c(final, 1), settled);
    return s ? `Iodine vapour is purple: the purple turns ${s}` : undefined;
  }
  if (r.id === "cobalt") {
    const blue = (n: number[]) => n[2] / (n[0] + n[2]);
    const b0 = blue(before.n);
    const b1 = blue(final);
    if (Math.abs(b1 - b0) < 1e-3) return undefined;
    return `Co(H₂O)₆²⁺ is pink and CoCl₄²⁻ blue: the solution turns ${b1 > b0 ? "bluer" : "pinker"}.`;
  }
  return undefined;
}

export interface Explanation {
  shift: Shift;
  /** Le Chatelier: which reaction is favoured, and why. */
  principle: string;
  kc: string;
  concentrations: string;
  rates: string;
  colour?: string;
}

/** Everything a change does, from the state just before it to the state just after. */
export function describeChange(r: ReactionData, change: Change, before: EqState, after: EqState): Explanation {
  const final = equilibrium(r, after.n, after.V, after.T);
  const settled = wasSettled(r, before);
  const shift = settled ? shiftAfter(r, change) : fasterAfter(r, after, final);
  return {
    shift,
    principle: settled ? principle(r, change, shift) : NOT_SETTLED,
    kc: settled ? kcSentence(r, change, before, after, shift) : kcBefore(r, change, before, after, shift),
    concentrations: concentrationSentence(r, change, before, after, final, shift, settled),
    rates: rateSentence(r, change, before, after, final, shift, settled),
    colour: colourSentence(r, before, after, final, settled),
  };
}

/** The readout under Q_c and K_c. */
export function verdict(q: number, k: number, settled: boolean): string {
  if (!Number.isFinite(q)) return "Nothing can react yet: add a reactant or a product.";
  if (settled) return "Q_c = K_c: at equilibrium. The forward and reverse rates are equal, so the concentrations stay constant.";
  return q < k ? "Q_c < K_c: the forward reaction is faster until Q_c = K_c." : "Q_c > K_c: the reverse reaction is faster until Q_c = K_c.";
}
