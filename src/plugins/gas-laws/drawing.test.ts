import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Label, cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { GraphData, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawApparatus, drawGraph } from "./drawing";
import { DEFAULT_PARAMS, GasParams, LIMITS, Law, stateOf, takeReading } from "./gasModel";
import { MAX_READINGS } from "./gasStore";

const PHONE = { screen: true, question: false, particles: true, small: true, values: true };
const LAWS: Law[] = ["boyle", "charles", "pressure"];

/** Each law's settings from one end of the sliders to the other. */
function* settings(law: Law): Generator<GasParams> {
  for (const temp of [0, 7, 25, 60, 100])
    for (const n of [LIMITS.n[0], DEFAULT_PARAMS.n, LIMITS.n[1]])
      for (let volume = LIMITS.volume[0]; volume <= LIMITS.volume[1]; volume += law === "charles" ? 45 : 1) yield { ...DEFAULT_PARAMS, law, temp, n, volume };
}

const middle = ({ corners }: Label) => [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];

describe("on a phone", () => {
  const apparatus = (g: GasParams, question = false) => drawn((ctx) => drawApparatus(ctx, g, stateOf(g), [], { ...PHONE, question }));

  it.each(LAWS)("the apparatus's lettering is big enough, whole, and clear of other lettering and of lines, at every setting: %s", (law) => {
    // 336 pixels wide on a phone of 390.
    const pixels = 336 / SMALL_APP_W;
    for (const g of settings(law)) {
      const { labels, lines } = apparatus(g);
      const wrong = [cutOff(labels, SMALL_APP_W, SMALL_APP_H), onEachOther(labels), struck(labels, lines, 1.5), labels.filter((l) => l.size * pixels < 10).map((l) => l.words)];
      expect(wrong, `${g.temp} °C ${g.volume} cm³ ${g.n} mol`).toEqual([[], [], [], []]);
    }
  });

  it("says everything that the laptop's picture says", () => {
    const words = (g: GasParams, small: boolean, question: boolean) =>
      written((ctx) => drawApparatus(ctx, g, stateOf(g), [], { ...PHONE, small, question }))
        .flatMap((l) => l.words.replace(":", "").split(" "))
        .filter((w) => w)
        .sort();
    for (const law of LAWS)
      for (const question of [false, true]) {
        const g = { ...DEFAULT_PARAMS, law };
        expect(words(g, true, question), law).toEqual(words(g, false, question));
        expect(words(g, true, question).includes("constant"), law).toBe(!question);
      }
  });

  it("the scales' numbers stand at their marks, and the plunger's face at the volume", () => {
    for (const law of LAWS)
      for (const g of settings(law)) {
        const { labels, lines } = apparatus(g);
        const flat = lines.filter(([, y1, , y2]) => y1 === y2);
        const numbers = labels.filter((l) => /^\d+$/.test(l.words) && l.size === 14);
        expect(numbers.length).toBe(11);
        const marked = numbers.filter((l) => flat.some(([x1, y, x2]) => Math.abs(y - middle(l)[1]) < 0.01 && Math.min(Math.abs(x1 - l.corners[1][0]), Math.abs(x2 - l.corners[1][0]), Math.abs(x1 - l.corners[0][0]), Math.abs(x2 - l.corners[0][0])) < 8));
        expect(marked.length).toBe(11);
        // The rod ends 12 units above the plunger's face; the marks for 20 and 40 cm³ say where that is on the scale.
        const [y20, y40] = ["20", "40"].map((w) => middle(numbers.filter((l) => l.words === w).sort((a, b) => b.corners[0][0] - a.corners[0][0])[0])[1]);
        const rod = lines.filter(([x1, y1, x2, y2]) => x1 === x2 && Math.abs(y2 - y1) === 198);
        expect(rod.length).toBe(2);
        const face = Math.max(rod[0][1], rod[0][3]) + 12;
        expect(20 + ((face - y20) / (y40 - y20)) * 20).toBeCloseTo(stateOf(g).V, 6);
      }
  });

  it("the graph's lettering is whole, and clear of other lettering and of the lines, with a full table of readings", () => {
    const pixels = 336 / SMALL_W;
    for (const law of LAWS)
      for (const kind of ["first", "second"] as const)
        for (const errors of [false, true])
          for (const n of [LIMITS.n[0], DEFAULT_PARAMS.n, LIMITS.n[1]])
            for (const volume of [10, 45, 100])
              for (const count of [0, 2, MAX_READINGS]) {
                const params: GasParams = { ...DEFAULT_PARAMS, law, n, volume, errors };
                const all = Array.from({ length: count }, (_, i) => {
                  const share = count > 1 ? i / (count - 1) : 0;
                  return takeReading({ ...params, ...(law === "boyle" ? { volume: 10 + 90 * share } : { temp: 100 * share }) }, i);
                });
                const d: GraphData = { law, kind, readings: all, state: stateOf(params), params, theory: true };
                const { labels, lines } = drawn((ctx) => drawGraph(ctx, d, PHONE, true));
                const when = `${law} ${kind} ${n} mol ${volume} cm³, ${count} readings${errors ? " with errors" : ""}`;
                expect(Math.min(...labels.map((l) => l.size)) * pixels, when).toBeGreaterThanOrEqual(9);
                expect(cutOff(labels, SMALL_W, SMALL_H), when).toEqual([]);
                expect(onEachOther(labels), when).toEqual([]);
                const zero = labels.filter((l) => /^−2\d\d °C$/.test(l.words));
                expect(zero.length, when).toBe(law !== "boyle" && kind === "first" && count > 1 ? 1 : 0);
                // Not the faint lines of the grid behind them: those run from edge to edge.
                const ink = lines.filter(([x1, y1, x2, y2]) => x1 !== x2 && y1 !== y2);
                expect(struck(zero, ink, 1), when).toEqual([]);
                // One 0 a graph with its axis inside, under the axis; else one at each axis's end.
                const [zeros, inside] = [labels.filter((l) => l.words === "0"), law !== "boyle" && kind === "first"];
                expect(zeros.length, when).toBe(inside ? 1 : 2);
                expect(middle(zeros[0])[1] > SMALL_H - 50, when).toBe(true);
              }
  });

  it("teacher mode gives the picture its own shape", () => {
    expect(readFileSync(new URL("./gas-laws.css", import.meta.url), "utf8")).toContain(`aspect-ratio: ${SMALL_APP_W} / ${SMALL_APP_H}`);
  });
});

describe("on a laptop", () => {
  const LAPTOP = { ...PHONE, small: false };

  it.each(LAWS)("the apparatus's lettering is clear of other lettering and of lines at every setting: %s", (law) => {
    for (const g of settings(law)) {
      const { labels, lines } = drawn((ctx) => drawApparatus(ctx, g, stateOf(g), [], LAPTOP));
      expect([onEachOther(labels), struck(labels, lines, 1.5)], `${g.temp} °C ${g.volume} cm³ ${g.n} mol`).toEqual([[], []]);
    }
  });

  it("absolute zero stands beside its point, clear of the line to it, and the 0 of an axis inside the graph under it", () => {
    for (const small of [false, true])
      for (const law of ["charles", "pressure"] as const)
        for (const errors of [false, true])
          for (const n of [LIMITS.n[0], DEFAULT_PARAMS.n, LIMITS.n[1]])
            for (const volume of [10, 45, 100])
              for (const count of [2, MAX_READINGS]) {
                const params: GasParams = { ...DEFAULT_PARAMS, law, n, volume, errors };
                const readings = Array.from({ length: count }, (_, i) => takeReading({ ...params, temp: (100 * i) / (count - 1) }, i));
                const { labels, lines } = drawn((ctx) => drawGraph(ctx, { law, kind: "first", readings, state: stateOf(params), params, theory: true }, LAPTOP, small));
                const when = `${law} ${n} mol ${volume} cm³, ${count} readings`;
                const zero = labels.filter((l) => /^−2\d\d °C$/.test(l.words));
                expect(zero.length, when).toBe(1);
                expect(struck(zero, lines.filter(([x1, y1, x2, y2]) => x1 !== x2 && y1 !== y2), 1), when).toEqual([]);
                const zeros = labels.filter((l) => l.words === "0");
                expect(zeros.length, when).toBe(1);
                expect(middle(zeros[0])[1], when).toBeGreaterThan(middle(zero[0])[1]);
              }
  });
});
