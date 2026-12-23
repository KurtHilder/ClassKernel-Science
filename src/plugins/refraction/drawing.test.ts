import { describe, expect, it } from "vitest";
import { written } from "../shared/writing.fixture";
import { drawScene } from "./drawing";
import { criticalAngle, fibreOf } from "./optics";
import { DEFAULT_PARAMS } from "./refractionStore";

const look = { screen: true, question: false };

/** Every arc and straight stroke a picture draws. */
function strokes(draw: (ctx: CanvasRenderingContext2D) => void) {
  const arcs: number[][] = [];
  const lines: number[][] = [];
  let from = [0, 0];
  const ctx: Record<string | symbol, unknown> = {
    arc: (...a: number[]) => arcs.push(a),
    moveTo: (x: number, y: number) => (from = [x, y]),
    lineTo: (x: number, y: number) => {
      lines.push([...from, x, y]);
      from = [x, y];
    },
    measureText: (s: string) => ({ width: s.length * 8 }),
  };
  draw(new Proxy(ctx, { get: (c, k) => (k in c ? c[k] : () => undefined) }) as unknown as CanvasRenderingContext2D);
  return { arcs, lines };
}

describe("the fibre's angle at the wall", () => {
  it("marks θ between the normal and the ray, inside the core", () => {
    let marked = 0;
    for (const core of [1.4, 1.5, 1.7])
      for (let entry = 5; entry <= 85; entry++) {
        const { arcs } = strokes((ctx) => drawScene(ctx, { ...DEFAULT_PARAMS, setup: "fibre", core, entry }, look));
        const arc = arcs.find((a) => a[2] === 30);
        if (!arc) continue; // too shallow to reach the wall within the fibre
        marked++;
        const [, y, , from, to] = arc;
        const f = fibreOf(entry, core, DEFAULT_PARAMS.cladding);
        const b = (f.inside * Math.PI) / 180;
        expect(y).toBeLessThan(300); // the light starts upwards: the first wall is always the upper one
        expect(to - from).toBeCloseTo((f.wall * Math.PI) / 180, 9);
        for (const end of [from, to]) expect(Math.sin(end)).toBeGreaterThan(0); // below the upper wall: in the core
        // One end along the normal, the other back along the ray towards where the light came from (down and left).
        expect(Math.cos(from)).toBeCloseTo(0, 9);
        expect([Math.cos(to), Math.sin(to)]).toEqual([expect.closeTo(-Math.cos(b), 9), expect.closeTo(Math.sin(b), 9)]);
      }
    expect(marked).toBeGreaterThan(200);
  });
});

describe("near the critical angle", () => {
  it("says close to it, with the angle, never that θ₂ is 90°", () => {
    let near = 0;
    for (const [top, bottom, n1, n2] of [["diamond", "air", 2.42, 1], ["glass", "air", 1.5, 1], ["water", "air", 1.33, 1], ["diamond", "glass", 2.42, 1.5]] as const)
      for (let angle = 0; angle <= 89; angle++) {
        const c = criticalAngle(n1, n2)!;
        const words = written((ctx) => drawScene(ctx, { ...DEFAULT_PARAMS, top, bottom, angle }, look)).map((l) => l.words);
        expect(words.join("|")).not.toContain("90°");
        const close = words.filter((w) => w.startsWith("Close to the critical angle"));
        if (angle < c && c - angle < 0.6) {
          near++;
          expect(close).toEqual([`Close to the critical angle, ${c.toFixed(1).replace(".", ",")}°`]);
        }
      }
    expect(near).toBeGreaterThan(0);
  });
  it("keeps those words clear of the refracted ray", () => {
    for (const [top, bottom, angle] of [["diamond", "air", 24], ["perspex", "air", 42], ["glass", "water", 62], ["diamond", "glass", 38]] as const) {
      const p = { ...DEFAULT_PARAMS, top, bottom, angle };
      const label = written((ctx) => drawScene(ctx, p, look)).find((l) => l.words.startsWith("Close to"))!;
      const [left, high] = label.corners[0];
      const [right, low] = label.corners[2];
      const rays = strokes((ctx) => drawScene(ctx, p, look)).lines.filter(([x1, y1]) => x1 === 500 && y1 === 300);
      for (const [x1, y1, x2, y2] of rays)
        for (let k = 0; k <= 200; k++) {
          const x = x1 + ((x2 - x1) * k) / 200;
          const y = y1 + ((y2 - y1) * k) / 200;
          expect(x > left && x < right && y > high && y < low).toBe(false);
        }
    }
  });
});

describe("no reflected ray where nothing reflects", () => {
  const fromCentre = (top: string, bottom: string, angle: number) =>
    strokes((ctx) => drawScene(ctx, { ...DEFAULT_PARAMS, top, bottom, angle }, look)).lines.filter(([x1, y1, x2, y2]) => x1 === 500 && y1 === 300 && x2 > 501 && y2 < 299);
  it("draws none between two of the same medium, and one otherwise", () => {
    for (const m of ["air", "water", "perspex", "glass", "diamond"])
      for (const angle of [1, 30, 60, 89]) expect(fromCentre(m, m, angle)).toEqual([]);
    expect(fromCentre("air", "glass", 40)).toHaveLength(1);
    const words = written((ctx) => drawScene(ctx, { ...DEFAULT_PARAMS, top: "water", bottom: "water", angle: 40 }, look)).map((l) => l.words);
    expect(words.join("")).not.toContain("θr");
  });
});

describe("a fibre entered at 0°", () => {
  it("says in the picture that the light never meets the wall", () => {
    for (const cladding of [1.3, 1.6]) {
      const words = written((ctx) => drawScene(ctx, { ...DEFAULT_PARAMS, setup: "fibre", entry: 0, core: 1.5, cladding }, look)).map((l) => l.words).join("|");
      expect(words).toContain("The light goes straight along the axis and never meets the wall");
      expect(words).not.toContain("total internal reflection");
      expect(words).not.toContain("leaks out");
    }
  });
});
