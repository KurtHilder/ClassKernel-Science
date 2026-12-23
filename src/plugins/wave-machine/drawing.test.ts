import { describe, expect, it } from "vitest";
import { written } from "../shared/writing.fixture";
import { GRAPH_H, GRAPH_W, SMALL_H, SMALL_W, drawGraph } from "./drawing";
import { displacementAt, startState } from "./waveModel";
import { DEFAULT_PARAMS } from "./waveStore";

const look = { screen: true, question: false, labels: false, parts: false, values: true };
const p = DEFAULT_PARAMS;

/** The graph against time at moment t: the marks along the time axis, and the curve's points. */
function graph(t: number, small: boolean) {
  // The default wave at the red particle, noted 100 times a second over the last 10 s.
  const history: Array<[number, number]> = [];
  for (let k = Math.ceil((t - 10) * 100); k <= t * 100; k++) history.push([k / 100, displacementAt({ ...startState(), phase: Math.PI * (k / 100), front: 10 }, p, p.mark)]);
  let curve: number[][] = [];
  let path: number[][] = [];
  const spy = (ctx: CanvasRenderingContext2D) =>
    new Proxy(ctx, {
      get: (c, key) => {
        if (key === "beginPath") return () => (path = []);
        if (key === "moveTo" || key === "lineTo") return (x: number, y: number) => path.push([x, y]);
        if (key === "stroke") return () => (path.length > curve.length ? (curve = path) : null);
        return Reflect.get(c, key);
      },
    });
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const labels = written((ctx) => drawGraph(spy(ctx), { kind: "time", p, s: { ...startState(), t }, history }, look, small));
  // The numbers in the row under the plot.
  const marks = labels.filter((l) => /^\d+$/.test(l.words) && l.corners[0][1] > H / 2).map((l) => ({ s: Number(l.words), x: (l.corners[0][0] + l.corners[1][0]) / 2 }));
  return { marks: marks.filter((m) => m.x > 30), curve, right: W - (small ? 26 : 50), left: small ? 62 : 90 };
}

describe("the graph against time after 10 s", () => {
  it("has its crests where 5, 7, 9 … s are marked, and keeps the curve in the frame", () => {
    let checked = 0;
    for (let n = 0; n < 100; n++) {
      // 100 moments spread unevenly between 10 and 200 s.
      const t = 10 + ((n * 61.803398875) % 190);
      for (const small of [false, true]) {
        const { marks, curve, left, right } = graph(t, small);
        const xs = curve.map(([x]) => x);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(left - 1e-6);
        expect(Math.max(...xs)).toBeLessThanOrEqual(right + 1e-6);
        const top = Math.min(...curve.map(([, y]) => y));
        const crests = curve.filter(([, y], k) => k > 0 && k + 1 < curve.length && y <= top + 0.01 && y <= curve[k - 1][1] && y < curve[k + 1][1]).map(([x]) => x);
        // Every odd second from 5 s on is a crest of this wave.
        for (const m of marks.filter((mark) => mark.s % 2 === 1)) {
          const inside = m.x > left + 6 && m.x < curve[curve.length - 1][0] - 6;
          if (!inside) continue;
          checked++;
          expect(Math.min(...crests.map((x) => Math.abs(x - m.x)))).toBeLessThan(1);
        }
        for (const x of crests) if (!small) expect(Math.min(...marks.map((m) => Math.abs(x - m.x)))).toBeLessThan(1);
      }
    }
    expect(checked).toBeGreaterThan(400);
  });
});
