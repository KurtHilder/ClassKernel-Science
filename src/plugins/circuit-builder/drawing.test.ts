import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { Circuit, edgeEnds, labelRuns, partNear } from "./circuit";
import { G, Look, SCENE_H, SCENE_W, drawCircuit, glowRadius, phoneView, readingText, valueText } from "./drawing";
import { PRESETS, build } from "./presets";
import { meterValue, solve } from "./solve";

/** Parallel branches two squares apart, a voltmeter right under a resistor with an ammeter beside it, long figures. */
const dense = () =>
  build(
    [
      { t: "cell", at: [8, 4], emf: 12, r: 0.5, showValue: true },
      { t: "resistor", at: [8, 6], label: "R1", R: 1250, showValue: true },
      { t: "ammeter", at: [11, 6], label: "A1" },
      { t: "resistor", at: [8, 8], label: "R2", R: 100000, showValue: true },
      { t: "ammeter", at: [11, 8], label: "A2" },
      { t: "resistor", at: [8, 10], label: "R3", R: 4.7, showValue: true },
      { t: "ammeter", at: [11, 10], label: "A3" },
      { t: "voltmeter", at: [8, 12], label: "V1" },
    ],
    [
      [[7, 4], [6, 4], [6, 10], [7, 10]],
      [[9, 4], [13, 4], [13, 10], [12, 10]],
      [[6, 6], [7, 6]],
      [[9, 6], [10, 6]],
      [[12, 6], [13, 6]],
      [[6, 8], [7, 8]],
      [[9, 8], [10, 8]],
      [[12, 8], [13, 8]],
      [[9, 10], [10, 10]],
      [[7, 10], [7, 12]],
      [[9, 10], [9, 12]],
    ],
  );

/** Parts round the edges of the whole grid, long names and long figures. */
const full = () =>
  build(
    [
      { t: "cell", at: [6, 1], emf: 240, r: 2.5, cells: 4, showValue: true },
      { t: "fuse", at: [12, 1], label: "F", rating: 0.5, showValue: true },
      { t: "switch", at: [18, 1], label: "S", closed: true },
      { t: "resistor", at: [23, 8], v: true, label: "R1", R: 1250, showValue: true },
      { t: "rheostat", at: [1, 8], v: true, R: 1500, Rmax: 2000, showValue: true },
      { t: "lamp", at: [8, 15], label: "Lamp of Sam", R: 6, showValue: true },
      { t: "ammeter", at: [16, 15], label: "Ammeter" },
    ],
    [
      [[5, 1], [1, 1], [1, 7]],
      [[7, 1], [11, 1]],
      [[13, 1], [17, 1]],
      [[19, 1], [23, 1], [23, 7]],
      [[23, 9], [23, 15], [17, 15]],
      [[15, 15], [9, 15]],
      [[7, 15], [1, 15], [1, 9]],
    ],
  );

const CIRCUITS: Array<[string, Circuit]> = [...PRESETS.map((p): [string, Circuit] => [p.id, p.make()]), ["dense", dense()], ["full", full()]];

/** Text in the pieces it is compared by: a cell's two figures may stand on two lines; spaces of any kind are one. */
const pieces = (words: string[]) =>
  words
    .flatMap((w) => w.replace(/\s/g, " ").split(/(?<=;) /))
    .sort();

/** Everything a phone's picture of this circuit has to say, and nothing else. */
function everything(c: Circuit, look: Look): string[] {
  const solution = solve(c);
  const runs = (label: string) => labelRuns(label).map(([t]) => t);
  return pieces(
    c.parts.flatMap((p) => {
      const meter = p.type === "ammeter" || p.type === "voltmeter";
      const plain = p.type === "ammeter" ? "A" : "V";
      const said: string[] = [];
      // A meter's name is in its circle, or, when too long for it, beside a circle that says A or V.
      if (meter && (!p.label || p.label.length > 3)) said.push(plain);
      if (p.label) said.push(...runs(p.label));
      if (p.showValue && valueText(p, c.nonOhmic)) said.push(valueText(p, c.nonOhmic));
      if (meter && look.readings === "hide") said.push("?");
      if (meter && look.readings === "show") said.push(`${readingText(meterValue(p, solution.parts[p.id]), look.precision)} ${plain}`);
      return said;
    }),
  );
}
/** The canvas's width on phones 390, 360 and 320 px wide. */
const WIDTHS = [346, 316, 276];
const RUN: Look = { screen: true, grid: false, junctionDots: true, readings: "show", glow: true, precision: "dp2" };
const BUILD: Look = { ...RUN, grid: true, readings: "none", glow: false };

const scratch = () => {
  let ctx!: CanvasRenderingContext2D;
  written((c) => (ctx = c));
  return ctx;
};

/** What is written on a phone's canvas `width` px wide, in the view's own scene units, and the px in a unit. */
function onPhone(c: Circuit, look: Look, width: number) {
  const solution = solve(c);
  const view = look.readings === "none" ? { x: 0, y: 0, w: SCENE_W, h: SCENE_H } : phoneView(scratch(), c, solution, look, width, 1.15);
  const unit = view.w / width;
  const labels = written((ctx) => {
    ctx.translate(-view.x, -view.y);
    drawCircuit(ctx, c, solution, { ...look, small: { unit, frame: view } });
  });
  return { labels, view, unit };
}

/** The labels with a wire through them. */
function struck(c: Circuit, labels: Label[], view: { x: number; y: number }): string[] {
  return labels
    .filter(({ corners }) => {
      const xs = corners.map((p) => p[0] + view.x);
      const ys = corners.map((p) => p[1] + view.y);
      return c.wires.some((w) => {
        const [a, b] = edgeEnds(w);
        return Math.min(...xs) < b.x * G && Math.max(...xs) > a.x * G && Math.min(...ys) < b.y * G && Math.max(...ys) > a.y * G;
      });
    })
    .map((l) => l.words);
}

describe("on a phone", () => {
  it.each(CIRCUITS)("writes every label whole, clear of the others and of the wires, at 9 px or more: %s", (_, c) => {
    for (const width of WIDTHS)
      for (const look of [RUN, { ...RUN, precision: "sf3" as const }, { ...RUN, readings: "hide" as const }, BUILD]) {
        const { labels, view, unit } = onPhone(c, look, width);
        const small = labels.filter((l) => l.size / unit < (/^\d{1,2}$/.test(l.words) ? 6.9 : 8.9)).map((l) => l.words);
        const got = { cut: cutOff(labels, view.w, view.h), over: onEachOther(labels), struck: struck(c, labels, view), small };
        expect({ width, look: look.readings, ...got }).toEqual({ width, look: look.readings, cut: [], over: [], struck: [], small: [] });
      }
  });

  it.each(CIRCUITS)("leaves out no name, value or reading, and writes none twice: %s", (_, c) => {
    for (const width of WIDTHS)
      for (const look of [RUN, { ...RUN, readings: "hide" as const }, BUILD]) expect(pieces(onPhone(c, look, width).labels.map((l) => l.words))).toEqual(everything(c, look));
  });

  it("writes at the same size on the screen however far the view is zoomed", () => {
    for (const [, c] of CIRCUITS) {
      const { labels, unit } = onPhone(c, RUN, 346);
      const sizes = labels.map((l) => Math.round((l.size / unit) * 10) / 10);
      expect(Math.max(...sizes)).toBe(11);
    }
  });

  // A cell at the bottom, then a lamp at the right, a lamp at the top and an LED at the left: each is the outermost thing on its side.
  const edges = () =>
    build(
      [
        { t: "cell", at: [8, 10], emf: 6 },
        { t: "lamp", at: [12, 8], v: true, R: 6 },
        { t: "lamp", at: [8, 6], R: 6 },
        { t: "led", at: [4, 8], v: true },
      ],
      [
        [[4, 9], [4, 10], [7, 10]],
        [[9, 10], [12, 10], [12, 9]],
        [[12, 7], [12, 6], [9, 6]],
        [[7, 6], [4, 6], [4, 7]],
      ],
    );

  it("leaves room for the glow of a lamp on the right and on top, and of an LED on the left, at full brightness", () => {
    const c = edges();
    for (const width of WIDTHS) {
      const { view } = onPhone(c, RUN, width);
      for (const p of c.parts.filter((q) => q.type !== "cell")) {
        const r = glowRadius(p.type === "led", 1);
        const room = { left: p.x * G - r - view.x, top: p.y * G - r - view.y, right: view.x + view.w - p.x * G - r, bottom: view.y + view.h - p.y * G - r };
        expect({ width, part: p.type, cut: Object.entries(room).filter(([, v]) => v < -0.01) }).toEqual({ width, part: p.type, cut: [] });
      }
    }
  });

  it("keeps the same view whether the lamps are lit or not", () => {
    const lit = edges();
    // The wires in another order: the same drawing, but not one whose view has been worked out already.
    const dark = { ...lit, wires: [...lit.wires].reverse(), parts: lit.parts.map((p) => (p.type === "cell" ? { ...p, emf: 0 } : p)) };
    for (const width of WIDTHS) {
      const solved = (c: Circuit) => phoneView(scratch(), c, solve(c), { ...RUN, readings: "none" }, width, 1.15);
      expect(solved(dark)).toEqual(solved(lit));
    }
  });

  it("finds the part a finger just missed, the nearest one, and none out of reach", () => {
    const c = dense();
    expect(partNear(c, 8.2, 6.9, 1.5)?.label).toBe("R1");
    expect(partNear(c, 8.2, 7.1, 1.5)?.label).toBe("R2");
    expect(partNear(c, 18, 6, 1.5)).toBeNull();
    expect(partNear(c, 8, 6.6, 0)).toBeNull();
  });
});
