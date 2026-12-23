import { describe, expect, it } from "vitest";
import { Area, Point, labeller, mapOf } from "./labels";
import { cutOff, onEachOther, written } from "./writing.fixture";

/** The same "random" numbers in every run. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe("the free place nearest to a point", () => {
  it("is free, and no other free place is nearer", () => {
    const rand = random(7);
    for (let round = 0; round < 60; round++) {
      const [w, h, W, H] = [20 + rand() * 60, 12 + rand() * 16, 200, 160];
      const map = mapOf([10, 10, 10 + W, 10 + H]);
      // Boxes and level or upright lines, so that this test can tell by itself which squares they are in.
      const full = new Set<string>();
      const boxes = Array.from({ length: 1 + Math.floor(rand() * 9) }, (): Area => {
        const [l, t] = [10 + rand() * W, 10 + rand() * H];
        const thin = rand() < 0.5;
        return [l, t, l + (thin ? 0 : rand() * 60), t + rand() * 60];
      });
      for (const [l, t, r, b] of boxes) {
        if (l === r) map.line([[l, t], [l, b]]);
        else map.box([l, t, r, b]);
        for (let x = Math.floor((l - 10) / 4); x <= Math.floor((r - 10) / 4); x++) for (let y = Math.floor((t - 10) / 4); y <= Math.floor((b - 10) / 4); y++) full.add(`${x} ${y}`);
      }
      const points = Array.from({ length: 1 + Math.floor(rand() * 3) }, (): Point => [rand() * 220, rand() * 180]);
      const [wide, high] = [Math.ceil(w / 4), Math.ceil(h / 4)];
      let least = Infinity;
      for (let r = 0; r + high <= H / 4; r++)
        for (let c = 0; c + wide <= W / 4; c++) {
          if (Array.from({ length: wide * high }, (_, k) => `${c + (k % wide)} ${r + Math.floor(k / wide)}`).some((square) => full.has(square))) continue;
          const [x, y] = [10 + (c + wide / 2) * 4, 10 + (r + high / 2) * 4];
          points.forEach(([px, py], i) => {
            const away = Math.hypot(Math.max(0, Math.abs(px - x) - w / 2), Math.max(0, Math.abs(py - y) - h / 2));
            least = Math.min(least, away + 0.05 * (Math.abs(px - x) + Math.abs(py - y)) + 2 * i);
          });
        }
      const found = map.nearest(w, h, points);
      if (least === Infinity) {
        expect(found).toBeNull();
        continue;
      }
      const [x, y] = found!.at;
      const which = points.indexOf(found!.to);
      expect(found!.away + 0.05 * (Math.abs(found!.to[0] - x) + Math.abs(found!.to[1] - y)) + 2 * which).toBeCloseTo(least, 6);
      for (const [l, t, r, b] of boxes) expect(x - w / 2 < r && l < x + w / 2 && y - h / 2 < b && t < y + h / 2).toBe(false);
    }
  });

  it("is nowhere on a map that is full", () => {
    const map = mapOf([0, 0, 100, 100]);
    expect(map.nearest(30, 20, [[50, 50]])!.at).toEqual([48, 50]);
    map.box([0, 0, 100, 100]);
    expect(map.nearest(30, 20, [[50, 50]])).toBeNull();
  });
});

describe("labels in a crowded graph", () => {
  const AREA: Area = [40, 20, 400, 300];
  const curve = Array.from({ length: 300 }, (_, i): Point => [40 + i * 1.2, 160 + 90 * Math.sin(i / 14)]);
  /** Draws the labels, and gives back each thin line too. */
  function draw(names: Array<[string, Point[]]>, lines: Point[][]) {
    const thin: Point[][] = [];
    let path: Point[] = [];
    const labels = written((ctx) => {
      const seen: Record<string, unknown> = {
        beginPath: () => (path = []),
        moveTo: (x: number, y: number) => path.push([x, y]),
        lineTo: (x: number, y: number) => path.push([x, y]),
        stroke: () => thin.push(path),
      };
      const write = labeller(new Proxy(ctx, { get: (c, key) => seen[String(key)] ?? Reflect.get(c, key), set: (c, key, v) => Reflect.set(c, key, v) }), AREA, lines);
      for (const [words, points] of names) write(words, points, 14, "#000");
    });
    return { labels, thin };
  }
  const areaOf = (corners: Point[]): Area => [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))];

  it("are whole, clear of the curve and of each other, and near what they name", () => {
    const names = [40, 90, 95, 170, 171, 172, 280].map((i): [string, Point[]] => [`point ${i}`, [curve[i]]]);
    const { labels, thin } = draw(names, [curve]);
    expect(labels.map((l) => l.words)).toEqual(names.map(([words]) => words));
    expect({ cut: cutOff(labels, 400, 300), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
    let far = 0;
    labels.forEach(({ corners }, k) => {
      const [l, t, r, b] = areaOf(corners);
      expect(l > AREA[0] && t > AREA[1] && r < AREA[2] && b < AREA[3]).toBe(true);
      for (const [x, y] of curve) expect(x > l - 2 && x < r + 2 && y > t - 2 && y < b + 2).toBe(false);
      const [px, py] = names[k][1][0];
      const away = Math.hypot(Math.max(l - px, 0, px - r), Math.max(t - py, 0, py - b));
      expect(away).toBeLessThan(80);
      if (away < 26) return;
      // From further off a thin line runs from the label to its point.
      far++;
      expect(thin.some(([from, to]) => Math.hypot(to[0] - px, to[1] - py) < 5 && Math.hypot(Math.max(l - from[0], 0, from[0] - r), Math.max(t - from[1], 0, from[1] - b)) < 9)).toBe(true);
    });
    expect(far).toBeGreaterThan(0);
    expect(thin.length).toBeGreaterThanOrEqual(far);
  });

  it("are left out only when there is no room at all", () => {
    const lines = Array.from({ length: 30 }, (_, i): Point[] => [[40, 20 + i * 10], [400, 20 + i * 10]]);
    expect(draw([["no room", [curve[9]]]], lines).labels).toEqual([]);
    expect(draw([["room", [curve[9]]]], lines.slice(0, -4)).labels.map((l) => l.words)).toEqual(["room"]);
  });
});
