// Free-body diagrams: the forces on up to three objects, drawn the way the
// papers draw them. Each object is a dot; every force is an arrow pointing
// away from it, drawn to one scale and labelled with the data-sheet symbols
// (Fg, FN, Ff, T, F) or in words. A force at an angle can show its
// components as dashed arrows, as the IEB expects when they are drawn beside
// the force itself.
//
// This file holds the model and the arithmetic; drawing.ts paints it.

import { formatNumber } from "../numbers";

export type ForceKind = "weight" | "normal" | "friction" | "tension" | "applied" | "other";
export type LabelStyle = "symbols" | "words";

export interface Force {
  kind: ForceKind;
  /** The label in symbols, subscripts written F_g. Empty means the kind's own symbol. */
  label: string;
  /** Newtons. */
  size: number;
  /** Degrees anticlockwise from the right: 0 right, 90 up, 180 left, 270 down. */
  angle: number;
  /** Draw its horizontal and vertical components as dashed arrows (a force at an angle only). */
  components: boolean;
}

export interface Body {
  name: string;
  forces: Force[];
}

export interface FreeBodySettings {
  bodies: Body[];
  labels: LabelStyle;
  /** Write each force's size beside its label (the memo), or leave it out (the question). */
  values: boolean;
  /** One scale for every object, so their forces compare; otherwise each diagram fills its box. */
  oneScale: boolean;
  /** Each force kind in its own colour; off, everything is black, as on a paper. */
  colour: boolean;
  title: string;
  /** The width of one object's diagram on the page. */
  panelMm: number;
}

export const MAX_BODIES = 3;
export const MAX_FORCES = 8;

export const KINDS: Array<{ kind: ForceKind; name: string; symbol: string; word: string; colour: string }> = [
  { kind: "weight", name: "Weight", symbol: "F_g", word: "weight", colour: "#1565c0" },
  { kind: "normal", name: "Normal force", symbol: "F_N", word: "normal force", colour: "#2e7d32" },
  { kind: "friction", name: "Friction", symbol: "F_f", word: "friction", colour: "#c62828" },
  { kind: "tension", name: "Tension", symbol: "T", word: "tension", colour: "#e65100" },
  { kind: "applied", name: "Applied force", symbol: "F", word: "applied force", colour: "#6a1b9a" },
  { kind: "other", name: "Other", symbol: "F", word: "force", colour: "#455a64" },
];

export const kindInfo = (kind: ForceKind) => KINDS.find((k) => k.kind === kind) ?? KINDS[KINDS.length - 1];

/**
 * The direction menu: the four axes, and the four slants for a force at an
 * angle (which then takes its angle to the horizontal), as a teacher
 * describes a force rather than as an angle from the x-axis.
 */
export type Heading = "up" | "down" | "right" | "left" | "up-right" | "up-left" | "down-right" | "down-left";

export const HEADINGS: Array<{ heading: Heading; name: string }> = [
  { heading: "up", name: "Up" },
  { heading: "down", name: "Down" },
  { heading: "right", name: "Right" },
  { heading: "left", name: "Left" },
  { heading: "up-right", name: "Up and right" },
  { heading: "up-left", name: "Up and left" },
  { heading: "down-right", name: "Down and right" },
  { heading: "down-left", name: "Down and left" },
];

export const isSlanted = (h: Heading) => h.includes("-");

/** A force's angle as a heading, and (for a slant) its angle to the horizontal. */
export function headingOf(deg: number): { heading: Heading; tilt: number } {
  const a = normaliseAngle(deg);
  if (isAxial(a)) {
    const axis = (Math.round(a / 90) % 4) as 0 | 1 | 2 | 3;
    return { heading: (["right", "up", "left", "down"] as const)[axis], tilt: 0 };
  }
  if (a < 90) return { heading: "up-right", tilt: a };
  if (a < 180) return { heading: "up-left", tilt: 180 - a };
  if (a < 270) return { heading: "down-left", tilt: a - 180 };
  return { heading: "down-right", tilt: 360 - a };
}

/** The angle (anticlockwise from the right) for a heading, at `tilt` degrees to the horizontal for a slant. */
export function angleFrom(heading: Heading, tilt: number): number {
  switch (heading) {
    case "right":
      return 0;
    case "up":
      return 90;
    case "left":
      return 180;
    case "down":
      return 270;
    case "up-right":
      return tilt;
    case "up-left":
      return 180 - tilt;
    case "down-left":
      return 180 + tilt;
    case "down-right":
      return normaliseAngle(360 - tilt);
  }
}

/** An angle in [0, 360). */
export const normaliseAngle = (deg: number) => ((deg % 360) + 360) % 360;

/** True for a force along one of the axes, which has no components to show. */
export const isAxial = (deg: number) => {
  const a = normaliseAngle(deg);
  return Math.abs(a - Math.round(a / 90) * 90) < 1e-6;
};

/** The acute angle a force makes with the horizontal, in degrees. */
export function angleToHorizontal(deg: number): number {
  const a = normaliseAngle(deg) % 180;
  return a > 90 ? 180 - a : a;
}

/** A unit vector along the force, y up. */
export function direction(deg: number): { x: number; y: number } {
  const r = (deg * Math.PI) / 180;
  const x = Math.cos(r);
  const y = Math.sin(r);
  // Clean up the 6e-17s, so "up" is exactly up.
  return { x: Math.abs(x) < 1e-12 ? 0 : x, y: Math.abs(y) < 1e-12 ? 0 : y };
}

/** A size as the memo writes it: up to two decimals, a decimal comma, spaces between thousands. */
export const newtons = (n: number) => `${formatNumber(Math.abs(n), 2)} N`;

/** A tidy angle for a label: 30°, 37,5°. */
const degrees = (n: number) => `${formatNumber(n, 1)}°`;

/** The force's label: its symbol or its name in words, with its size for the memo. */
export function forceLabel(f: Force, labels: LabelStyle, values: boolean): string {
  const info = kindInfo(f.kind);
  const symbol = f.label.trim() || info.symbol;
  const name = labels === "words" && f.kind !== "other" ? info.word : symbol;
  return values ? `${name} = ${newtons(f.size)}` : name;
}

/** One arrow on a diagram: a force, or a dashed component of one. */
export interface FbdArrow {
  key: string;
  /** Unit direction, y up. */
  dir: { x: number; y: number };
  size: number;
  label: string;
  colour: string;
  dashed: boolean;
  /**
   * For a component, the force it belongs to and which one it is: drawn as
   * the two short sides of a right-angled triangle with the force as its
   * long side, so the vertical one never hides behind a force along the axis.
   */
  component?: { of: string; axis: "x" | "y" };
}

/**
 * The arrows of one object's diagram, forces first, then the dashed
 * components of any force at an angle that asks for them. Forces of no size
 * are left out.
 */
export function diagramArrows(body: Body, labels: LabelStyle, values: boolean): FbdArrow[] {
  const out: FbdArrow[] = [];
  body.forces.forEach((f, i) => {
    if (!(f.size > 1e-9)) return;
    const info = kindInfo(f.kind);
    out.push({ key: `f${i}`, dir: direction(f.angle), size: f.size, label: forceLabel(f, labels, values), colour: info.colour, dashed: false });
  });
  body.forces.forEach((f, i) => {
    if (!(f.size > 1e-9) || !f.components || isAxial(f.angle)) return;
    const info = kindInfo(f.kind);
    const d = direction(f.angle);
    const symbol = f.label.trim() || info.symbol;
    const alpha = angleToHorizontal(f.angle);
    const h = Math.abs(f.size * d.x);
    const v = Math.abs(f.size * d.y);
    const words = labels === "words";
    const hLabel = words ? "horizontal component" : `${symbol} cos ${degrees(alpha)}`;
    const vLabel = words ? "vertical component" : `${symbol} sin ${degrees(alpha)}`;
    out.push({ key: `f${i}x`, dir: { x: Math.sign(d.x), y: 0 }, size: h, label: values ? `${hLabel} = ${newtons(h)}` : hLabel, colour: info.colour, dashed: true, component: { of: `f${i}`, axis: "x" } });
    out.push({ key: `f${i}y`, dir: { x: 0, y: Math.sign(d.y) }, size: v, label: values ? `${vLabel} = ${newtons(v)}` : vLabel, colour: info.colour, dashed: true, component: { of: `f${i}`, axis: "y" } });
  });
  return out;
}

/** The longest arrow a diagram may have, in scene units; the rest are drawn in proportion. */
export const LONGEST_ARROW = 120;
/** The shortest an arrow is drawn, so a small force still shows its head. */
export const SHORTEST_ARROW = 16;

/**
 * Newtons per scene unit for each object's diagram: one scale for all of
 * them (the longest force anywhere is drawn LONGEST_ARROW long), or each
 * scaled on its own.
 */
export function scalesFor(bodies: Body[], oneScale: boolean): number[] {
  const longest = (b: Body) => Math.max(1e-9, ...b.forces.filter((f) => f.size > 0).map((f) => f.size));
  if (oneScale) {
    const all = Math.max(...bodies.map(longest));
    return bodies.map(() => all / LONGEST_ARROW);
  }
  return bodies.map((b) => longest(b) / LONGEST_ARROW);
}

/** How long a force of `size` newtons is drawn, at `perUnit` newtons per scene unit. */
export const arrowLength = (size: number, perUnit: number) => Math.max(SHORTEST_ARROW, size / perUnit);

/** The resultant of an object's forces. */
export function netForce(body: Body): { x: number; y: number; size: number } {
  let x = 0;
  let y = 0;
  for (const f of body.forces) {
    if (!(f.size > 0)) continue;
    const d = direction(f.angle);
    x += f.size * d.x;
    y += f.size * d.y;
  }
  // Rounding in the presets' numbers shouldn't read as a net force.
  if (Math.abs(x) < 1e-6) x = 0;
  if (Math.abs(y) < 1e-6) y = 0;
  return { x, y, size: Math.hypot(x, y) };
}

/** The net force in words, as a check before the diagram goes into a memo. */
export function describeNet(body: Body): string {
  const n = netForce(body);
  if (n.size < 0.005) return `${body.name || "Object"}: the forces balance (F_{net} = 0).`;
  const parts: string[] = [];
  if (Math.abs(n.x) >= 0.005) parts.push(`${newtons(n.x)} ${n.x > 0 ? "right" : "left"}`);
  if (Math.abs(n.y) >= 0.005) parts.push(`${newtons(n.y)} ${n.y > 0 ? "up" : "down"}`);
  const sum = parts.length === 2 ? `${parts.join(" and ")} (${newtons(n.size)} in all)` : parts[0];
  return `${body.name || "Object"}: F_{net} = ${sum}.`;
}

// ---------- scene ----------

/** One object's box, in scene units. */
export const PANEL_W = 380;
export const PANEL_H = 340;
/** The strip the sheet's title takes across the top, when there is one. */
export const TITLE_H = 46;

export function sceneSize(s: FreeBodySettings): { w: number; h: number } {
  const n = Math.max(1, s.bodies.length);
  return { w: n * PANEL_W, h: PANEL_H + (s.title.trim() ? TITLE_H : 0) };
}

export function fileNameFor(s: FreeBodySettings): string {
  const base = s.title.trim() || (s.bodies.length === 1 ? s.bodies[0].name.trim() : "") || "free-body diagrams";
  const slug = base
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  return `${slug || "free-body-diagrams"}${s.values ? "" : "-question"}.png`;
}

// ---------- ready-made set-ups ----------

const G = 9.8;
const round2 = (n: number) => Math.round(n * 100) / 100;
const force = (kind: ForceKind, size: number, angle: number, extra: Partial<Force> = {}): Force => ({
  kind,
  label: "",
  size: round2(size),
  angle,
  components: false,
  ...extra,
});

export interface Preset {
  id: string;
  name: string;
  /** What the set-up is, worked out with g = 9,8 m·s⁻², for the note under the menu. */
  about: string;
  bodies: Body[];
}

/** The lift: 1 200 kg, accelerating upwards at 1,2 m·s⁻². T = m(g + a). */
const lift = (): Preset => {
  const m = 1200;
  const a = 1.2;
  return {
    id: "lift",
    name: "A lift",
    about: "A 1 200 kg lift accelerating upwards at 1,2 m·s⁻²: T = m(g + a) = 13 200 N.",
    bodies: [{ name: "The lift", forces: [force("weight", m * G, 270), force("tension", m * (G + a), 90)] }],
  };
};

/** A 10 kg box pulled by 50 N at 30° above the horizontal, μk = 0,2. */
const pulledBox = (): Preset => {
  const m = 10;
  const F = 50;
  const theta = 30;
  const mu = 0.2;
  const normal = m * G - F * Math.sin((theta * Math.PI) / 180);
  return {
    id: "pulled-box",
    name: "A box pulled at an angle",
    about: "A 10 kg box pulled along a rough floor by 50 N at 30° to the horizontal, μₖ = 0,2: F_N = mg − F sin 30° = 73 N, F_f = μₖF_N = 14,6 N.",
    bodies: [
      {
        name: "The box",
        forces: [
          force("weight", m * G, 270),
          force("normal", normal, 90),
          force("friction", mu * normal, 180),
          force("applied", F, theta, { components: true }),
        ],
      },
    ],
  };
};

/** A 4 kg block on a rough table joined over a pulley to a hanging 2 kg mass, μk = 0,2. */
const hangingMass = (): Preset => {
  const m1 = 4;
  const m2 = 2;
  const mu = 0.2;
  const a = (m2 * G - mu * m1 * G) / (m1 + m2);
  const T = m2 * (G - a);
  return {
    id: "hanging-mass",
    name: "A hanging mass over a pulley",
    about: "A 4 kg block on a rough table (μₖ = 0,2) joined over a pulley to a hanging 2 kg mass: a = 1,96 m·s⁻², T = 15,68 N.",
    bodies: [
      { name: "The 4 kg block", forces: [force("weight", m1 * G, 270), force("normal", m1 * G, 90), force("tension", T, 0), force("friction", mu * m1 * G, 180)] },
      { name: "The 2 kg mass", forces: [force("weight", m2 * G, 270), force("tension", T, 90)] },
    ],
  };
};

/** Two blocks on a rough floor joined by a string, the front one pulled by 40 N, μk = 0,25. */
const twoBlocks = (): Preset => {
  const m1 = 3;
  const m2 = 5;
  const F = 40;
  const mu = 0.25;
  const a = (F - mu * (m1 + m2) * G) / (m1 + m2);
  const T = m1 * a + mu * m1 * G;
  return {
    id: "two-blocks",
    name: "Two blocks joined by a string",
    about: "A 3 kg and a 5 kg block on a rough floor (μₖ = 0,25) joined by a string, the 5 kg block pulled by 40 N: a = 2,55 m·s⁻², T = 15 N.",
    bodies: [
      { name: "The 3 kg block", forces: [force("weight", m1 * G, 270), force("normal", m1 * G, 90), force("tension", T, 0), force("friction", mu * m1 * G, 180)] },
      {
        name: "The 5 kg block",
        forces: [force("weight", m2 * G, 270), force("normal", m2 * G, 90), force("applied", F, 0), force("tension", T, 180), force("friction", mu * m2 * G, 180)],
      },
    ],
  };
};

export const PRESETS: Preset[] = [lift(), pulledBox(), hangingMass(), twoBlocks()];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);

/** A deep copy of a set-up's objects, so editing them never changes the preset. */
export const cloneBodies = (bodies: Body[]): Body[] => bodies.map((b) => ({ name: b.name, forces: b.forces.map((f) => ({ ...f })) }));

export const DEFAULT_PRESET = "pulled-box";

export const DEFAULT_SETTINGS: FreeBodySettings = {
  bodies: cloneBodies(presetById(DEFAULT_PRESET)!.bodies),
  labels: "symbols",
  values: false,
  oneScale: true,
  colour: false,
  title: "",
  panelMm: 65,
};

/** A new object: just its weight, to start from. */
export const newBody = (n: number): Body => ({ name: `Object ${n}`, forces: [force("weight", 20, 270)] });

/** A new force on an object: one it doesn't have yet, in the direction that force usually takes. */
export function newForce(body: Body): Force {
  const has = new Set(body.forces.map((f) => f.kind));
  const weight = body.forces.find((f) => f.kind === "weight")?.size ?? 20;
  if (!has.has("normal")) return force("normal", weight, 90);
  if (!has.has("applied")) return force("applied", weight / 2, 0);
  if (!has.has("friction")) return force("friction", weight / 5, 180);
  if (!has.has("tension")) return force("tension", weight / 2, 0);
  return force("other", weight / 2, 0);
}
