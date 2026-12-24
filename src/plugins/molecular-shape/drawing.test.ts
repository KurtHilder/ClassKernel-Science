import { describe, expect, it } from "vitest";
import { Label, cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { Look, SMALL_APP_H, SMALL_APP_W, SMALL_CHART_H, SMALL_MODEL, SMALL_W, START_VIEW, SmallMarks, drawChart, drawModel, holdsModel, smallMarks } from "./drawing";
import { MOLECULES, Model, maxLone, modelOf, modelOfBuilt } from "./vsepr";

const look: Look = { screen: true, question: false, lone: true, dipoles: true, small: true };
const NAMED = MOLECULES.map((d): [string, Model] => [d.id, modelOf(d)]);
const BUILT = [1, 2, 3, 4, 5, 6].flatMap((bonding) =>
  Array.from({ length: maxLone(bonding) + 1 }, (_, lone) => lone).flatMap((lone) =>
    [true, false].map((polarBonds): [string, Model] => [`${bonding} bonding, ${lone} lone, ${polarBonds ? "polar" : "non-polar"}`, modelOfBuilt({ bonding, lone, polarBonds })]),
  ),
);
const ALL = [...NAMED, ...BUILT];
const SIDES = [-1.5, -0.8, 0, 0.3, 0.9, 1.5].flatMap((pitch) => Array.from({ length: 21 }, (_, i) => ({ yaw: 0.45 + i * 0.3, pitch })));

/** Every word written, in the alphabet's order: texts may be broken into lines at other places. */
const words = (labels: Label[]) =>
  labels
    .flatMap((l) => l.words.split(" "))
    .filter(Boolean)
    .sort();
const tidy = (labels: Label[], w: number, h: number, least: number) => {
  expect({ cut: cutOff(labels, w, h), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
  expect(Math.min(...labels.map((l) => l.size))).toBeGreaterThanOrEqual(least);
};
const marksAt = (m: Model, view: typeof START_VIEW) => {
  let marks: SmallMarks | undefined;
  written((ctx) => (marks = smallMarks(ctx, m, view, look)));
  return marks!;
};
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** How far a box's nearest point is from a point. */
const gap = (b: { x: number; y: number; w: number; h: number }, p: { x: number; y: number }) => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w), Math.max(0, Math.abs(p.y - b.y) - b.h));

const boxOf = ([x1, y1, x2, y2]: [number, number, number, number]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: Math.abs(x2 - x1) / 2, h: Math.abs(y2 - y1) / 2 });

describe("on a phone", () => {
  it.each(ALL)("says all that a laptop's picture says as it opens: %s", (_, m) => {
    for (const question of [false, true])
      for (const dipoles of [false, true]) {
        const both = [false, true].map((small) => words(written((ctx) => drawModel(ctx, m, START_VIEW, { ...look, question, dipoles, small }))));
        expect(both[1]).toEqual(both[0]);
      }
  });

  it.each(ALL)("writes everything whole, big enough and clear of the rest, from every side: %s", (_, m) => {
    for (const view of SIDES)
      for (const question of [false, true]) tidy(written((ctx) => drawModel(ctx, m, view, { ...look, question })), SMALL_APP_W, SMALL_APP_H, 15);
  });

  it.each(ALL)("writes each symbol on its own atom, and leaves out only what a nearer one hides: %s", (_, m) => {
    for (const view of SIDES) {
      const { balls, symbols, charges, arrows, angles, arcs } = marksAt(m, view);
      const nearer = (i: number) => balls.filter((b, j) => j !== i && (b.z > balls[i].z || (b.z === balls[i].z && gap({ ...b, w: 0, h: 0 }, balls[i]) < 1)));
      balls.forEach((ball, i) => {
        const own = symbols.find((s) => s.atom === i);
        const charge = charges.find((c) => c.atom === i);
        const hidden = (reach: number) => nearer(i).some((b) => apart(b, ball) < b.r + reach) || arrows.some((a) => m.bonds[a.bond].to !== i && gap(boxOf(a.line), ball) < reach);
        expect({ i, view, symbol: own?.words ?? hidden(26) }).toEqual({ i, view, symbol: own ? m.atoms[i].element : true });
        if (own) {
          expect(apart(own, ball) + Math.hypot(own.w, own.h)).toBeLessThan(ball.r + 0.1);
          for (const b of nearer(i)) expect(gap(own, b)).toBeGreaterThan(0.92 * b.r);
        }
        const sign = m.atoms[i].charge;
        if (charge) {
          expect(charge.words).toBe(sign === "+" ? "δ+" : sign === "-" ? "δ−" : "none");
          expect(gap({ ...charge, w: charge.w + own!.w, h: charge.h + own!.h }, own!)).toBeLessThan(3);
        } else expect({ i, view, hidden: !sign || hidden(50) }).toEqual({ i, view, hidden: true });
      });
      expect(angles).toHaveLength(arcs.length);
    }
  });

  it.each(ALL)("draws each bond's dipole beside its bond, towards the more electronegative atom: %s", (_, m) => {
    let drawn = 0;
    const en = (i: number) => m.elements.find((e) => e.symbol === m.atoms[i].element)!.en;
    for (const view of SIDES) {
      const { balls, symbols, charges, arrows, angles } = marksAt(m, view);
      // None runs through writing, but for an atom's in front of it.
      for (const a of arrows)
        for (const s of [...symbols, ...charges, ...angles]) {
          if ("atom" in s && balls[s.atom].z > a.z) continue;
          const [x1, y1, x2, y2] = a.line;
          const closest = Math.min(...Array.from({ length: 41 }, (_, i) => gap(s, { x: x1 + ((x2 - x1) * i) / 40, y: y1 + ((y2 - y1) * i) / 40 })));
          expect({ view, words: s.words, clear: closest > 6 }).toEqual({ view, words: s.words, clear: true });
        }
      m.bonds.forEach((bond, n) => {
        const arrow = arrows.find((a) => a.bond === n);
        const [plus, minus] = en(bond.from) < en(bond.to) ? [balls[bond.from], balls[bond.to]] : [balls[bond.to], balls[bond.from]];
        const long = apart(plus, minus);
        if (arrow) {
          drawn++;
          const [x1, y1, x2, y2] = arrow.line;
          const own = Math.hypot(x2 - x1, y2 - y1);
          expect(((x2 - x1) * (minus.x - plus.x) + (y2 - y1) * (minus.y - plus.y)) / long / own).toBeGreaterThan(0.9);
          // Its whole head shows.
          for (const back of [0, 7, 14]) expect(balls.some((b) => b.z > arrow.z && apart(b, { x: x2 - ((x2 - x1) * back) / own, y: y2 - ((y2 - y1) * back) / own }) < b.r)).toBe(false);
          expect(apart({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, { x: (plus.x + minus.x) / 2, y: (plus.y + minus.y) / 2 })).toBeLessThan(45);
        } else if (bond.polar && long > 130) expect(balls.some((b) => b.z > plus.z && b.z > minus.z && apart(b, minus) < b.r + 60)).toBe(true);
        expect(bond.polar || !arrow).toBe(true);
      });
    }
    expect(drawn > 0).toBe(m.bonds.some((b) => b.polar));
  });

  it("shows every dipole as it opens, but for the one that hides behind an atom of SF₆", () => {
    const missing = NAMED.map(([id, m]) => [id, m.bonds.filter((b) => b.polar).length - marksAt(m, START_VIEW).arrows.length]).filter(([, n]) => n);
    expect(missing).toEqual([["sf6", 1]]);
  });

  it.each(NAMED)("keeps still while it spins: no arrow changes sides, and the writing seldom has to make way: %s", (_, m) => {
    for (const pitch of [0.3, -0.5]) {
      let hops = 0;
      let before: { sides: Map<number, number>; places: Map<string, { x: number; y: number }> } | null = null;
      for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.0075) {
        const { balls, symbols, charges, arrows, arcs, angles } = marksAt(m, { yaw, pitch });
        const sides = new Map(
          arrows.map((a) => {
            const [p, q] = [balls[m.bonds[a.bond].from], balls[m.bonds[a.bond].to]];
            return [a.bond, ((q.x - p.x) * (a.line[1] - p.y) - (q.y - p.y) * (a.line[0] - p.x)) / apart(p, q)] as const;
          }),
        );
        const places = new Map([...[...symbols, ...charges].map((s) => [`${s.words} ${s.atom}`, { x: s.x - balls[s.atom].x, y: s.y - balls[s.atom].y }] as const), ...angles.map((a, i) => [`angle ${i}`, { x: a.x - arcs[i][12].x, y: a.y - arcs[i][12].y }] as const)]);
        for (const [bond, side] of sides) expect(Math.abs(side - (before?.sides.get(bond) ?? side))).toBeLessThan(6);
        for (const [name, place] of places) if (apart(place, before?.places.get(name) ?? place) > 12) hops++;
        before = { sides, places };
      }
      // A turn takes 14 s.
      expect(hops).toBeLessThan(40);
    }
  });

  it("turns under a finger wherever the model is, and nowhere else", () => {
    for (const [, m] of ALL)
      for (const view of SIDES)
        for (const { x, y, r } of marksAt(m, view).balls) {
          expect(holdsModel(y - r + 6) && holdsModel(y + r - 6)).toBe(true);
          expect(Math.abs(x - SMALL_APP_W / 2) + r).toBeLessThan(SMALL_APP_W / 2);
        }
    expect([SMALL_MODEL.top - 1, SMALL_MODEL.bottom + 1, 20, SMALL_APP_H - 20].map(holdsModel)).toEqual([false, false, false, false]);
  });

  it.each(ALL)("writes the chart whole, big enough and clear of the rest: %s", (_, m) => {
    for (const question of [false, true]) {
      const labels = written((ctx) => drawChart(ctx, m, { ...look, question }, true));
      tidy(labels, SMALL_W, SMALL_CHART_H, 14);
      expect(words(labels)).toEqual(words(written((ctx) => drawChart(ctx, m, { ...look, question, small: false }, true))));
    }
  });
});

describe("the bond dipoles on a laptop", () => {
  /** Where each bond's crossed arrow starts, bond by bond. */
  const tails = (m: Model, yaw: number, pitch: number) => {
    const at: Array<[number, number]> = [];
    written((ctx) =>
      drawModel(
        new Proxy(ctx, {
          get: (c, key) => (key === "moveTo" ? (x: number, y: number) => c.lineWidth === 2.6 && at.push([x, y]) : Reflect.get(c, key)),
          set: (c, key, v) => Reflect.set(c, key, v),
        }),
        m,
        { yaw, pitch },
        { screen: true, question: false, lone: true, dipoles: true },
      ),
    );
    return at;
  };

  it.each(["ch4", "ch3cl", "ch2o", "chcl3", "hcn", "nh3", "h2o"])("lie across no δ⁺ or δ⁻ as the model opens: %s", (id) => {
    const m = NAMED.find(([name]) => name === id)![1];
    const { labels, lines } = drawn((ctx) =>
      drawModel(
        new Proxy(ctx, {
          get: (c, key) => (key === "stroke" ? () => c.lineWidth === 2.6 && c.stroke() : Reflect.get(c, key)),
          set: (c, key, v) => Reflect.set(c, key, v),
        }),
        m,
        START_VIEW,
        { screen: true, question: false, lone: true, dipoles: true },
      ),
    );
    const charges = labels.filter((l) => l.words.startsWith("δ"));
    expect(charges).toHaveLength(m.atoms.length);
    expect(lines.length).toBeGreaterThanOrEqual(m.bonds.length);
    expect(struck(charges, lines, 0)).toEqual([]);
  });

  it.each(["co2", "becl2", "hcn", "sf6"])("keep to their side of the bond while the model spins: %s", (id) => {
    const m = NAMED.find(([name]) => name === id)![1];
    for (const pitch of [0, 0.3]) {
      let jumps = 0;
      let before = tails(m, 0, pitch);
      expect(before.length).toBeGreaterThan(0);
      for (let i = 1; i < 400; i++) {
        const now = tails(m, i * 0.0157, pitch);
        if (now.length === before.length && now.some(([x, y], k) => Math.hypot(x - before[k][0], y - before[k][1]) > 40)) jumps++;
        before = now;
      }
      // Once in a while an arrow has to change sides; it must not flicker.
      expect(jumps, `seen at ${pitch}`).toBeLessThanOrEqual(id === "sf6" ? 24 : 0);
    }
  });
});
