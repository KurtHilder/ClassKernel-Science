import { describe, expect, it } from "vitest";
import { GRAPH_H, GRAPH_W, SMALL_GRAPH_H, SMALL_GRAPH_W, TimeGraph, drawTimeGraph } from "./timeGraph";
import { cutOff, drawn, onEachOther, struck, written } from "./writing.fixture";

/** The graph is 324 pixels wide on a phone of 390. */
const PIXELS = 324 / SMALL_GRAPH_W;

const run = (n: number, from: number, to: number, value: (share: number) => number): Array<[number, number]> => Array.from({ length: n }, (_, i) => [from + ((to - from) * i) / (n - 1), value(i / (n - 1))]);

const TIMES = [[0, 10], [48, 58], [0, 2], [0, 60], [0, 0.4], [1.3, 47.8]];

/** Accelerations from `lo` to `hi`, as the Motion Sensor draws them. */
const motion = (lo: number, hi: number, [tFrom, tTo]: number[], patch: Partial<TimeGraph> = {}): TimeGraph => ({
  points: run(61, tFrom, tTo, (s) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(15 * s))), xLabel: "t (s)", yLabel: "a (m·s⁻²), towards the phone's top", tFrom, tTo, minSpan: 4, includeZero: true, colour: "#1565c0", ...patch,
});
const hz = (f: number) => `${f >= 1000 ? `${Math.floor(f / 1000)} ${String(Math.round(f % 1000)).padStart(3, "0")}` : f.toFixed(1).replace(".", ",")} Hz`;
/** Pitches from `lo` to `hi`, as the Pitch Meter draws them, with a silence. */
const pitch = (lo: number, hi: number, [tFrom, tTo]: number[]): TimeGraph => ({
  points: run(61, tFrom, tTo, (s) => (s > 0.4 && s < 0.5 ? NaN : lo + (hi - lo) * (0.5 + 0.5 * Math.sin(15 * s)))), xLabel: "t (s)", yLabel: "f (Hz)", tFrom, tTo, minSpan: 40, includeZero: false, colour: "#6a1b9a",
  marks: [{ value: hi, label: `f_{max} = ${hz(hi)}` }, { value: lo, label: `f_{min} = ${hz(lo)}` }],
});

const GRAPHS: Array<[string, TimeGraph]> = [
  ...TIMES.flatMap((t) => [[-30, 45], [-0.02, 0.02], [-1.8, 1.8], [-12, -9], [0, 9.8], [-3, 3], [19, 20], [-0.5, 78], [-160, 160]].map(([lo, hi]): [string, TimeGraph] => [`a ${lo} to ${hi}, ${t} s`, motion(lo, hi, t)])),
  ...TIMES.flatMap((t) => [[970, 1030], [439.6, 440.4], [20, 30], [50, 50.8], [11600, 12000], [50, 14050], [14990, 15000], [999, 1001], [300, 340], [310, 335], [100, 180]].map(([lo, hi]): [string, TimeGraph] => [`f ${lo} to ${hi}, ${t} s`, pitch(lo, hi, t)])),
  ...["Press Start to begin a run", "Zeroing: keep the phone still"].map((empty): [string, TimeGraph] => [empty, motion(0, 0, [0, 10], { points: [], empty })]),
  ["Listening", { ...pitch(0, 0, [0, 10]), points: [], marks: [], empty: "Listening: make a steady note" }],
];

const isGrey = (words: string) => /^[−\d\s,]+$/.test(words);

describe("on a phone", () => {
  const onPhone = (g: TimeGraph) => {
    const { labels, lines } = drawn((ctx) => drawTimeGraph(ctx, g, true, true));
    // A mark's label is written twice in one place: unseen, to measure it for its patch, and then in ink.
    const once = new Map(labels.map((l) => [JSON.stringify([l.words, l.corners]), l]));
    return { labels: [...once.values()], lines };
  };

  it.each(GRAPHS)("the lettering is big enough, whole, and clear of other lettering and of lines: %s", (_, g) => {
    const { labels, lines } = onPhone(g);
    expect(labels.filter((l) => l.size * PIXELS < (["max", "min"].includes(l.words) ? 8.5 : 10)).map((l) => l.words)).toEqual([]);
    expect(cutOff(labels, SMALL_GRAPH_W, SMALL_GRAPH_H)).toEqual([]);
    expect(onEachOther(labels)).toEqual([]);
    // The grid is drawn first, then the two axes, the marks' lines and the curve; the words in the middle and the marks' labels
    // have a white patch over the grid and the curve.
    const axes = lines.findIndex(([x1, y1, x2, y2]) => y1 === y2 && x2 === SMALL_GRAPH_W - 18 && x1 < 60) - 1;
    const curved = lines.slice(axes + 2 + (g.marks?.length ?? 0));
    const words = labels.filter((l) => !isGrey(l.words));
    expect(struck(words, lines.slice(axes, axes + 2 + (g.marks?.length ?? 0)), 0.5)).toEqual([]);
    expect(struck(labels.filter((l) => isGrey(l.words) || l.words === g.xLabel || l.words === g.yLabel), curved, 1)).toEqual([]);
  });

  it("the curve and the marks stand at their values on the axis", () => {
    for (const [name, g] of GRAPHS) {
      const { labels, lines } = onPhone(g);
      const middle = (l: (typeof labels)[number]) => (l.corners[0][1] + l.corners[2][1]) / 2;
      const beside = labels.filter((l) => isGrey(l.words) && Math.abs(l.corners[1][0] - 48) < 0.01);
      const value = (l: (typeof labels)[number]) => Number(l.words.replace("−", "-").replace(/\s/g, "").replace(",", "."));
      const [low, high] = [beside[0], beside[beside.length - 1]];
      const at = (y: number) => value(low) + ((y - middle(low)) / (middle(high) - middle(low))) * (value(high) - value(low));
      const ys = lines.filter(([x1, , x2]) => x1 !== x2).slice(-3).map(([, , , y]) => y);
      const wanted = g.points.slice(-3).map(([, v]) => v);
      if (wanted.length) expect(Math.abs(at(ys[2]) - wanted[2]) / (value(high) - value(low)), name).toBeLessThan(1e-6);
      const dashed = (g.marks ?? []).map((m) => lines.filter(([x1, y1, , y2]) => x1 === 56 && y1 === y2 && Math.abs(at(y1) - m.value) < 1e-6 * (value(high) - value(low))));
      expect(dashed.every((l) => l.length > 0), name).toBe(true);
    }
  });

  it("the lowest pitch is written under its line, away from the highest, unless that would take the axis below 0", () => {
    const place = (lo: number, hi: number) => {
      const { labels } = onPhone(pitch(lo, hi, [0, 10]));
      const y = (word: string) => labels.find((l) => l.words === word)!.corners[0][1];
      return { apart: y("min") - y("max"), lowest: labels.filter((l) => l.words.startsWith("−")).length };
    };
    expect(place(439.6, 440.4).apart).toBeGreaterThan(20);
    // Here the axis goes one number lower to make room.
    expect(onPhone(pitch(11600, 12000, [0, 10])).labels.some((l) => /^11\s500$/.test(l.words))).toBe(true);
    expect(place(50, 14050)).toMatchObject({ lowest: 0 });
  });

  it("says what the laptop's graph says, but for the numbers on the axes", () => {
    for (const [name, g] of GRAPHS) {
      const words = (small: boolean) => written((ctx) => drawTimeGraph(ctx, g, true, small)).map((l) => l.words).filter((w) => !isGrey(w));
      expect(words(true), name).toEqual(words(false));
    }
  });
});

it("the laptop's graph and the saved one keep their shape", () => {
  for (const [name, g] of GRAPHS) {
    const labels = written((ctx) => drawTimeGraph(ctx, g, false));
    expect(cutOff(labels, GRAPH_W, GRAPH_H), name).toEqual([]);
    expect(Math.max(...labels.map((l) => l.corners[1][0])), name).toBeGreaterThan(SMALL_GRAPH_W);
  }
});

it("an empty graph of a pitch starts at 0, and its words are clear of the axes", () => {
  const empty = GRAPHS.find(([name]) => name === "Listening")![1];
  const { labels, lines } = drawn((ctx) => drawTimeGraph(ctx, empty, true));
  expect(labels.filter((l) => l.words.startsWith("−"))).toEqual([]);
  const axes = lines.filter(([x1, y1, x2, y2]) => (y1 === y2 && y1 > GRAPH_H * 0.8) || (x1 === x2 && x1 < GRAPH_W * 0.12));
  expect(struck(labels.filter((l) => l.words === empty.empty), axes, 1)).toEqual([]);
});
