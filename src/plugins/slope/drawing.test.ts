import { describe, expect, it } from "vitest";
import { Label, cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { FBD_PANEL_H, FBD_PANEL_W, LastPlaces, drawFbds, drawOneFbd, drawSketch, fbdScene, layoutFor } from "./drawing";
import { BLOCK_LENGTH, DEFAULT_PARAMS, Motion, SlopeParams, forces, startMotion } from "./slope";

/** How the sketch writes the block's mass: turned how far, how wide, and how long the block is drawn. */
function massWritten(patch: Partial<SlopeParams>) {
  const p: SlopeParams = { ...DEFAULT_PARAMS, mass: 5, length: 4, start: 2, ...patch };
  const m = startMotion(p);
  const L = layoutFor(p);
  const found: Array<{ turned: number; width: number }> = [];
  const turns = [0];
  const canvas: Record<string | symbol, unknown> = {
    font: "",
    save: () => turns.push(turns[turns.length - 1]),
    restore: () => turns.pop(),
    rotate: (by: number) => (turns[turns.length - 1] += by),
    // Bold Arial's letters are a little over half as wide as they are high.
    measureText: (s: string) => ({ width: 0.55 * s.length * Number(/(\d+(\.\d+)?)px/.exec(String(canvas.font))?.[1]) }),
    fillText: (s: string) => {
      if (/^[\d,]+ kg$/.test(s)) found.push({ turned: Math.round((turns[turns.length - 1] * 180) / Math.PI), width: (canvas.measureText as (s: string) => { width: number })(s).width });
    },
  };
  const ctx = new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : () => undefined), set: (c, key, v) => ((c[key] = v), true) }) as unknown as CanvasRenderingContext2D;
  drawSketch(ctx, p, m, forces(p, m), L, { screen: true, angleValue: true, forces: false, velocity: false, labels: "symbols", question: false });
  expect(found).toHaveLength(1);
  return { ...found[0], block: BLOCK_LENGTH * L.scale };
}

describe("the block's mass in the sketch", () => {
  it.each([0, 30, 60])("is level on a slope of %i°", (angle) => {
    expect(massWritten({ angle }).turned).toBe(0);
  });

  it.each([5, 12.5, 100])("at 90° is written along the block, which is too narrow for it: %d kg", (mass) => {
    const { turned, width, block } = massWritten({ angle: 90, mass });
    expect(turned).toBe(-90);
    expect(width).toBeLessThan(block);
  });

  it("stays level at 90° where the block is drawn big enough, on a short slope", () => {
    expect(massWritten({ angle: 90, length: 1, start: 0.5 }).turned).toBe(0);
  });
});

/** Slopes from flat to upright, with and without the pulley, pushed and pulled from every side. */
function* slopes(): Generator<SlopeParams> {
  for (const setup of ["block", "pulley"] as const)
    for (let angle = 0; angle <= 90; angle += 5)
      for (const mass of [2, 12.5])
        for (const [force, forceAngle] of [[0, 0], [40, 0], [40, 30], [40, -20], [40, 85]])
          for (const forceDir of ["up", "down"] as const)
            yield { ...DEFAULT_PARAMS, setup, angle, mass, force, forceAngle, forceDir, length: 4, start: 2 };
}

const named = (p: SlopeParams) => `${p.setup}, ${p.angle}°, ${p.mass} kg, ${p.force} N ${p.forceDir} at ${p.forceAngle}°`;

describe.each([["phone", true], ["laptop", false]] as const)("the sketch on a %s", (_, small) => {
  const look = { screen: true, angleValue: true, forces: false, velocity: true, labels: "symbols", question: false } as const;
  const drawn = (p: SlopeParams, m: Motion, last?: LastPlaces) => written((ctx) => drawSketch(ctx, p, m, forces(p, m), layoutFor(p, small), look, last));
  const wrong = (p: SlopeParams, m: Motion, labels = drawn(p, m)) => {
    const { w, h } = layoutFor(p, small);
    expect(labels.length).toBeGreaterThan(1);
    return [...cutOff(labels, w, h).map((l) => `"${l}" is cut off`), ...onEachOther(labels)].map((l) => `${named(p)}, ${p.length} m, at ${m.x} m: ${l}`);
  };

  it("writes every label whole, and none on another", () => {
    for (const p of slopes()) for (const v of [0, 3.21]) expect(wrong(p, { ...startMotion(p), v })).toEqual([]);
  });

  // At the foot and the top the block, its force and three labels are in a corner of the picture.
  it.each([1, 10, 20])("does so anywhere on a slope of %d m", (length) => {
    for (const slope of slopes())
      if (slope.setup === "block" && slope.angle % 10 === 0)
        for (const start of [0, length / 2, length]) {
          const p = { ...slope, length, start };
          expect(wrong(p, { ...startMotion(p), v: -3.21 })).toEqual([]);
        }
  });

  it.each([70, 80, 90])("does so while a mass on the string goes down past the foot of a slope of %d°", (angle) => {
    for (const length of [1, 4]) {
      const p: SlopeParams = { ...DEFAULT_PARAMS, setup: "pulley", length, start: 0, angle, mass: 5, hangingMass: 16.5 };
      const last: LastPlaces = new Map();
      for (let i = 0; i <= 200; i++) {
        const m = { ...startMotion(p), x: (length * i) / 200, v: 3.21 };
        expect(wrong(p, m, drawn(p, m, last))).toEqual([]);
      }
    }
  });

  it.each([[4, 60, 12.5], [2, 80, 4]])("keeps the labels in place as the block slides past: %d m at %d°, %d kg", (length, angle, mass) => {
    const p: SlopeParams = { ...DEFAULT_PARAMS, setup: "block", length, start: 0, angle, mass, force: 40, forceAngle: -20, forceDir: "up" };
    const last: LastPlaces = new Map();
    // The labels move with the block, and now and then one hops aside for a line: some 10 times in all, not 25.
    const step = (length / 240) * layoutFor(p, small).scale;
    let before: Label[] = [];
    let hops = 0;
    for (let i = 0; i <= 240; i++) {
      const m = { ...startMotion(p), x: (length * i) / 240, v: 3.21 };
      const labels = drawn(p, m, last);
      expect(wrong(p, m, labels)).toEqual([]);
      for (const { words, corners } of labels) {
        const was = before.find((l) => l.words === words);
        if (was && Math.hypot(corners[0][0] - was.corners[0][0], corners[0][1] - was.corners[0][1]) > step + 6) hops++;
      }
      before = labels;
    }
    expect(hops).toBeLessThan(15);
  });
});

it("on a phone the force's arrow is whole, with the block at either end of the slope", () => {
  const whole = (p: SlopeParams) => {
    const L = layoutFor(p, true);
    const m = startMotion(p);
    const points: Array<[number, number]> = [];
    const canvas: Record<string | symbol, unknown> = { measureText: () => ({ width: 30 }) };
    // The arrow is all that is drawn in its colour, purple.
    canvas.moveTo = canvas.lineTo = (x: number, y: number) => canvas.strokeStyle === "#6a1b9a" && points.push([x, y]);
    const ctx = new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : () => undefined) }) as unknown as CanvasRenderingContext2D;
    drawSketch(ctx, p, m, forces(p, m), L, { screen: true, angleValue: true, forces: false, velocity: false, labels: "symbols", question: false });
    expect(points.length).toBeGreaterThan(3);
    return points.every(([x, y]) => x > 0 && y > 0 && x < L.w && y < L.h);
  };
  const cut: string[] = [];
  for (const slope of slopes())
    if (slope.setup === "block" && slope.force)
      for (const length of [1, 4, 20]) for (const start of [0, length]) if (!whole({ ...slope, length, start })) cut.push(`${named(slope)}, ${length} m, at ${start} m`);
  expect(cut).toEqual([]);
});

describe.each(["symbols", "words"] as const)("the labels of the force diagrams, in %s", (style) => {
  // Two forces can point the same way: on a flat surface, for one, F_g and F_g cos θ do.
  it.each(["page", "block", "resolved", "hanging"] as const)("lie clear of each other: %s", (which) => {
    const look = { screen: true, labels: style, sizes: true };
    for (const p of slopes()) {
      const m = startMotion(p);
      const f = forces(p, m);
      const { w, h } = which === "page" ? fbdScene(p, "column") : { w: FBD_PANEL_W, h: FBD_PANEL_H };
      const labels = written((ctx) => (which === "page" ? drawFbds(ctx, p, f, m, look, "column") : drawOneFbd(ctx, p, f, m, { ...look, big: true }, which)));
      expect([...cutOff(labels, w, h), ...onEachOther(labels)].map((l) => `${named(p)}: ${l}`)).toEqual([]);
    }
  });
});

it.each(["symbols", "words"] as const)("the dashed axes of the resolved diagram are there, and stop short of every label, in %s", (style) => {
  const look = { screen: true, labels: style, sizes: true };
  for (const p of slopes()) {
    const m = startMotion(p);
    const f = forces(p, m);
    for (const draw of [(ctx: CanvasRenderingContext2D) => drawFbds(ctx, p, f, m, look), (ctx: CanvasRenderingContext2D) => drawFbds(ctx, p, f, m, look, "column"), (ctx: CanvasRenderingContext2D) => drawOneFbd(ctx, p, f, m, { ...look, big: true }, "resolved")]) {
      // Only what is stroked in the axes' grey.
      const { labels, lines } = drawn((ctx) =>
        draw(
          new Proxy(ctx, {
            get: (c, key) => (key === "stroke" ? () => c.strokeStyle === "#9aa4ae" && c.stroke() : Reflect.get(c, key)),
            set: (c, key, v) => Reflect.set(c, key, v),
          }),
        ),
      );
      expect(lines.length).toBeGreaterThanOrEqual(2);
      expect(struck(labels, lines, 0).map((l) => `${named(p)}: ${l}`)).toEqual([]);
    }
  }
});

describe.each([["laptop", false], ["phone", true]] as const)("the arrows on the block on a %s", (_, small) => {
  // The colours of the five forces' arrows. The velocity's is another.
  const colours = ["#1565c0", "#2e7d32", "#c62828", "#6a1b9a", "#e65100"];

  /** Is every point of every force's arrow, its head too, inside the picture? */
  const whole = (p: SlopeParams, m: Motion, forcesShown: boolean) => {
    const L = layoutFor(p, small, forcesShown);
    let path: Array<[number, number]> = [];
    let seen = 0;
    let inside = true;
    const paint = (colour: unknown) => {
      if (!colours.includes(String(colour))) return;
      seen += path.length;
      inside &&= path.every(([x, y]) => x >= 0 && y >= 0 && x <= L.w && y <= L.h);
    };
    const canvas: Record<string | symbol, unknown> = {
      measureText: () => ({ width: 30 }),
      beginPath: () => (path = []),
      moveTo: (x: number, y: number) => path.push([x, y]),
      lineTo: (x: number, y: number) => path.push([x, y]),
      stroke: () => paint(canvas.strokeStyle),
      fill: () => paint(canvas.fillStyle),
    };
    const ctx = new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : () => undefined) }) as unknown as CanvasRenderingContext2D;
    drawSketch(ctx, p, m, forces(p, m), L, { screen: true, angleValue: true, forces: forcesShown, velocity: false, labels: "symbols", question: false });
    if (forcesShown || (p.setup === "block" && p.force > 0)) expect(seen).toBeGreaterThan(3);
    return inside;
  };

  it.each([["with the forces shown", true], ["without them", false]])("are whole with the block at either end of the slope, %s", (__, forcesShown) => {
    const cut: string[] = [];
    for (const slope of slopes())
      for (const length of [1, 4, 20])
        for (const x of [BLOCK_LENGTH / 2, length - BLOCK_LENGTH / 2])
          for (const v of [0, 3.21, -3.21]) {
            const p = { ...slope, length };
            // With a string that holds, the block can't reach everywhere: cut, it can.
            if (!whole(p, { ...startMotion(p), x, v, cut: p.setup === "pulley" }, forcesShown)) cut.push(`${named(p)}, ${length} m, at ${x} m, ${v} m/s`);
          }
    expect(cut.slice(0, 3)).toEqual([]);
  });
});

it("on a laptop the mass is written beside the block while its forces are drawn, clear of every arrow", () => {
  for (const p of slopes()) {
    const m = { ...startMotion(p), v: 3.21 };
    const L = layoutFor(p, false, true);
    const { labels, lines } = drawn((ctx) => drawSketch(ctx, p, m, forces(p, m), L, { screen: true, angleValue: true, forces: true, velocity: true, labels: "symbols", question: false }));
    const mass = labels.find((l) => l.words === `${String(p.mass).replace(".", ",")} kg`)!;
    expect(`${named(p)}: ${[...cutOff([mass], L.w, L.h), ...struck([mass], lines, 0), ...onEachOther(labels).filter((pair) => pair.includes(mass.words))]}`).toBe(`${named(p)}: `);
  }
});
