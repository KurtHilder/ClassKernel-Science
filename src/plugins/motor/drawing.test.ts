import { describe, expect, it } from "vitest";
import { Label, cutOff, drawn as drawnFlat, onEachOther, struck, written } from "../shared/writing.fixture";
import { Look, SMALL_APP_W, drawMotor, smallHeight } from "./drawing";
import { formatNumber } from "../numbers";
import { DEFAULT_PARAMS, MotorParams, current, sideCurrent } from "./motor";

const LOOK: Look = { screen: true, current: true, forces: true, hand: false, rule: "right", question: false, slow: 250, paused: true, meter: -2648.35, small: true };

type Point = [number, number];
interface Line {
  from: Point;
  to: Point;
  /** How wide it is drawn: the coil 5, the forces 3, the leaders 1. */
  wide: number;
  /** How many labels were written before it. */
  after: number;
}
interface Picture {
  labels: Label[];
  lines: Line[];
  /** The filled triangles: the arrowheads, each with its tip first. */
  heads: Point[][];
  /** Which labels have a white edge round their letters. */
  edged: Set<number>;
}

/** What is written, and with it the lines drawn, the arrowheads and the white edges. */
function drawn(draw: (ctx: CanvasRenderingContext2D) => void): Picture {
  const lines: Line[] = [];
  const heads: Point[][] = [];
  const edged = new Set<number>();
  let count = 0;
  let edge = false;
  let wide = 1;
  let shift: Point = [0, 0];
  let size = 1;
  const kept: Array<[Point, number]> = [];
  let path: Point[][] = [];
  const at = (x: number, y: number): Point => [shift[0] + size * x, shift[1] + size * y];
  const trace = (p: Point[]) => p.slice(1).forEach((to, i) => lines.push({ from: p[i], to, wide: wide * size, after: count }));
  const note: Record<string, (...a: number[]) => void> = {
    save: () => kept.push([shift, size]),
    restore: () => ([shift, size] = kept.pop()!),
    translate: (x, y) => (shift = at(x, y)),
    scale: (k) => (size *= k),
    beginPath: () => (path = []),
    moveTo: (x, y) => path.push([at(x, y)]),
    lineTo: (x, y) => path[path.length - 1].push(at(x, y)),
    closePath: () => path[path.length - 1].push(path[path.length - 1][0]),
    arc: (x, y, r, a, b) => path.push(Array.from({ length: 25 }, (_, i) => at(x + r * Math.cos(a + ((b - a) * i) / 24), y + r * Math.sin(a + ((b - a) * i) / 24)))),
    strokeRect: (x, y, w, h) => trace([at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h), at(x, y)]),
    stroke: () => path.forEach(trace),
    fill: () => {
      // An arrowhead is a small closed triangle.
      const [a, b, c, d] = path.length === 1 && path[0].length === 4 ? path[0] : [];
      if (d && distance(a, d, d) < 0.01 && distance(a, b, b) < 30 && distance(b, c, c) < 30) heads.push([a, b, c]);
      path.forEach(trace);
    },
    strokeText: () => (edge = true),
    fillText: () => {
      if (edge) edged.add(count);
      edge = false;
      count++;
    },
  };
  const labels = written((ctx) =>
    draw(
      new Proxy(ctx, {
        get: (c, key) => {
          const real = Reflect.get(c, key) as unknown;
          const also = note[key as string];
          return also ? (...a: number[]) => (also(...a), (real as (...a: number[]) => unknown)(...a)) : real;
        },
        set: (c, key, value) => {
          if (key === "lineWidth") wide = value as number;
          return Reflect.set(c, key, value);
        },
      }),
    ),
  );
  return { labels, lines, heads, edged };
}

/** The label's box, this much bigger all round: left, top, right, bottom. The browser's letters are up to 3 % wider. */
function bounds({ corners, words, size }: Label, more: number): number[] {
  const xs = corners.map((c) => c[0]);
  // Spaces at the end are not letters.
  const spaces = (words.length - words.trimEnd().length) * 0.278 * size;
  const ys = corners.map((c) => c[1]);
  const wider = (Math.max(...xs) - Math.min(...xs)) * 0.015;
  return [Math.min(...xs) - wider - more, Math.min(...ys) - more, Math.max(...xs) - spaces + wider + more, Math.max(...ys) + more];
}

/** Whether a line has a part inside the box. */
function crosses(from: Point, to: Point, inside: number[]): boolean {
  let [lo, hi] = [0, 1];
  for (const axis of [0, 1]) {
    const d = to[axis] - from[axis];
    const [a, b] = [inside[axis] - from[axis], inside[axis + 2] - from[axis]];
    if (Math.abs(d) < 1e-9) {
      if (a > 0 || b < 0) return false;
    } else {
      lo = Math.max(lo, Math.min(a / d, b / d));
      hi = Math.min(hi, Math.max(a / d, b / d));
    }
  }
  return lo < hi;
}

const distance = (p: Point, a: Point, b: Point) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** The motor drawn small at this angle turned. */
function picture(p: MotorParams, turned: number, on: boolean, look: Look): Picture {
  const theta = Math.PI / 2 - (turned * Math.PI) / 180;
  return drawn((ctx) => drawMotor(ctx, p, theta, 0, on, look));
}

const key = (l: Line) => [...l.from, ...l.to].map(Math.round).join();
/** The lines that stand still while the coil turns: the frame, the wires, the switch, the poles, the leaders of the fixed parts. */
function standing(p: MotorParams, look: Look, on = true): Set<string> {
  const [first, ...rest] = [20, 115, 250].map((turned) => new Set(picture(p, turned, on, look).lines.map(key)));
  return new Set([...first].filter((k) => rest.every((r) => r.has(k))));
}

/**
 * What is wrong with the picture: labels cut off, on each other, with a line through them or nearer than 4 units to one
 * that stands still, or on an arrowhead with their white edge.
 */
function faults({ labels, lines, heads, edged }: Picture, still: Set<string>, look: Look) {
  // The poles' letters are part of the magnets (the coil turns in front of them), and the ammeter's A lies on its own
  // white face, over the wire.
  const read = labels.map((l, i) => [l, i] as const).filter(([l]) => !["N", "S", "A"].includes(l.words));
  const stands = lines.map((s) => still.has(key(s)));
  const through = read.flatMap(([l, i]) => {
    const [near, over] = [bounds(l, 4), bounds(l, -1)];
    return lines.some((s, k) => (!edged.has(i) || s.after > i) && crosses(s.from, s.to, stands[k] ? near : over)) ? [l.words] : [];
  });
  const covered = labels.flatMap((l, i) => {
    const box = bounds(l, edged.has(i) ? 2.5 : 0);
    return heads.some((h) => h.some((from, k) => crosses(from, h[(k + 1) % 3], box))) ? [l.words] : [];
  });
  // An F keeps 6 units from the poles' letters.
  const letters = labels.filter((l) => l.words === "N" || l.words === "S").map((l) => bounds(l, 0));
  const crowded = labels.flatMap((l) => {
    const [x0, y0, x1, y1] = bounds(l, 6);
    return l.words === "F" && letters.some((b) => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) ? [l.words] : [];
  });
  return { cut: cutOff(labels, SMALL_APP_W, smallHeight(look)), over: onEachOther(labels), through, covered, crowded };
}

/** Where the view along the axis begins. */
const END_VIEW = 505;

/**
 * The F's that can be read as the other arrow's, in the motor and in the view along its axis: each arrow must have an F
 * plainly nearer to it than to the other, and no F may have the other arrow's shaft under it or under its white edge.
 */
function misread({ labels, lines }: Picture): string[] {
  return ["motor", "end view"].flatMap((view) => {
    const here = (y: number) => (view === "motor" ? y < END_VIEW : y > END_VIEW);
    // The shafts stop short of their tips by 0,8 of the head.
    const arrows = lines.filter((l) => l.wide >= 3 && l.wide < 4 && Math.abs(l.from[0] - l.to[0]) < 0.01 && here(l.from[1]));
    const names = labels.filter((l) => l.words === "F" && here(l.corners[0][1]));
    if (arrows.length !== 2 || names.length !== 2) return [`${view}: ${arrows.length} arrows and ${names.length} F`];
    const own = names.map((name) => {
      const [x0, y0, x1, y1] = bounds(name, 0);
      const far = arrows.map((a) => distance([(x0 + x1) / 2, (y0 + y1) / 2], a.from, a.to));
      const mine = far[0] < far[1] ? 0 : 1;
      const plain = far[1 - mine] - far[mine] >= 6 && !crosses(arrows[1 - mine].from, arrows[1 - mine].to, bounds(name, 2.5));
      return plain ? mine : -1;
    });
    return own.includes(-1) || own[0] === own[1] ? [`${view}: an F between the arrows`] : [];
  });
}

/** Every word the small picture must have now. */
function expected(p: MotorParams, turned: number, on: boolean, look: Look): string[] {
  const theta = Math.PI / 2 - (turned * Math.PI) / 180;
  const i = current(p, theta, 0, on);
  const force = sideCurrent(p, theta, i) !== 0 && p.field > 0;
  const words = ["N", "N", "S", "S", "P", "P", "Q", "Q", "coil", "split-ring", "commutator", "brush", "brush", "battery", "A", "ammeter", "+", "−"];
  words.push(on ? "switch closed" : "switch open", look.question ? "? A" : `${formatNumber(Math.abs(look.meter), 2)} A`, `Slowed down 250 times${look.paused ? ": paused" : ""}`);
  words.push("Seen along the axis, from the commutator", "magnetic field");
  if (look.current) words.push("⊙ current out of the page   ⊗ into it");
  if (look.current && i !== 0) words.push("I");
  if (look.forces) words.push("F: force on the side      ");
  if (look.forces && force) words.push("F", "F", "F", "F");
  return words;
}

const NONE = { cut: [], over: [], through: [], covered: [], crowded: [] };
/** Forces from the smallest arrow to the longest. */
const STRENGTHS: Array<[string, Partial<MotorParams>]> = [
  ["a weak force", { voltage: 0.5, resistance: 10, turns: 1 }],
  ["the values it starts with", {}],
  ["a middling force", { field: 0.4 }],
  ["a strong field", { field: 0.5 }],
  ["the biggest force", { voltage: 12, resistance: 0.5, turns: 100, field: 0.5, side: 0.1 }],
];
const WAYS = [false, true].flatMap((reversed) => [false, true].map((swapped) => ({ reversed, swapped })));
/** Each strength with the poles both ways, the battery one way and then the other: two tests, so that each is short. */
const RUNS = STRENGTHS.flatMap(([name, patch]) => [false, true].map((reversed): [string, Partial<MotorParams>] => [`${name}${reversed ? ", battery reversed" : ""}`, { ...patch, reversed }]));
const POLES = [{ swapped: false }, { swapped: true }];

describe("on a phone", () => {
  it.each(RUNS)("every label is there, whole and clear, at every angle, the poles both ways: %s", (_, patch) => {
    for (const way of POLES) {
      const p = { ...DEFAULT_PARAMS, ...patch, ...way };
      const still = standing(p, LOOK);
      for (let turned = 0; turned < 360; turned += 2) {
        const now = picture(p, turned, true, LOOK);
        expect({ turned, ...way, words: now.labels.map((l) => l.words).sort() }).toEqual({ turned, ...way, words: expected(p, turned, true, LOOK).sort() });
        expect({ turned, ...way, ...faults(now, still, LOOK) }).toEqual({ turned, ...way, ...NONE });
      }
    }
  });

  it.each(STRENGTHS)("each F is read as its own arrow's: %s", (_, patch) => {
    for (const way of WAYS)
      for (let turned = 0; turned < 360; turned += 2) {
        // At 90° turned exactly there is no current in the coil.
        if (turned === 90) continue;
        const p = { ...DEFAULT_PARAMS, ...patch, ...way };
        expect({ turned, ...way, misread: misread(picture(p, turned, true, LOOK)) }).toEqual({ turned, ...way, misread: [] });
      }
  });

  it.each([["right", false], ["right", true], ["fleming", false], ["fleming", true]] as const)("so it is with a hand rule: %s, battery reversed: %s", (rule, reversed) => {
    const look = { ...LOOK, hand: true, rule };
    const fingers = rule === "right" ? ["Fingers:", "Thumb:", "Palm pushes:", "force"] : ["First finger:", "Second finger:", "Thumb: force", "(motion)"];
    for (const [, patch] of STRENGTHS)
      for (const way of POLES) {
        const p = { ...DEFAULT_PARAMS, ...patch, ...way, reversed };
        const still = standing(p, look);
        for (let turned = 0; turned < 360; turned += 10) {
          const now = picture(p, turned, true, look);
          if (turned !== 90) expect(now.labels.map((l) => l.words)).toEqual(expect.arrayContaining([...fingers, "field"]));
          expect({ turned, ...way, ...faults(now, still, look) }).toEqual({ turned, ...way, ...NONE });
        }
      }
  });

  it("and with the switch open, in question mode, and with the current and the forces off", () => {
    for (const patch of [{}, { question: true, forces: false }, { current: false, forces: false }, { paused: false, meter: 0 }]) {
      const look = { ...LOOK, ...patch };
      const still = standing(DEFAULT_PARAMS, look, false);
      for (let turned = 0; turned < 360; turned += 6) {
        const now = picture(DEFAULT_PARAMS, turned, false, look);
        expect({ turned, words: now.labels.map((l) => l.words).sort() }).toEqual({ turned, words: expected(DEFAULT_PARAMS, turned, false, look).sort() });
        expect({ turned, ...faults(now, still, look) }).toEqual({ turned, ...NONE });
      }
    }
  });

  it("each leader line ends on what it names", () => {
    for (let turned = 0; turned < 360; turned += 2) {
      const { labels, lines } = picture(DEFAULT_PARAMS, turned, true, LOOK);
      const leaders = lines.filter((l) => l.wide === 1 && l.from[1] < END_VIEW && Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]) > 40);
      /** The other end of the leader that starts at this label. */
      const end = (label: Label) => {
        const [x0, y0, x1, y1] = bounds(label, 9);
        const starts = (q: Point) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
        const found = leaders.filter((l) => starts(l.from) || starts(l.to));
        expect({ turned, label: label.words, leaders: found.length }).toEqual({ turned, label: label.words, leaders: 1 });
        return starts(found[0].from) ? found[0].to : found[0].from;
      };
      const off = (label: Label, part: Line[]) => Math.min(...part.map((l) => distance(end(label), l.from, l.to)));
      const named = (words: string) => labels.filter((l) => l.words === words);
      // The coil's wire is 5 wide, the edges of the commutator's halves 1,6, and the brushes are squares, 18 wide.
      expect(off(named("coil")[0], lines.filter((l) => l.wide === 5)), `coil at ${turned}°`).toBeLessThan(1);
      // The gap between the halves passes under the leader's end: 4 units.
      expect(off(named("split-ring")[0], lines.filter((l) => l.wide === 1.6)), `commutator at ${turned}°`).toBeLessThan(4);
      const brushes = lines.filter((l) => Math.abs(Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]) - 18) < 0.01 && l.from[1] < END_VIEW);
      expect(brushes).toHaveLength(8);
      const [left, right] = named("brush").sort((a, b) => a.corners[0][0] - b.corners[0][0]);
      brushes.sort((a, b) => a.from[0] + a.to[0] - b.from[0] - b.to[0]);
      expect(off(left, brushes.slice(0, 4)), `left brush at ${turned}°`).toBeLessThan(2);
      expect(off(right, brushes.slice(4)), `right brush at ${turned}°`).toBeLessThan(2);
    }
  });
});

describe("on a laptop", () => {
  const laptop: Look = { ...LOOK, small: false, hand: true };
  const settings = [false, true].flatMap((swapped) => [false, true].map((reversed): MotorParams => ({ ...DEFAULT_PARAMS, swapped, reversed })));

  it("the poles' letters are on no line and under no other label, at any angle", () => {
    for (const p of settings)
      for (let turned = 0; turned < 360; turned += 3) {
        const { labels, lines } = drawnFlat((ctx) => drawMotor(ctx, p, (turned * Math.PI) / 180, 0, true, laptop));
        const poles = labels.filter((l) => l.size === 30);
        expect(poles).toHaveLength(2);
        const at = `${p.swapped} ${p.reversed} ${turned}°`;
        expect({ at, over: onEachOther(labels).filter((pair) => /^[NS] ×|× [NS]$/.test(pair)), struck: struck([poles[1]], lines, 0) }).toEqual({ at, over: [], struck: [] });
      }
  });

  it("says why there is no force: no battery, no field or an open switch", () => {
    const says = (p: MotorParams, on = true) => written((ctx) => drawMotor(ctx, p, 1, 0, on, laptop)).map((l) => l.words).join(" ");
    expect(says({ ...DEFAULT_PARAMS, voltage: 0 })).toContain("The battery gives 0 V: no current, no force.");
    expect(says(DEFAULT_PARAMS, false)).toContain("Switch on: no current, no force.");
  });
});
