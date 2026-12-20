// The picture's moving parts, as a pure function of time: where each drawn
// particle (or rowing part) is, before, during and after the reaction.
//
// Before: the reactants sit in the left half, grouped by kind. React: one set
// at a time (as many of each as the equation says) moves to the middle, becomes
// the products, and those move to their places in the right half. What is left
// over stays where it was, and is outlined.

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
}

/** How long the whole reaction takes, s. */
export function duration(d: Drawn): number {
  return d.sets > 0 ? (d.sets - 1) * GAP + 2 * MOVE : 0;
}

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: Slot, b: Slot, u: number): Slot => ({ x: a.x + (b.x - a.x) * ease(u), y: a.y + (b.y - a.y) * ease(u) });

/** Where everything is, t seconds after React (null: not reacted yet). */
export function frameAt(r: Reaction, d: Drawn, t: number | null): Frame {
  const rk = r.reactants.map((x) => x.species);
  const pk = r.products.map((x) => x.species);
  const before = layoutGroups(LEFT, rk, d.before);
  const after = layoutGroups(RIGHT, pk, d.after);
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
      bits.push({ species: term.species, ...lerp(slot, MEET, u), leftover: false });
    });
  });
  if (reacted) {
    r.products.forEach((term, j) => {
      after.groups[j].slots.forEach((slot, k) => {
        const set = Math.floor(k / term.coef);
        const t0 = set * GAP + MOVE;
        const u = (t! - t0) / MOVE;
        if (u < 0) return;
        bits.push({ species: term.species, ...lerp(MEET, slot, u), leftover: false });
      });
    });
  }
  const done = reacted ? Math.max(0, Math.min(d.sets, Math.floor((t! - 2 * MOVE) / GAP) + 1)) : 0;
  return { bits, before, after, done, meeting };
}
