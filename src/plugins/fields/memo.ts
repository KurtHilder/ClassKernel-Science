// The working a memo would show: each charge's or mass's field at P (or force
// on the chosen body) from Coulomb's law or Newton's law of universal
// gravitation, then the net by vector addition, on a line with a positive
// direction or at right angles with components. Worked with the unrounded
// values, written to three significant figures, with the data sheet's
// constants. Text uses _x for subscripts, as the Sub component shows them.

import type { MemoStep } from "../shared/SimControls";
import { formatFixed, formatNumber, superscript } from "../numbers";
import { Contribution, Planet, PlanetSetup, Scene, Setup, Tab, Vec, bodyName, contributions, gFor, isGiven, isZero, planetById, sceneOf, sum } from "./fields";

/** An answer to three significant figures, keeping the zeros: 0,600, 1,80, 8,00 × 10⁵. */
export function ans(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  let e = Math.floor(Math.log10(a));
  if (Number((a / 10 ** e).toFixed(2)) >= 10) e += 1;
  if (e >= -3 && e < 4) return sign + formatFixed(Number(a.toPrecision(3)), Math.max(0, 2 - e));
  return `${sign}${formatFixed(a / 10 ** e, 2)} × 10${superscript(e)}`;
}

/** A given value as the question writes it, without padding zeros: 0,15, 2 × 10⁻⁶, 5,98 × 10²⁴. */
export function given(v: number): string {
  if (v === 0) return "0";
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  const e = Math.floor(Math.log10(a) + 1e-9);
  if (e >= -3 && e < 4) return sign + formatNumber(Number(a.toPrecision(4)), Math.max(0, 3 - e));
  return `${sign}${formatNumber(Number((a / 10 ** e).toPrecision(4)), 3)} × 10${superscript(e)}`;
}

/** Which way a vector points, in words (x to the right, y up). */
export function direction(v: Vec): string {
  const m = Math.hypot(v.x, v.y);
  if (m === 0) return "";
  if (Math.abs(v.y) <= 1e-9 * m) return v.x > 0 ? "to the right" : "to the left";
  if (Math.abs(v.x) <= 1e-9 * m) return v.y > 0 ? "upwards" : "downwards";
  return `at ${angleText(v)} ${v.y > 0 ? "above" : "below"} the horizontal, to the ${v.x > 0 ? "right" : "left"}`;
}

/** The angle with the horizontal, to one decimal: 71,6°. */
export function angleText(v: Vec): string {
  return `${formatFixed((Math.atan(Math.abs(v.y) / Math.abs(v.x)) * 180) / Math.PI, 1)}°`;
}

const UNITS = { field: { electric: "N·C⁻¹", gravity: "N·kg⁻¹" }, force: "N" };

/** "E", "g" or "F", and its unit. */
function quantity(scene: Scene): { sym: string; unit: string } {
  if (scene.target !== "P") return { sym: "F", unit: UNITS.force };
  return scene.tab === "electric" ? { sym: "E", unit: UNITS.field.electric } : { sym: "g", unit: UNITS.field.gravity };
}

const onAxis = (c: { dx: number; dy: number; r: number }) => Math.abs(c.dx) <= 1e-9 * c.r || Math.abs(c.dy) <= 1e-9 * c.r;

/** r, from the board: along a line, or by Pythagoras. */
function distanceLine(c: Contribution): string {
  if (onAxis(c)) return `r = ${given(c.r)} m`;
  return `r = √(${given(Math.abs(c.dx))}² + ${given(Math.abs(c.dy))}²) = ${ans(c.r)} m`;
}

/** A size with where it points, "0,600 N, to the right". A size of 0 points nowhere, so it is only "0 N". */
const sized = (size: number, unit: string, where: string) => `${ans(size)} ${unit}${size === 0 ? "" : `, ${where}`}`;

/** One body's contribution: r, the law, the substitution, the answer and its direction. */
function contributionStep(scene: Scene, c: Contribution, i: number, one: boolean): MemoStep {
  const { sym, unit } = quantity(scene);
  const name = bodyName(scene, c.source);
  const sub = one ? sym : `${sym}_${i + 1}`;
  const b = scene.bodies[c.source];
  const on = scene.target === "P" ? null : scene.bodies[scene.target];
  const onName = on ? bodyName(scene, scene.target as number) : "";
  const electric = scene.tab === "electric";
  const law = electric ? (on ? `k${sym2(name)}${sym2(onName)}/r²` : `k${sym2(name)}/r²`) : on ? `G${sym2(name)}${sym2(onName)}/r²` : `G${sym2(name)}/r²`;
  const constant = electric ? "(9,0 × 10⁹)" : "(6,7 × 10⁻¹¹)";
  const amounts = `(${given(Math.abs(b.amount))})${on ? `(${given(Math.abs(on.amount))})` : ""}`;
  const r = onAxis(c) ? given(c.r) : ans(c.r);
  const who = the(name);
  const why = on ? (c.towards ? `attraction: towards ${who}` : `repulsion: away from ${who}`) : c.towards ? `towards ${who}` : `away from ${who}`;
  return {
    head: on ? `${sub}: ${who} on ${the(onName)}` : `${sub}: from ${who}`,
    lines: [distanceLine(c), `${sub} = ${law} = ${constant}${amounts}/(${r})²`, `= ${sized(c.magnitude, unit, `${why} (${direction(c.vector)})`)}`],
  };
}

/** A name in a sentence: "the Earth", "the Moon", "Q_1". */
export function the(name: string): string {
  return name === "Earth" || name === "Moon" ? `the ${name}` : name;
}

/** A body's symbol in a formula: Q_1, m_2, or m_{Earth}. */
const sym2 = (name: string) => (name.includes("_") ? name : name === "the object" ? "m" : `m_{${name}}`);

/** The memo for what is on the board. */
export function fieldsMemo(setup: Setup): MemoStep[] {
  if (setup.kind === "planet") return planetMemo(setup);
  const scene = sceneOf(setup);
  const cs = contributions(scene);
  if (!cs.length) return [{ head: "Nothing to add", lines: ["Put another charge or mass on the board."] }];
  const { sym, unit } = quantity(scene);
  const steps = cs.map((c, i) => contributionStep(scene, c, i, cs.length === 1));
  const net = sum(cs);
  const netSym = `${sym}_{net}`;
  if (cs.length === 1) {
    steps.push({ head: "The net", lines: [`${netSym} = ${sym} = ${sized(cs[0].magnitude, unit, direction(cs[0].vector))}`] });
    return steps;
  }
  const names = cs.map((_, i) => `${sym}_${i + 1}`);
  const allX = cs.every((c) => Math.abs(c.vector.y) <= 1e-9 * c.magnitude);
  const allY = cs.every((c) => Math.abs(c.vector.x) <= 1e-9 * c.magnitude);
  const zero = isZero(net, cs);
  if (allX || allY) {
    const along = (v: Vec) => (allX ? v.x : v.y);
    const signed = (x: number) => `(${x >= 0 ? "+" : "−"}${ans(Math.abs(x))})`;
    const total = along(net);
    steps.push({
      head: "The net",
      lines: [
        `Take ${allX ? "right" : "up"} as positive.`,
        `${netSym} = ${names.join(" + ")} = ${cs.map((c) => signed(along(c.vector))).join(" + ")}`,
        zero ? `= 0: the ${scene.target === "P" ? "fields cancel. P is a neutral point" : "forces cancel"}` : `= ${ans(Math.abs(total))} ${unit}, ${direction(net)}`,
      ],
    });
    return steps;
  }
  // At right angles (or at any angle): components, then Pythagoras and tan θ.
  const lines: string[] = ["Take right and up as positive."];
  const biggest = Math.max(...cs.map((c) => c.magnitude));
  const tiny = (v: number) => Math.abs(v) <= 1e-9 * biggest;
  cs.forEach((c, i) => {
    if (onAxis(c) || c.magnitude === 0) return;
    const n = names[i];
    const a = angleText(c.vector);
    lines.push(`${n} is ${direction(c.vector)}: ${sym}_{${i + 1}x} = ${n} cos ${a} = ${ans(c.vector.x)} ${unit}; ${sym}_{${i + 1}y} = ${n} sin ${a} = ${ans(c.vector.y)} ${unit}`);
  });
  const component = (axis: "x" | "y") => {
    const terms = cs.map((c, i) => ({ c, i, v: c.vector[axis] })).filter((t) => !tiny(t.v));
    const total = terms.reduce((t, x) => t + x.v, 0);
    const value = tiny(total) ? 0 : total;
    if (!terms.length) return { value: 0, line: `${sym}_${axis} = 0` };
    if (terms.length === 1) {
      const { c, i, v } = terms[0];
      const label = onAxis(c) ? `${v < 0 ? "−" : ""}${names[i]}` : `${sym}_{${i + 1}${axis}}`;
      return { value, line: `${sym}_${axis} = ${label} = ${ans(value)} ${unit}` };
    }
    const sums = terms.map((t) => `(${t.v >= 0 ? "+" : "−"}${ans(Math.abs(t.v))})`).join(" + ");
    return { value, line: `${sym}_${axis} = ${sums} = ${ans(value)} ${unit}` };
  };
  const x = component("x");
  const y = component("y");
  lines.push(x.line, y.line);
  const nx = x.value;
  const ny = y.value;
  const paren = (t: string) => (t.includes("×") ? `(${t})` : t);
  if (zero) lines.push(`${netSym} = 0: ${scene.target === "P" ? "P is a neutral point" : "the forces cancel"}`);
  else if (nx === 0 || ny === 0) lines.push(`${netSym} = ${ans(Math.hypot(nx, ny))} ${unit}, ${direction({ x: nx, y: ny })}`);
  else {
    lines.push(`${netSym} = √(${sym}_x² + ${sym}_y²) = √((${ans(Math.abs(nx))})² + (${ans(Math.abs(ny))})²) = ${ans(Math.hypot(nx, ny))} ${unit}`);
    lines.push(`tan θ = ${sym}_y/${sym}_x = ${paren(ans(Math.abs(ny)))}/${paren(ans(Math.abs(nx)))}, so θ = ${angleText({ x: nx, y: ny })}`);
    lines.push(`${netSym} = ${ans(Math.hypot(nx, ny))} ${unit}, ${direction({ x: nx, y: ny })}`);
  }
  steps.push({ head: "The net", lines });
  return steps;
}

/** g for an object at this height, as it is written: 9,8 as on the data sheet, or an answer to three figures. */
export function gText(planet: Planet, height: number): string {
  const g = gFor(planet, height);
  return isGiven(planet, height) ? given(g) : ans(g);
}

/** g where the object is, its weight, and its mass, which doesn't change. */
export function planetMemo(s: PlanetSetup): MemoStep[] {
  const planet = planetById(s.planet);
  const R = planet.radius;
  const r = R + s.height;
  const g = gFor(planet, s.height);
  const w = s.mass * g;
  // On the Earth's surface g is the data sheet's, so it is given, not worked out.
  const fromSheet = isGiven(planet, s.height);
  const steps: MemoStep[] = [
    {
      head: `g ${s.height === 0 ? "at the surface" : "there"}`,
      lines: fromSheet ? [
        `g = ${gText(planet, 0)} m·s⁻² (N·kg⁻¹), from the data sheet, towards the centre of the Earth`,
      ] : [
        s.height === 0 ? `r = R = ${given(R)} m` : `r = R + h = ${given(R)} + ${given(s.height)} = ${ans(r)} m`,
        `g = GM/r² = (6,7 × 10⁻¹¹)(${given(planet.mass)})/(${s.height === 0 ? given(R) : ans(r)})²`,
        `= ${ans(g)} m·s⁻² (N·kg⁻¹), towards the centre of ${the(planet.name)}`,
      ],
    },
    {
      head: "The weight",
      lines: [`w = mg = (${given(s.mass)})(${gText(planet, s.height)})`, `= ${ans(w)} N, towards the centre of ${the(planet.name)} (downwards)`],
    },
  ];
  if (s.height > 0) {
    const ratio = r / R;
    steps.push({
      head: "Further out",
      lines: [`r = ${ans(ratio)}R: g is 1/${ans(ratio * ratio)} of g at the surface${planet.id === "earth" ? "" : ` (${gText(planet, 0)} m·s⁻²)`}, by the inverse-square law.`],
    });
  }
  const earth = planetById("earth");
  if (planet.id !== "earth" || s.height > 0) {
    const gE = gFor(earth, 0);
    steps.push({
      head: "Compared with the Earth",
      lines: [
        `On the Earth's surface, w = (${given(s.mass)})(${gText(earth, 0)}) = ${ans(s.mass * gE)} N.`,
        `${s.height === 0 ? `On the surface of ${the(planet.name)}` : "Here"} it weighs ${ans(g / gE)} times as much as on the Earth.`,
      ],
    });
  }
  steps.push({
    head: "The mass",
    lines: [`m = ${given(s.mass)} kg, here, on the Earth or anywhere: mass is the amount of matter in the object; its weight is the gravitational force on it, which changes from place to place.`],
  });
  return steps;
}

/** The constants and rounding, under the memo. */
export function constantsNote(tab: Tab): string {
  return tab === "electric"
    ? "k = 9,0 × 10⁹ N·m²·C⁻², from the data sheet. Worked with unrounded values; answers to three significant figures. Charges are substituted without their signs: the direction comes from attraction or repulsion."
    : "G = 6,7 × 10⁻¹¹ N·m²·kg⁻², from the data sheet. Worked with unrounded values; answers to three significant figures.";
}
