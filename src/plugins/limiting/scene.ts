// The picture's moving parts, as a pure function of time: where each drawn
// particle (or rowing part) is, before, during and after the reaction.
//
// Before: the reactants sit in the left half, grouped by kind. React: one set
// at a time (as many of each as the equation says) moves to the middle, becomes
// the products, and those move to their places in the right half. What is left
// over stays where it was, and is outlined.
//
// On a phone the reactants are over the products instead of beside them.

import { Drawn, Reaction, SPECIES } from "./limiting";

export const PIC_W = 1000;
export const PIC_H = 560;

/** The two halves of the container. */
export const LEFT = { x: 50, y: 66, w: 420, h: 440 };
export const RIGHT = { x: 530, y: 66, w: 420, h: 440 };
export const MEET = { x: 500, y: 300 };

/** Seconds between sets starting, and for each move. */
export const GAP = 0.42;
export const MOVE = 0.6;

export interface Atom {
  el: string;
  dx: number;
  dy: number;
}

/** Each atom's radius, scene units. */
export const RADIUS: Record<string, number> = { H: 9, C: 13, N: 13, O: 13, Cl: 16, Na: 15, Mg: 15, Zn: 15, Ag: 17 };

/** How each particle is drawn: its atoms, placed about its middle. */
export const SHAPES: Record<string, Atom[]> = {
  H2: [
    { el: "H", dx: -8, dy: 0 },
    { el: "H", dx: 8, dy: 0 },
  ],
  O2: [
    { el: "O", dx: -11, dy: 0 },
    { el: "O", dx: 11, dy: 0 },
  ],
  N2: [
    { el: "N", dx: -11, dy: 0 },
    { el: "N", dx: 11, dy: 0 },
  ],
  Cl2: [
    { el: "Cl", dx: -13, dy: 0 },
    { el: "Cl", dx: 13, dy: 0 },
  ],
  H2O: [
    { el: "H", dx: -14, dy: 9 },
    { el: "H", dx: 14, dy: 9 },
    { el: "O", dx: 0, dy: 0 },
  ],
  NH3: [
    { el: "H", dx: 0, dy: -16 },
    { el: "H", dx: -15, dy: 8 },
    { el: "H", dx: 15, dy: 8 },
    { el: "N", dx: 0, dy: 0 },
  ],
  CH4: [
    { el: "H", dx: -14, dy: -11 },
    { el: "H", dx: 14, dy: -11 },
    { el: "H", dx: -14, dy: 11 },
    { el: "H", dx: 14, dy: 11 },
    { el: "C", dx: 0, dy: 0 },
  ],
  CO2: [
    { el: "O", dx: -23, dy: 0 },
    { el: "O", dx: 23, dy: 0 },
    { el: "C", dx: 0, dy: 0 },
  ],
  HCl: [
    { el: "H", dx: -16, dy: 0 },
    { el: "Cl", dx: 5, dy: 0 },
  ],
  Mg: [{ el: "Mg", dx: 0, dy: 0 }],
  Zn: [{ el: "Zn", dx: 0, dy: 0 }],
  Na: [{ el: "Na", dx: 0, dy: 0 }],
  MgCl2: [
    { el: "Cl", dx: -29, dy: 0 },
    { el: "Cl", dx: 29, dy: 0 },
    { el: "Mg", dx: 0, dy: 0 },
  ],
  ZnCl2: [
    { el: "Cl", dx: -29, dy: 0 },
    { el: "Cl", dx: 29, dy: 0 },
    { el: "Zn", dx: 0, dy: 0 },
  ],
  NaCl: [
    { el: "Na", dx: -15, dy: 0 },
    { el: "Cl", dx: 16, dy: 0 },
  ],
  AgCl: [
    { el: "Ag", dx: -16, dy: 0 },
    { el: "Cl", dx: 17, dy: 0 },
  ],
  AgNO3: [
    { el: "Ag", dx: -36, dy: 0 },
    { el: "O", dx: 6, dy: -21 },
    { el: "O", dx: 24, dy: 11 },
    { el: "O", dx: -12, dy: 11 },
    { el: "N", dx: 6, dy: 0 },
  ],
  NaNO3: [
    { el: "Na", dx: -34, dy: 0 },
    { el: "O", dx: 6, dy: -21 },
    { el: "O", dx: 24, dy: 11 },
    { el: "O", dx: -12, dy: 11 },
    { el: "N", dx: 6, dy: 0 },
  ],
};

/** The rowing parts' sizes, scene units. */
const PART_SIZE: Record<string, { w: number; h: number }> = {
  boat: { w: 128, h: 30 },
  rower: { w: 30, h: 48 },
  oar: { w: 22, h: 74 },
  crew: { w: 190, h: 92 },
};

/** The room one particle (or part) takes in its group, before any shrinking. */
export function cellSize(species: string): { w: number; h: number } {
  if (SPECIES[species].part) {
    const s = PART_SIZE[species];
    return { w: s.w + 14, h: s.h + 14 };
  }
  const atoms = SHAPES[species];
  let w = 0;
  let h = 0;
  for (const a of atoms) {
    w = Math.max(w, Math.abs(a.dx) + RADIUS[a.el]);
    h = Math.max(h, Math.abs(a.dy) + RADIUS[a.el]);
  }
  return { w: 2 * w + 16, h: 2 * h + 16 };
}

// ---------- the phone's scene ----------

export const SMALL_SCENE_W = 480;

/** Its particles' shapes: H stands a little further out, so that the atom in the middle leaves its letter clear. */
export const SMALL_SHAPES: Record<string, Atom[]> = {
  ...SHAPES,
  H2O: [
    { el: "H", dx: -17, dy: 12 },
    { el: "H", dx: 17, dy: 12 },
    { el: "O", dx: 0, dy: 0 },
  ],
  NH3: [
    { el: "H", dx: 0, dy: -20 },
    { el: "H", dx: -18, dy: 11 },
    { el: "H", dx: 18, dy: 11 },
    { el: "N", dx: 0, dy: 0 },
  ],
  CH4: [
    { el: "H", dx: -17, dy: -14 },
    { el: "H", dx: 17, dy: -14 },
    { el: "H", dx: -17, dy: 14 },
    { el: "H", dx: 17, dy: 14 },
    { el: "C", dx: 0, dy: 0 },
  ],
  HCl: [
    { el: "H", dx: -17, dy: 0 },
    { el: "Cl", dx: 5, dy: 0 },
  ],
};

/** The room one particle takes on a phone, and where its middle lies from the point it is placed by. */
export function smallCell(species: string): { w: number; h: number; dx: number; dy: number } {
  if (SPECIES[species].part) return { ...cellSize(species), dx: 0, dy: 0 };
  const atoms = SMALL_SHAPES[species];
  const span = (at: (a: Atom) => number) => [Math.min(...atoms.map((a) => at(a) - RADIUS[a.el])), Math.max(...atoms.map((a) => at(a) + RADIUS[a.el]))];
  const [x1, x2] = span((a) => a.dx);
  const [y1, y2] = span((a) => a.dy);
  return { w: x2 - x1 + 10, h: y2 - y1 + 10, dx: (x1 + x2) / 2, dy: (y1 + y2) / 2 };
}

const SMALL_X = 12;
const SMALL_WIDE = 456;
const SMALL_LABEL_H = 28;
/** How far particles shrink when there are the most, and grow when there are few. */
const SMALL_SCALE = { least: 0.9, most: 1.4 };
/** The most drawn of any reactant: of parts, and of particles (drawnFor's limit). */
const MOST = { parts: 12, particles: 14 };

const smallRows = (species: string, count: number, s: number) => Math.max(1, Math.ceil(count / Math.max(1, Math.floor(SMALL_WIDE / (smallCell(species).w * s)))));
const smallHeight = (kinds: string[], counts: number[], s: number) => kinds.reduce((h, k, i) => h + SMALL_LABEL_H + smallRows(k, counts[i], s) * smallCell(k).h * s + 8, 0);

export interface Stage {
  /** The scene's height. */
  h: number;
  /** Where the reactants' and the products' zones start, and how high each is. */
  beforeY: number;
  beforeH: number;
  afterY: number;
  afterH: number;
  meet: Slot;
}

/** The phone's scene for a reaction: room for the most that can ever be drawn, so its height stays as the amounts and the run change. */
export function smallStage(r: Reaction): Stage {
  const rowing = r.id === "rowing";
  const most = rowing ? MOST.parts : MOST.particles;
  const sets = Math.min(...r.reactants.map((t) => Math.floor(most / t.coef)));
  const beforeH = Math.ceil(smallHeight(r.reactants.map((t) => t.species), r.reactants.map(() => most), SMALL_SCALE.least));
  const afterH = Math.ceil(smallHeight(r.products.map((t) => t.species), r.products.map((t) => t.coef * sets), SMALL_SCALE.least));
  const beforeY = 44;
  const meet = { x: SMALL_SCENE_W / 2, y: beforeY + beforeH + 30 };
  // Room for the particles that meet on the arrow, over the products already there.
  const afterY = meet.y + 80;
  return { h: afterY + afterH + (rowing ? 14 : 40), beforeY, beforeH, afterY, afterH, meet };
}

function smallScale(stage: Stage, rk: string[], pk: string[], d: Drawn): number {
  let s = SMALL_SCALE.most;
  while (s > SMALL_SCALE.least && (smallHeight(rk, d.before, s) > stage.beforeH || smallHeight(pk, d.after, s) > stage.afterH)) s = Math.round(s * 20 - 1) / 20;
  return s;
}

function smallGroups(top: number, kinds: string[], counts: number[], scale: number): Layout {
  const groups: Group[] = [];
  let y = top;
  kinds.forEach((species, i) => {
    const c = smallCell(species);
    const cols = Math.max(1, Math.floor(SMALL_WIDE / (c.w * scale)));
    const slots: Slot[] = [];
    for (let k = 0; k < counts[i]; k++) {
      slots.push({ x: SMALL_X + c.w * scale * ((k % cols) + 0.5) - c.dx * scale, y: y + SMALL_LABEL_H + c.h * scale * (Math.floor(k / cols) + 0.5) - c.dy * scale });
    }
    groups.push({ species, labelX: SMALL_X + 2, labelY: y + 14, slots });
    y += SMALL_LABEL_H + smallRows(species, counts[i], scale) * c.h * scale + 8;
  });
  return { groups, scale };
}

export interface Slot {
  x: number;
  y: number;
}

export interface Group {
  species: string;
  /** The group's label: its top-left. */
  labelX: number;
  labelY: number;
  slots: Slot[];
}

export interface Layout {
  groups: Group[];
  /** How much the particles are shrunk to fit. */
  scale: number;
}

const LABEL_H = 26;

/** The groups in a half, one under another, each in rows; shrunk if they don't fit. */
export function layoutGroups(zone: typeof LEFT, kinds: string[], counts: number[]): Layout {
  const natural = (s: number) => {
    let h = 0;
    for (let i = 0; i < kinds.length; i++) {
      const c = cellSize(kinds[i]);
      const cols = Math.max(1, Math.floor(zone.w / (c.w * s)));
      h += LABEL_H + Math.max(1, Math.ceil(counts[i] / cols)) * c.h * s + 10;
    }
    return h;
  };
  // As big as fits: up to 1,8 times for a few particles, down to 0,4 for many.
  let scale = 1.8;
  while (scale > 0.4 && natural(scale) > zone.h) scale -= 0.05;
  const groups: Group[] = [];
  let y = zone.y;
  for (let i = 0; i < kinds.length; i++) {
    const c = cellSize(kinds[i]);
    const cw = c.w * scale;
    const ch = c.h * scale;
    const cols = Math.max(1, Math.floor(zone.w / cw));
    const rows = Math.max(1, Math.ceil(counts[i] / cols));
    const slots: Slot[] = [];
    for (let k = 0; k < counts[i]; k++) {
      const col = k % cols;
      const row = Math.floor(k / cols);
      slots.push({ x: zone.x + cw * (col + 0.5), y: y + LABEL_H + ch * (row + 0.5) });
    }
    groups.push({ species: kinds[i], labelX: zone.x, labelY: y + 16, slots });
    y += LABEL_H + rows * ch + 10;
  }
  return { groups, scale };
}

export interface Bit {
  species: string;
  x: number;
  y: number;
  /** Left over after the reaction (outlined). */
  leftover: boolean;
}

export interface Frame {
  bits: Bit[];
  before: Layout;
  after: Layout;
  /** Sets finished so far. */
  done: number;
  /** A set is meeting in the middle now. */
  meeting: boolean;
  /** The phone's scene, if it is that one. */
  stage?: Stage;
}

/** How long the whole reaction takes, s. */
export function duration(d: Drawn): number {
  return d.sets > 0 ? (d.sets - 1) * GAP + 2 * MOVE : 0;
}

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: Slot, b: Slot, u: number): Slot => ({ x: a.x + (b.x - a.x) * ease(u), y: a.y + (b.y - a.y) * ease(u) });

/** Where everything is, t seconds after React (null: not reacted yet). */
export function frameAt(r: Reaction, d: Drawn, t: number | null, small = false): Frame {
  const rk = r.reactants.map((x) => x.species);
  const pk = r.products.map((x) => x.species);
  const stage = small ? smallStage(r) : undefined;
  // On a phone both are as big as the fuller one allows, so a particle keeps its size.
  const scale = stage ? smallScale(stage, rk, pk, d) : 1;
  const before = stage ? smallGroups(stage.beforeY, rk, d.before, scale) : layoutGroups(LEFT, rk, d.before);
  const after = stage ? smallGroups(stage.afterY, pk, d.after, scale) : layoutGroups(RIGHT, pk, d.after);
  const meet = stage ? stage.meet : MEET;
  const bits: Bit[] = [];
  let meeting = false;
  const reacted = t !== null;
  r.reactants.forEach((term, i) => {
    before.groups[i].slots.forEach((slot, k) => {
      // The first ones are the leftovers; the rest go in sets.
      const set = k < d.left[i] ? -1 : Math.floor((k - d.left[i]) / term.coef);
      if (set < 0 || !reacted) {
        bits.push({ species: term.species, ...slot, leftover: reacted && set < 0 && t! >= duration(d) });
        return;
      }
      const t0 = set * GAP;
      const u = (t! - t0) / MOVE;
      if (u >= 1) return;
      if (u > 0) meeting = true;
      bits.push({ species: term.species, ...lerp(slot, meet, u), leftover: false });
    });
  });
  if (reacted) {
    r.products.forEach((term, j) => {
      after.groups[j].slots.forEach((slot, k) => {
        const set = Math.floor(k / term.coef);
        const t0 = set * GAP + MOVE;
        const u = (t! - t0) / MOVE;
        if (u < 0) return;
        bits.push({ species: term.species, ...lerp(meet, slot, u), leftover: false });
      });
    });
  }
  const done = reacted ? Math.max(0, Math.min(d.sets, Math.floor((t! - 2 * MOVE) / GAP) + 1)) : 0;
  return { bits, before, after, done, meeting, stage };
}
