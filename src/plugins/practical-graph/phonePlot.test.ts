import { describe, expect, it } from "vitest";
import { cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { SMALL_PLOT_W, phonePlot } from "./phonePlot";
import { DEFAULT_PLOT, PlotSettings, Reading, computePlotLayout, fitLine, numbered, paintPlot } from "./plot";

/** 336 pixels wide on a phone of 390. */
const PIXELS = 336 / SMALL_PLOT_W;

function onPhone(readings: Reading[], v: PlotSettings) {
  const seen: Array<ReturnType<typeof phonePlot>> = [];
  const picture = drawn((ctx) => {
    seen.push(phonePlot(ctx, readings, v));
    seen[0].paint();
  });
  return { layout: seen[0].layout, ...picture };
}

const of = (...pairs: Array<[number, number]>): Reading[] => pairs.map(([x, y]) => ({ x, y }));
const many = (n: number, f: (i: number) => [number, number]) => of(...Array.from({ length: n }, (_, i) => f(i)));

const READINGS: Array<[string, Reading[]]> = [
  ["Ohm's law", of([0.1, 0.55], [0.2, 0.98], [0.3, 1.53], [0.4, 1.97], [0.5, 2.55], [0.6, 3.01])],
  ["one reading", of([2, 5])],
  ["one at the origin", of([0, 0])],
  ["two readings", of([1, 2], [3, 8])],
  ["forty readings", many(40, (i) => [i * 2.5, 100 - i * i * 0.05])],
  ["all the same x", of([3, 1], [3, 2], [3, 5])],
  ["all the same y", of([1, 4], [2, 4], [5, 4])],
  ["negative values", of([-20, -150], [-5, -30], [10, 90], [25, 210])],
  ["only negative", of([-900, -0.4], [-700, -0.3], [-450, -0.12])],
  ["very small", of([0.000012, 0.000002], [0.000024, 0.0000041], [0.000036, 0.000006])],
  ["very big", of([250000, 1250000], [500000, 2400000], [1000000, 5100000])],
  ["big against small", of([0.0012, 98000], [0.0024, 101300], [0.0036, 104000])],
  ["far from zero", of([1012.5, 293], [1013.1, 295], [1014.2, 299])],
  ["a steep fall", of([0, 1000], [1, 10], [2, 0.1])],
];

const LONG = { title: "The potential difference across a resistor against the current through it, for the second practical", xLabel: "Current through the resistor, measured with the multimeter", xUnit: "mA", yLabel: "Potential difference across the resistor and the wires, measured with the voltmeter", yUnit: "V" };
const OHM = { title: "Potential difference against current", xLabel: "Current", xUnit: "A", yLabel: "Potential difference", yUnit: "V" };
const SHEETS: Array<[string, Partial<PlotSettings>]> = [
  ["no names", {}],
  ["Ohm's names", OHM],
  ["long names", LONG],
  ["units alone", { xUnit: "kg·m⁻³", yUnit: "kg·m²·s⁻²" }],
  ["a word without an end", { title: "W".repeat(60), xLabel: "x".repeat(90), yLabel: "y".repeat(90), yUnit: "N" }],
  ["not from zero", { ...OHM, startAtZero: false }],
  ["through the origin", { ...OHM, throughOrigin: true }],
  ["no line", { ...OHM, showFit: false }],
  ["no gradient, no grid", { ...LONG, showStats: false, showGrid: false }],
  ["the widest and lowest sheet", { ...LONG, widthMm: 250, heightMm: 50 }],
  ["the narrowest and highest", { ...LONG, widthMm: 60, heightMm: 250, startAtZero: false }],
];
const sheet = (patch: Partial<PlotSettings>): PlotSettings => ({ ...DEFAULT_PLOT, ...patch });

describe("on a phone", () => {
  it.each(SHEETS)("the lettering is big enough, whole, and clear of other lettering and of lines, whatever the readings: %s", (_, patch) => {
    for (const [name, readings] of READINGS) {
      const { layout, labels, lines } = onPhone(readings, sheet(patch));
      expect(labels.filter((l) => l.size * PIXELS < 10).map((l) => l.words), name).toEqual([]);
      expect(cutOff(labels, layout.width, layout.height), name).toEqual([]);
      expect(onEachOther(labels), name).toEqual([]);
      expect(struck(labels, lines, 0.5), name).toEqual([]);
      expect(layout.plotW, name).toBeGreaterThan(190);
      expect(layout.height, name).toBeLessThan(1.9 * layout.width);
    }
  });

  it("says what the saved graph says, but for numbers there's no room for", () => {
    const letters = (labels: Array<{ words: string }>) => labels.flatMap((l) => l.words.split(/[\s·]+/)).filter((w) => w && !/^[-−\d,]+$/.test(w)).sort();
    for (const [sheetName, patch] of SHEETS.filter(([name]) => name !== "a word without an end"))
      for (const [name, readings] of READINGS) {
        const v = sheet(patch);
        const saved = written((ctx) => paintPlot(ctx, readings, v, computePlotLayout(readings, v)));
        expect(letters(onPhone(readings, v).labels), `${sheetName}, ${name}`).toEqual(letters(saved));
      }
  });

  it("the crosses and the line stand at their values on the axes", () => {
    for (const [name, readings] of READINGS) {
      const { layout, lines } = onPhone(readings, sheet({ ...OHM, pointColor: "#1b2733" }));
      const { xScale: xs, yScale: ys } = layout;
      const x = (at: number) => xs.min + ((at - layout.left) / layout.plotW) * (xs.max - xs.min);
      const y = (at: number) => ys.min + ((layout.top + layout.plotH - at) / layout.plotH) * (ys.max - ys.min);
      const crosses = lines.slice(-2 * readings.length).filter((_, i) => i % 2 === 0);
      crosses.forEach(([x1, y1, x2, y2], i) => {
        expect(Math.abs(x((x1 + x2) / 2) - readings[i].x) / (xs.max - xs.min), name).toBeLessThan(1e-9);
        expect(Math.abs(y((y1 + y2) / 2) - readings[i].y) / (ys.max - ys.min), name).toBeLessThan(1e-9);
      });
      const fit = fitLine(readings);
      const [x1, y1, x2, y2] = lines[lines.length - 2 * readings.length - 1];
      if (fit && layout.fit) for (const [a, b] of [[x1, y1], [x2, y2]]) expect(Math.abs(y(b) - (fit.gradient * x(a) + fit.intercept)) / (ys.max - ys.min), name).toBeLessThan(1e-9);
    }
  });

  it("cuts a word that is wider than the picture into pieces, and loses none of it", () => {
    const { labels } = onPhone(READINGS[0][1], sheet({ title: "W".repeat(60), xLabel: "x".repeat(90) }));
    const all = labels.map((l) => l.words).join("");
    expect([all.split("W").length - 1, all.split("x").length - 1]).toEqual([60, 90]);
  });

  it("leaves numbers out evenly, and never the 0", () => {
    expect(numbered([-3, -2, -1, 0, 1, 2, 3, 4], 2)).toEqual([-2, 0, 2, 4]);
    expect(numbered([5, 6, 7, 8, 9], 3)).toEqual([5, 8]);
    expect(numbered([0, 1, 2], 1)).toEqual([0, 1, 2]);
  });

  it("the gradient and the intercept share a line, and R² and n the next", () => {
    const { labels } = onPhone(READINGS[0][1], sheet({ ...OHM, xUnit: "m·s⁻²" }));
    expect(labels.map((l) => l.words).filter((w) => w.includes(" = "))).toEqual(["gradient = 4,99 V·m⁻¹·s²   ·   intercept = 0,02 V", "R² = 0,9986   ·   n = 6"]);
  });
});

describe("on a laptop and in the saved graph", () => {
  const SIZES: Array<[number, number]> = [[160, 115], [250, 50], [60, 250], [80, 60], [60, 50]];
  const onLaptop = (readings: Reading[], v: PlotSettings) => drawn((ctx) => paintPlot(ctx, readings, v, computePlotLayout(readings, v)));

  it.each(READINGS)("every name and number is whole, and clear of the others and of the lines: %s", (_, readings) => {
    for (const [name, patch] of SHEETS)
      for (const [widthMm, heightMm] of SIZES) {
        const v = sheet({ ...patch, widthMm, heightMm });
        const { width, height } = computePlotLayout(readings, v);
        const { labels, lines } = onLaptop(readings, v);
        expect([cutOff(labels, width, height), onEachOther(labels), struck(labels, lines, 0)], `${name}, ${widthMm} × ${heightMm} mm`).toEqual([[], [], []]);
      }
  });

  it("writes a minus, not a hyphen, before a negative number", () => {
    const words = onLaptop(of([-20, -150], [-5, -30], [10, 90]), sheet(OHM)).labels.map((l) => l.words).join(" ");
    expect(words).toMatch(/−100/);
    expect(words).not.toMatch(/-\d/);
  });
});
