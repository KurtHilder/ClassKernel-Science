import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { C, Look, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawGraph, drawScene, fingerReach, fromScene, grabAt, sx, sy } from "./drawing";
import { DEFAULT_PARAMS, G, LENGTH, PRESETS, TrackParams, makeTrack, pointX, startRun } from "./trackModel";

/** The four tracks, and shapes a boy can drag one into: flat, at the top, steep at both ends and both ways. */
const TRACKS: Array<[string, number[]]> = [
  ...PRESETS.map((p): [string, number[]] => [p.id, p.heights]),
  ["all on the ground", [0, 0, 0, 0, 0, 0, 0]],
  ["all at the top", [6, 6, 6, 6, 6, 6, 6]],
  ["teeth", [6, 0, 6, 0, 6, 0, 6]],
  ["up from the ground at both ends", [0, 6, 6, 3, 6, 6, 0]],
  ["ends at 3 m, steep outwards", [3, 0, 0, 0, 0, 0, 3]],
  ["a slope up", [0, 1, 2, 3, 4, 5, 6]],
  ["a slope down", [6, 5, 4, 3, 2, 1, 0]],
];

const look: Look = { screen: true, question: false, arrows: true, handles: false, active: null, small: true };

type Point = [number, number];

/** The canvas, also keeping the cart's corners and the velocity arrow's points, in scene units. */
function watched(ctx: CanvasRenderingContext2D, cart: Point[], arrow: Point[]): CanvasRenderingContext2D {
  let at = { x: 0, y: 0, turn: 0 };
  const own: Record<string, (...a: number[]) => void> = {
    translate: (x, y) => (at = { ...at, x, y }),
    rotate: (turn) => (at = { ...at, turn }),
    restore: () => (at = { x: 0, y: 0, turn: 0 }),
    roundRect: (x, y, w, h) =>
      cart.push(...[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]): Point => [at.x + a * Math.cos(at.turn) - b * Math.sin(at.turn), at.y + a * Math.sin(at.turn) + b * Math.cos(at.turn)])),
    moveTo: (x, y) => void (ctx.strokeStyle === C.v && arrow.push([x, y])),
    lineTo: (x, y) => void (ctx.strokeStyle === C.v && arrow.push([x, y])),
  };
  return new Proxy(ctx, {
    get: (c, key) => {
      const real = Reflect.get(c, key) as unknown;
      const mine = own[key as string];
      if (!mine) return real;
      return (...a: number[]) => {
        mine(...a);
        (real as (...b: number[]) => void)(...a);
      };
    },
  });
}

/** Whether any point of a shape's outline lies inside a label's box (the labels are level). */
function touches(shape: Point[], { corners }: Label): boolean {
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return shape.some(([x1, y1], i) => {
    const [x2, y2] = shape[(i + 1) % shape.length];
    for (let k = 0; k <= 1; k += 0.02) {
      const x = x1 + (x2 - x1) * k;
      const y = y1 + (y2 - y1) * k;
      if (x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)) return true;
    }
    return false;
  });
}

describe("on a phone", () => {
  it.each(TRACKS)("writes every label whole and clear, wherever the cart is: %s", (_, heights) => {
    const track = makeTrack(heights);
    const faults = new Set<string>();
    for (const mass of [0.5, 9.5]) {
      const p: TrackParams = { ...DEFAULT_PARAMS, grade: "g12", friction: 0.05, heights, mass };
      for (let i = 0; i <= 50; i++) {
        const x = i / 5;
        // Just moving, and as fast as a cart let go from 6 m, both ways.
        for (const [top, dir] of [[track.y(x), 1], [track.y(x) + 0.01, -1], [6, 1], [6, -1]] as const) {
          const run = { ...startRun(p, track), x, dir, E: mass * G * top, t: 1, stopped: top === track.y(x) };
          const cart: Point[] = [];
          const arrow: Point[] = [];
          const labels = written((ctx) => drawScene(watched(ctx, cart, arrow), p, track, run, { ...look, handles: run.stopped }));
          const onCart = `${String(mass).replace(".", ",")} kg`;
          const still = labels.filter((l) => l.words !== onCart);
          for (const w of [...cutOff(labels, SMALL_APP_W, SMALL_APP_H), ...onEachOther(labels)]) faults.add(`x=${x}: ${w}`);
          for (const l of still) {
            if (touches(cart, l)) faults.add(`x=${x}: the cart on ${l.words}`);
            if (arrow.length && touches(arrow, l)) faults.add(`x=${x}: the arrow through ${l.words}`);
          }
          if (run.E - mass * G * track.y(x) > mass * 0.01 && !arrow.length) faults.add(`x=${x}: no arrow seen`);
          // The heights' numbers stand left of 28; the ground is at sy(0).
          if (arrow.some(([ax, ay]) => ax < 28 || ax > SMALL_APP_W || ay < 0 || ay > sy(0, true))) faults.add(`x=${x}: the arrow out of its room`);
        }
      }
    }
    expect([...faults].slice(0, 6)).toEqual([]);
  });

  const scale = ["1 m", "2 m", "3 m", "4 m", "5 m", "6 m"];
  const ground = ["0 m", "2 m", "4 m", "6 m", "8 m", "10 m"];
  /** "ground: h = 0, Eₚ = 0", its subscript written apart. */
  const zero = ["ground: h = 0, E", "p", " = 0"];
  const hint = ["Drag a point to reshape the track, or drag", "the cart to where it's let go."];

  it("leaves no word out of the picture", () => {
    const p: TrackParams = { ...DEFAULT_PARAMS, grade: "g12", friction: 0.05 };
    const track = makeTrack(p.heights);
    const words = (run: ReturnType<typeof startRun>, more: Partial<Look> = {}) =>
      written((ctx) => drawScene(ctx, p, track, run, { ...look, ...more }))
        .map((l) => l.words)
        .sort();
    const moving = { ...startRun(p, track), x: 5, E: p.mass * G * 5, t: 1 };
    const always = [...scale, ...ground, ...zero, "friction: μ = 0,05", "2 kg"];
    const v = "v = 9,6 m·s⁻¹";
    expect(words(moving)).toEqual([...always, "h = 0,30 m", v].sort());
    expect(words(moving, { question: true })).toEqual([...always, "h = 0,30 m"].sort());
    expect(words(moving, { arrows: false })).toEqual([...always].sort());
    const rest = { ...moving, E: p.mass * G * 0.3, stopped: true };
    expect(words(rest, { handles: true })).toEqual([...always, "h = 0,30 m", "At rest: friction holds the cart", ...hint].sort());
  });

  it("puts each number of the two scales at its own metre", () => {
    const labels = written((ctx) => drawScene(ctx, DEFAULT_PARAMS, makeTrack(DEFAULT_PARAMS.heights), startRun(DEFAULT_PARAMS, makeTrack(DEFAULT_PARAMS.heights)), look));
    const middle = (words: string, at: 0 | 1) => {
      // "2 m" stands on both scales: the heights are written first (read up: at = 1), the distances after them.
      const both = labels.filter((x) => x.words === words);
      const l = both[at === 1 ? 0 : both.length - 1];
      return (l.corners[0][at] + l.corners[2][at]) / 2;
    };
    for (let h = 1; h <= 6; h++) expect(middle(`${h} m`, 1)).toBeCloseTo(sy(h, true));
    for (let x = 0; x <= 10; x += 2) expect(middle(`${x} m`, 0)).toBeCloseTo(sx(x, true));
    // True proportions: a metre along is as long as a metre up.
    expect(sx(1, true) - sx(0, true)).toBeCloseTo(sy(0, true) - sy(1, true));
  });

  it("takes the numbers that ride with the cart to a corner", () => {
    const p = DEFAULT_PARAMS;
    const track = makeTrack(p.heights);
    for (const x of [0, 5, 10]) {
      const run = { ...startRun(p, track), x, E: p.mass * G * 6 };
      const labels = written((ctx) => drawScene(ctx, p, track, run, look));
      for (const start of ["h = ", "v = "]) expect(labels.find((l) => l.words.startsWith(start))?.corners[0][0]).toBe(10);
    }
  });

  it.each(["bars", "position", "time"] as const)("writes the %s graph's labels whole and clear", (kind) => {
    for (const mass of [0.5, 2, 10])
      for (const heights of [PRESETS[0].heights, [6, 6, 6, 6, 6, 6, 6]])
        for (const share of [0, 0.02, 0.1, 0.3, 0.6, 1]) {
          const p: TrackParams = { ...DEFAULT_PARAMS, grade: "g12", friction: 0.05, heights, mass };
          const track = makeTrack(heights);
          const run = startRun(p, track);
          // Further along, friction having taken some of the energy.
          run.x = share * LENGTH;
          run.E = run.E0 * (1 - share / 10);
          run.lost = run.E0 - run.E;
          // The dashed line at E_m at the start is 1,6 wide.
          let line = NaN;
          const labels = written((ctx) => {
            const real = ctx.moveTo.bind(ctx);
            ctx.moveTo = (x, y) => {
              // The first such stroke: its key, drawn after it, is as wide.
              if (ctx.lineWidth === 1.6 && Number.isNaN(line)) line = y;
              real(x, y);
            };
            drawGraph(ctx, { kind, p, track, run }, { ...look, values: true }, true);
          });
          expect({ cut: cutOff(labels, SMALL_W, SMALL_H), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
          // Every word of the keys and, on the bars, under and over each bar.
          const words = labels.map((l) => l.words);
          const keys = { bars: ["E", "p", "E", "k", "E", "m", "|W", "nc", "|", " at the start: "], position: ["E", "p", "E", "m", "E", "k", "E", "k"], time: ["E", "p", "E", "k", "E", "m", "|W", "nc", "|"] }[kind];
          for (const word of new Set(keys)) expect(words.filter((w) => w === word || (word === " at the start: " && w.startsWith(word))).length).toBeGreaterThanOrEqual(keys.filter((k) => k === word).length);
          expect(words).toContain("Energy (J)");
          if (kind === "bars") expect(words.filter((w) => w.endsWith(" J") && !w.startsWith(" at"))).toHaveLength(4);
          if (kind !== "bars") continue;
          const crossed = labels.filter((l) => l.words.endsWith(" J") && l.corners[0][1] < line && l.corners[2][1] > line);
          expect({ share, mass, crossed: crossed.map((l) => l.words) }).toEqual({ share, mass, crossed: [] });
        }
  });

  it("gives each point a fingertip's room, the nearest first, and leaves the rest of the picture alone", () => {
    const heights = PRESETS[0].heights;
    const width = 336;
    const px = SMALL_APP_W / width;
    const far = { x: 5, h: 0.3 };
    const [x, y] = [sx(pointX(1), true), sy(heights[1], true)];
    expect(fingerReach(width)).toBeCloseTo(22 * px);
    expect(grabAt(heights, far, x + 21 * px, y, true, true, width)).toEqual({ kind: "point", i: 1 });
    expect(grabAt(heights, far, x, y - 21 * px, true, true, width)).toEqual({ kind: "point", i: 1 });
    expect(grabAt(heights, far, x, y - 23 * px, true, true, width)).toBeNull();
    expect(grabAt(heights, far, x, y, false, true, width)).toBeNull();
    // Between two points, the nearer one.
    const flat = [1, 1, 1, 1, 1, 1, 1];
    expect(grabAt(flat, { x: 9, h: 1 }, sx(0.9, true), sy(1, true), true, true, 200)).toEqual({ kind: "point", i: 1 });
    expect(grabAt(flat, { x: 9, h: 1 }, sx(0.7, true), sy(1, true), true, true, 200)).toEqual({ kind: "point", i: 0 });
  });

  it("can take hold of the cart beside a point", () => {
    const heights = PRESETS[0].heights;
    const track = makeTrack(heights);
    const cart = { x: 0.2, h: track.y(0.2) };
    expect(grabAt(heights, cart, sx(cart.x, true), sy(cart.h, true) - 21, true, true, 336)).toEqual({ kind: "cart" });
    expect(grabAt(heights, cart, sx(0, true), sy(heights[0], true), true, true, 336)).toEqual({ kind: "point", i: 0 });
  });

  it("finds the same place again from the scene", () => {
    const at = fromScene(sx(3.4, true), sy(2.5, true), true);
    expect([at.x, at.h].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([3.4, 2.5]);
  });
});

describe("on a laptop", () => {
  it("grabs as before", () => {
    const heights = PRESETS[0].heights;
    const [x, y] = [sx(pointX(1)), sy(heights[1])];
    expect(grabAt(heights, { x: 5, h: 0.3 }, x + 21, y, true, false, 900)).toEqual({ kind: "point", i: 1 });
    expect(grabAt(heights, { x: 5, h: 0.3 }, x + 23, y, true, false, 900)).toBeNull();
    // A point wins over the cart wherever its handle is.
    expect(grabAt(heights, { x: pointX(1), h: heights[1] }, x, y - 21, true, false, 900)).toEqual({ kind: "point", i: 1 });
    expect(grabAt(heights, { x: pointX(1), h: heights[1] }, x, y - 30, true, false, 900)).toEqual({ kind: "cart" });
  });
});

describe("Question mode on the energy bars", () => {
  it.each([true, false])("draws no hidden bar and no line at the starting energy (small: %s)", (small) => {
    for (const grade of ["g10", "g12"] as const) {
      const p: TrackParams = { ...DEFAULT_PARAMS, grade, friction: 0.05 };
      const track = makeTrack(p.heights);
      const run = { ...startRun(p, track), x: 5 };
      const picture = (question: boolean) => written((ctx) => drawGraph(ctx, { kind: "bars", p, track, run }, { ...look, question, small, values: true }, small));
      const [asked, shown] = [picture(true), picture(false)];
      const words = (q: Label[]) => q.map((l) => l.words);
      expect(words(shown).join(" ")).toContain("at the start: ");
      expect(words(asked).join(" ")).not.toContain("at the start: ");
      expect(words(asked).filter((w) => w === "?")).toHaveLength(grade === "g12" ? 3 : 2);
      expect(words(asked).filter((w) => / J$/.test(w))).toHaveLength(1);
      // Every "?" stands at the foot of the graph, at one height, whatever the energies are.
      expect(new Set(asked.filter((l) => l.words === "?").map((l) => l.corners[0][1])).size).toBe(1);
    }
  });
});
