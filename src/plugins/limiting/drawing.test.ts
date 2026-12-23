import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { drawScene } from "./drawing";
import { Drawn, Mode, REACTIONS, ROWING, Reaction, SPECIES, drawnFor, drawnParticles, react } from "./limiting";
import { Frame, SMALL_SCENE_W, duration, frameAt } from "./scene";

interface Case {
  r: Reaction;
  mode: Mode;
  amounts: number[];
}

const drawn = ({ r, mode, amounts }: Case) => {
  const whole = mode === "particles";
  const o = react(r, amounts, whole);
  return { o, d: whole ? drawnParticles(amounts, o) : drawnFor(r, o) };
};

/** The picture t seconds after React (null: before it), on a phone or on a laptop. */
function scene(c: Case, t: number | null, small: boolean, question = false) {
  const { o, d } = drawn(c);
  const frame = frameAt(c.r, d, t, small);
  const draw = (ctx: CanvasRenderingContext2D) => drawScene(ctx, c.r, d, frame, o, c.mode, t !== null, { screen: true, question, clock: 0 });
  return { d, frame, draw };
}

/** Where a case can be: before React, half way through, and at the end. */
const times = (c: Case) => [null, duration(drawn(c).d) / 2, duration(drawn(c).d)];

type Box = [number, number, number, number];
interface Shape {
  /** The place of this shape in the order things are painted. */
  at: number;
  fill: string;
  box: Box;
}

/** What is painted: every filled shape, every dashed outline and every letter, in order. */
function painted(draw: (ctx: CanvasRenderingContext2D) => void) {
  const fills: Shape[] = [];
  const dashed: Shape[] = [];
  const letters: Array<{ at: number; words: string }> = [];
  let points: Array<[number, number]> = [];
  let dash = false;
  let outline = false;
  let at = 0;
  // Where an oar has been moved and turned to.
  let turn = { x: 0, y: 0, a: 0 };
  const kept: Array<{ dash: boolean; turn: typeof turn }> = [];
  const to = (x: number, y: number): [number, number] => [turn.x + x * Math.cos(turn.a) - y * Math.sin(turn.a), turn.y + x * Math.sin(turn.a) + y * Math.cos(turn.a)];
  const state: Record<string | symbol, unknown> = { fillStyle: "" };
  const box = (): Box => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
  Object.assign(state, {
    save: () => kept.push({ dash, turn }),
    restore: () => ({ dash, turn } = kept.pop()!),
    translate: (x: number, y: number) => (turn = { x: to(x, y)[0], y: to(x, y)[1], a: turn.a }),
    rotate: (a: number) => (turn = { ...turn, a: turn.a + a }),
    setLineDash: (d: number[]) => (dash = d.length > 0),
    beginPath: () => ((points = []), (outline = false)),
    moveTo: (x: number, y: number) => points.push(to(x, y)),
    lineTo: (x: number, y: number) => points.push(to(x, y)),
    quadraticCurveTo: (_a: number, _b: number, x: number, y: number) => points.push(to(x, y)),
    arc: (x: number, y: number, r: number) => points.push(to(x - r, y - r), to(x + r, y + r)),
    roundRect: (x: number, y: number, w: number, h: number) => ((outline = true), points.push(to(x, y), to(x + w, y), to(x, y + h), to(x + w, y + h))),
    fill: () => fills.push({ at: at++, fill: String(state.fillStyle), box: box() }),
    // The dashed line across is not an outline.
    stroke: () => dash && outline && dashed.push({ at: at++, fill: "", box: box() }),
    fillText: (words: string) => letters.push({ at: at++, words }),
    measureText: (s: string) => ({ width: s.length * 9 }),
  });
  draw(new Proxy(state, { get: (s, key) => (key in s ? s[key] : () => undefined) }) as unknown as CanvasRenderingContext2D);
  return { fills, dashed, letters };
}

/** The colours of the atoms and of the rowing parts. */
const ATOMS: Record<string, string> = { H: "#ffffff", C: "#455a64", N: "#3f6fd8", O: "#e53935", Cl: "#43a047", Na: "#8e44ad", Mg: "#9ccc65", Zn: "#78909c", Ag: "#cfd8dc" };
const PARTS = { head: "#ffcc80", body: "#3949ab", blade: "#fbc02d", hull: "#f4f1ec" };

/** How many of each colour must be painted, by the chemistry: so many particles of each, of so many atoms each. */
function due(r: Reaction, reactants: number[], products: number[]): Record<string, number> {
  const count: Record<string, number> = {};
  const add = (colour: string, n: number) => n && (count[colour] = (count[colour] ?? 0) + n);
  [...r.reactants.map((t, i) => [t.species, reactants[i]] as const), ...r.products.map((t, j) => [t.species, products[j]] as const)].forEach(([species, n]) => {
    for (const [el, atoms] of Object.entries(SPECIES[species].atoms)) add(ATOMS[el], atoms * n);
    if (species === "boat") add(PARTS.hull, n);
    if (species === "oar") add(PARTS.blade, n);
    if (species === "rower") (add(PARTS.head, n), add(PARTS.body, n));
    if (species === "crew") (add(PARTS.hull, n), add(PARTS.head, 2 * n), add(PARTS.body, 2 * n), add(PARTS.blade, 4 * n));
  });
  return count;
}

const COLOURS = new Set([...Object.values(ATOMS), ...Object.values(PARTS)]);
const tally = (shapes: Shape[]) => {
  const count: Record<string, number> = {};
  for (const s of shapes) if (COLOURS.has(s.fill)) count[s.fill] = (count[s.fill] ?? 0) + 1;
  return count;
};

const over = (a: Box, b: Box, by = 0) => a[0] < b[2] - by && b[0] < a[2] - by && a[1] < b[3] - by && b[1] < a[3] - by;
const boxOf = ({ corners }: Label): Box => [corners[0][0], corners[0][1], corners[2][0], corners[2][1]];
/** The letters that stand in an atom, and the other words. */
function split(labels: Label[], shapes: Shape[]) {
  const atoms = shapes.filter((s) => Object.values(ATOMS).includes(s.fill));
  const inAtom = (l: Label) => {
    const [x1, y1, x2, y2] = boxOf(l);
    return l.words in ATOMS && atoms.some(({ box: [a, b, c, d] }) => Math.abs((x1 + x2 - a - c) / 2) < 1 && Math.abs((y1 + y2 - b - d) / 2) < (d - b) / 4);
  };
  return { letters: labels.filter(inAtom), words: labels.filter((l) => !inAtom(l)) };
}

/** A formula's little figures. */
const subscript = (l: Label) => l.size === 12 && /^\d+$/.test(l.words);

/** The room each particle of a resting picture takes: its atoms' circles (or its part's painted box) together. */
function particles(c: Case, frame: Frame, shapes: Shape[]): Box[] {
  const painted = shapes.filter((s) => COLOURS.has(s.fill));
  let next = 0;
  return frame.bits.map((b) => {
    const n = Object.values(due(c.r, c.r.reactants.map((t) => +(t.species === b.species)), c.r.products.map((t) => +(t.species === b.species)))).reduce((x, y) => x + y, 0);
    const own = painted.slice(next, (next += n));
    return [Math.min(...own.map((s) => s.box[0])), Math.min(...own.map((s) => s.box[1])), Math.max(...own.map((s) => s.box[2])), Math.max(...own.map((s) => s.box[3]))];
  });
}

/** Everything of the laptop's picture on the phone's, the same number of each; and at rest, apart, inside and readable. */
function check(c: Case, question = false) {
  const what = `${c.r.id} ${c.mode} ${c.amounts.join()}`;
  const { d } = drawn(c);
  for (const t of times(c)) {
    const small = scene(c, t, true, question);
    const wide = scene(c, t, false, question);
    const [phone, laptop] = [painted(small.draw), painted(wide.draw)];
    const { h, beforeY, beforeH, afterY, afterH } = small.frame.stage!;
    expect({ what, t, painted: tally(phone.fills) }).toEqual({ what, t, painted: tally(laptop.fills) });
    expect({ what, t, dashed: phone.dashed.length }).toEqual({ what, t, dashed: laptop.dashed.length });
    expect(small.frame.bits.map((b) => [b.species, b.leftover])).toEqual(wide.frame.bits.map((b) => [b.species, b.leftover]));
    if (t !== null && t < duration(d)) continue;

    const end = t !== null && duration(d) > 0;
    const count = end ? due(c.r, d.left, d.after) : due(c.r, d.before, d.after.map(() => 0));
    // With nothing to react, React is at once the end.
    const stillBefore = t !== null && duration(d) === 0 ? due(c.r, d.before, d.after.map(() => 0)) : count;
    expect({ what, t, painted: tally(phone.fills) }).toEqual({ what, t, painted: stillBefore });
    expect({ what, t, dashed: phone.dashed.length }).toEqual({ what, t, dashed: t !== null && t >= duration(d) ? d.left.reduce((a, b) => a + b, 0) : 0 });

    const boxes = particles(c, small.frame, phone.fills);
    const labels = written(small.draw);
    const { letters, words } = split(labels, phone.fills);
    const bad: string[] = [];
    boxes.forEach((b, i) => {
      const reactant = c.r.reactants.some((x) => x.species === small.frame.bits[i].species);
      const [top, high] = reactant ? [beforeY, beforeH] : [afterY, afterH];
      if (b[0] < 8 || b[2] > SMALL_SCENE_W - 8 || b[1] < top || b[3] > top + high) bad.push(`particle ${i} outside its zone ${b.map(Math.round)}`);
      boxes.forEach((o, j) => j > i && over(b, o, -1) && bad.push(`particles ${i} and ${j} touch`));
      for (const l of words) if (over(b, boxOf(l), -3)) bad.push(`particle ${i} on "${l.words}"`);
    });
    for (const [i, a] of phone.dashed.entries()) {
      if (phone.dashed.some((b, j) => j > i && over(a.box, b.box))) bad.push(`outline ${i} on another`);
      for (const l of words) if (over(a.box, boxOf(l), -1)) bad.push(`outline ${i} on "${l.words}"`);
      for (const other of boxes) if (over(a.box, other) && !(other[0] >= a.box[0] && other[2] <= a.box[2] && other[1] >= a.box[1] && other[3] <= a.box[3])) bad.push(`outline ${i} through a particle`);
    }
    // Nothing is painted over an atom's letter after it is written.
    const written_ = phone.letters.map((l, i) => ({ ...l, box: boxOf(labels[i]), atom: letters.includes(labels[i]) }));
    for (const l of written_.filter((x) => x.atom))
      for (const s of phone.fills.filter((f) => f.at > l.at && COLOURS.has(f.fill))) {
        const [cx, cy, r] = [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2, (s.box[2] - s.box[0]) / 2];
        const near = Math.hypot(Math.max(l.box[0] - cx, 0, cx - l.box[2]), Math.max(l.box[1] - cy, 0, cy - l.box[3]));
        if (near < r - 0.5) bad.push(`letter ${l.words} painted over by ${(r - near).toFixed(1)}`);
      }
    expect({ what, t, bad: [...new Set(bad)].slice(0, 6), cut: cutOff(labels, SMALL_SCENE_W, h), over: onEachOther(words) }).toEqual({ what, t, bad: [], cut: [], over: [] });
    // Every atom has its letter, big enough to read.
    expect(letters.length).toBe(Object.entries(tally(phone.fills)).reduce((n, [colour, k]) => n + (Object.values(ATOMS).includes(colour) ? k : 0), 0));
    expect(Math.min(...letters.map((l) => l.size), 99)).toBeGreaterThanOrEqual(13.5);
    expect(Math.min(...words.filter((l) => !subscript(l)).map((l) => l.size))).toBeGreaterThanOrEqual(15);
    // And the words are the laptop's.
    const said = (l: Label[]) => l.map((x) => x.words).sort();
    expect({ what, t, said: said(words) }).toEqual({ what, t, said: said(split(written(wide.draw), laptop.fills).words) });
  }
}

const ALL = [...Array(13).keys()];
const MOLES = [0, 0.01, 0.05, 0.35, 1, 2.5, 4.5, 7, 10, 100];
const pairs = (of: number[]) => of.flatMap((a) => of.map((b) => [a, b]));
const each = REACTIONS.map((r) => [r.id, r] as const);

describe("on a phone", () => {
  it.each(each)("draws all the laptop draws, apart and readable, in every number of particles: %s", (_id, r) => {
    for (const amounts of pairs(ALL)) check({ r, mode: "particles", amounts });
  });

  it.each(each)("does so in moles and grams, to the ends of the sliders and past them, and in question mode: %s", (_id, r) => {
    for (const amounts of pairs(MOLES)) check({ r, mode: "moles", amounts });
    check({ r, mode: "grams", amounts: [10, 3] });
    check({ r, mode: "moles", amounts: [4, 3] }, true);
  });

  it.each([0, 1, 2, 3, 6, 11, 12])("does so for the crews: %i boats", (boats) => {
    for (const [rowers, oars] of pairs([0, 1, 2, 3, 5, 7, 11, 12])) check({ r: ROWING, mode: "particles", amounts: [boats, rowers, oars] });
  });

  it.each([ROWING, ...REACTIONS].map((r) => [r.id, r] as const))("has room for the most that can be drawn, and keeps its height whatever the amounts: %s", (_id, r) => {
    const most = r.id === "rowing" ? 12 : 14;
    const sets = Math.min(...r.reactants.map((t) => Math.floor(most / t.coef)));
    const full: Drawn = { unit: 1, sets: 0, left: r.reactants.map(() => most), before: r.reactants.map(() => most), after: r.products.map((t) => t.coef * sets) };
    const none: Drawn = { unit: 1, sets: 0, left: r.reactants.map(() => 0), before: r.reactants.map(() => 0), after: r.products.map(() => 0) };
    const stage = frameAt(r, full, null, true).stage!;
    for (const d of [full, none]) expect(frameAt(r, d, null, true).stage).toEqual(stage);
    const { before, after } = frameAt(r, full, null, true);
    expect(before.groups.map((g) => g.slots.length)).toEqual(full.before);
    expect(after.groups.map((g) => g.slots.length)).toEqual(full.after);
    for (const slot of before.groups.flatMap((g) => g.slots)) expect(slot.y).toBeLessThan(stage.beforeY + stage.beforeH);
    for (const slot of after.groups.flatMap((g) => g.slots)) expect(slot.y).toBeLessThan(stage.afterY + stage.afterH);
    // Room above and under the meeting place: for the fullest reactants, and for the products' heading.
    expect(stage.meet.y - (stage.beforeY + stage.beforeH)).toBeGreaterThanOrEqual(30);
    expect(stage.afterY - stage.meet.y).toBeGreaterThanOrEqual(80);
    // No taller than a phone held upright has room for (910 units are 640 px at 390 wide).
    expect(stage.h).toBeLessThanOrEqual(910);
  });

  it.each([ROWING, ...REACTIONS].map((r) => [r.id, r] as const))("moves from the still picture to the still picture, inside the scene: %s", (_id, r) => {
    const c: Case = { r, mode: "particles", amounts: r.id === "rowing" ? [12, 12, 12] : [12, 11] };
    const { d } = drawn(c);
    const T = duration(d);
    expect(T).toBeGreaterThan(1);
    const rest = scene(c, null, true).frame;
    const { h, meet } = rest.stage!;
    expect(scene(c, 0, true).frame.bits).toEqual(rest.bits);
    let met = false;
    for (let t = 0; t < T; t += 0.02) {
      for (const b of scene(c, t, true).frame.bits) {
        expect(b.x > 8 && b.x < SMALL_SCENE_W - 8 && b.y > 8 && b.y < h - 8).toBe(true);
        met ||= Math.hypot(b.x - meet.x, b.y - meet.y) < 3;
      }
    }
    expect(met).toBe(true);
    // At the end: what is left stands where it stood, and each product in a place of its own.
    const end = scene(c, T, true).frame;
    const stayed = end.before.groups.flatMap((g, i) => g.slots.slice(0, d.left[i]).map((s) => ({ species: g.species, ...s, leftover: true })));
    const made = end.after.groups.flatMap((g) => g.slots.map((s) => ({ species: g.species, ...s, leftover: false })));
    const near = (bits: typeof made) => bits.map((b) => ({ ...b, x: b.x.toFixed(6), y: b.y.toFixed(6) }));
    expect(near(end.bits)).toEqual(near([...stayed, ...made]));
  });

  it.each(REACTIONS.map((r) => [r.id, r] as const))("leaves out only the letters that another atom covers while particles cross: %s", (_id, r) => {
    const c: Case = { r, mode: "particles", amounts: [12, 11] };
    const T = duration(drawn(c).d);
    let left = 0;
    // Gathered here and looked at once: an expect for every pair of atoms takes seconds.
    const faults: string[] = [];
    for (let n = 0; n <= 150; n++) {
      const { frame, draw } = scene(c, (T * n) / 150, true);
      const { fills, letters } = painted(draw);
      const labels = written(draw);
      const circles = fills.filter((f) => Object.values(ATOMS).includes(f.fill)).map(({ at, box: [x1, y1, x2, y2] }) => ({ at, x: (x1 + x2) / 2, y: (y1 + y2) / 2, r: (x2 - x1) / 2 }));
      // Every atom of every particle there is painted.
      expect(circles.length).toBe(frame.bits.reduce((sum, b) => sum + Object.values(SPECIES[b.species].atoms).reduce((x, y) => x + y, 0), 0));
      // An atom's letter is written right after its circle.
      const own = new Map(circles.flatMap((a) => letters.flatMap((l, i) => (l.at === a.at + 1 ? [[a, labels[i]] as const] : []))));
      circles.forEach((a, i) => {
        const l = own.get(a);
        if (l) {
          // Written: whole, under none of the atoms painted later.
          const [x1, y1, x2, y2] = boxOf(l);
          const under = circles.slice(i + 1).filter((o) => !(Math.hypot(Math.max(x1 - o.x, 0, o.x - x2), Math.max(y1 - o.y, 0, o.y - y2)) > o.r - 1.5));
          if (under.length) faults.push(`${n}: a letter of atom ${i} is under ${under.length} others`);
        } else {
          // Left out: a later atom lies close over its middle.
          left++;
          if (!circles.slice(i + 1).some((o) => Math.hypot(o.x - a.x, o.y - a.y) < o.r + a.r)) faults.push(`${n}: atom ${i} has no letter, and nothing covers it`);
        }
      });
      expect(onEachOther([...own.values()])).toEqual([]);
      // Nothing flies over the headings.
      const headings = labels.filter((l) => l.words === "Reactants" || l.words === "Products").map(boxOf);
      expect(headings.length).toBe(2);
      for (const h of headings) expect(circles.filter((o) => over(h, [o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r]))).toEqual([]);
    }
    expect(faults).toEqual([]);
    // Particles do cross on the way.
    expect(left).toBeGreaterThan(0);
  });

  it("is written with the reactants over the products, an arrow down and the amount a particle stands for", () => {
    const c: Case = { r: REACTIONS[0], mode: "moles", amounts: [4, 3] };
    const labels = written(scene(c, 100, true).draw);
    const find = (words: string) => boxOf(labels.find((l) => l.words === words)!);
    expect(find("Reactants")[3]).toBeLessThan(find("2 left over")[1]);
    expect(find("Products")[1]).toBeGreaterThan(find("2 left over")[3]);
    expect(find("Each drawn particle stands for 0,5 mol")[1]).toBeGreaterThan(find("Products")[3]);
  });

  it("leaves a laptop's picture as it was", () => {
    const c: Case = { r: REACTIONS[5], mode: "moles", amounts: [0.1, 0.06] };
    const { frame } = scene(c, null, false);
    expect(frame.stage).toBeUndefined();
    expect(frame.before.groups[0].slots[0].x).toBeGreaterThan(50);
  });
});
