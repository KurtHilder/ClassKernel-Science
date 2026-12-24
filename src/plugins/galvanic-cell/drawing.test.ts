import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { Area, CellState, DEFAULT_STATE, ELECTROLYTES, FLOOR, HALF_CELLS, Side, advance, amountText, analyse, sideFor, termText, variableTerms, voltsText } from "./cell";
import { CellAnimator, SMALL_SCENE_W, buildScene, inSmallBeaker, layoutFor, smallLayout, smallSceneH, belowKey } from "./drawing";
import { formatNumber } from "../numbers";

/** A random number that is the same every time. */
function seeded() {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** The cell after a few seconds on screen, ready to draw on a phone. */
function onScreen(state: CellState, showAnswers = true, discharged = 0, frames = 30) {
  const a = analyse(state);
  const scene = buildScene(state, a, { showAnswers, discharged });
  const animator = new CellAnimator(seeded());
  for (let i = 0; i < frames; i++) animator.update(1 / 60, scene);
  const draw = (ctx: CanvasRenderingContext2D) => animator.draw(ctx, scene, true);
  const species = Math.max(scene.left.solutes.length, scene.right.solutes.length);
  return { a, scene, draw, height: smallSceneH(species) };
}

/** What the picture of this cell has to say, worked out from the chemistry. */
function expected(state: CellState, showAnswers: boolean): string[] {
  const a = analyse(state);
  const list = [`T = ${formatNumber(state.temperature, 2)} K (${formatNumber(state.temperature - 273, 2)} °C)`, "V", showAnswers ? voltsText(a.reading, 2).replace("+", "") : "?"];
  for (const side of ["left", "right"] as Side[]) {
    const cell = side === a.cathodeSide ? a.cathode : a.anode;
    list.push(`${cell.electrode}(s)`);
    if (showAnswers) list.push(side === a.cathodeSide ? "Cathode (+) · reduction" : "Anode (−) · oxidation");
    for (const t of variableTerms(cell)) list.push(termText({ ...t, coef: 1 }), amountText(t, state[side].amounts));
  }
  if (!state.saltBridge) list.push("No salt bridge: the circuit is open");
  else {
    const el = ELECTROLYTES.find((e) => e.id === state.electrolyte)!;
    list.push(`Salt bridge (${el.formula})`);
    const right = a.anodeSide === "left";
    if (showAnswers && a.running) list.push(right ? `${el.cation} →` : `← ${el.cation}`, right ? `← ${el.anion}` : `${el.anion} →`);
    if (a.flat) list.push("Flat: the reaction is at equilibrium");
    else if (a.polarityReversed && showAnswers) list.push("Polarity reversed by the concentrations");
  }
  if (state.load) list.push(showAnswers && state.saltBridge ? `${formatNumber(state.loadOhms, 2)} Ω load: I = ${formatNumber(a.current * 1000, 2)} mA` : `${formatNumber(state.loadOhms, 2)} Ω load connected`);
  if (showAnswers && a.running) list.push("e⁻");
  return list.sort();
}

type Box = [number, number, number, number];
const boxOf = ({ corners }: Label): Box => [corners[0][0], corners[0][1], corners[2][0], corners[2][1]];

/** Everything inked with straight lines (edges, arrowheads, the ions' signs), and every circle. */
function inked(draw: (ctx: CanvasRenderingContext2D) => void) {
  const segments: Array<{ from: [number, number]; to: [number, number]; half: number }> = [];
  const circles: Array<{ x: number; y: number; r: number; fill: string }> = [];
  let path: Array<Array<[number, number]>> = [];
  const state: Record<string | symbol, unknown> = { lineWidth: 1, fillStyle: "" };
  const ink = (half: number) => {
    for (const run of path) for (let i = 1; i < run.length; i++) segments.push({ from: run[i - 1], to: run[i], half });
  };
  const rect = (x: number, y: number, w: number, h: number): Array<[number, number]> => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  Object.assign(state, {
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([[x, y]]),
    lineTo: (x: number, y: number) => path[path.length - 1].push([x, y]),
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => path[path.length - 1].push([x, y]),
    closePath: () => path[path.length - 1].push(path[path.length - 1][0]),
    arc: (x: number, y: number, r: number) => circles.push({ x, y, r, fill: "" }),
    stroke: () => ink(Number(state.lineWidth) / 2),
    fill: () => {
      ink(0);
      if (circles.length) circles[circles.length - 1].fill ||= String(state.fillStyle);
    },
    strokeRect: (x: number, y: number, w: number, h: number) => (path = [rect(x, y, w, h)]) && ink(Number(state.lineWidth) / 2),
    measureText: (s: string) => ({ width: s.length * 9 }),
  });
  draw(new Proxy(state, { get: (s, key) => (key in s ? s[key] : () => undefined) }) as unknown as CanvasRenderingContext2D);
  return { segments, circles };
}

/** How far a segment is from a box, 0 if it goes through it. */
function gap([x1, y1, x2, y2]: Box, a: [number, number], b: [number, number]): number {
  let near = Infinity;
  for (let i = 0; i <= 400; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / 400;
    const y = a[1] + ((b[1] - a[1]) * i) / 400;
    near = Math.min(near, Math.hypot(Math.max(x1 - x, 0, x - x2), Math.max(y1 - y, 0, y - y2)));
  }
  return near;
}

/** The labels with a line, an edge, an arrow or the meter's rim within 4 units. */
function crowded(draw: (ctx: CanvasRenderingContext2D) => void): string[] {
  const { segments, circles } = inked(draw);
  const meter = circles.find((c) => c.r === 44)!;
  return written(draw).flatMap((label) => {
    const [x1, y1, x2, y2] = boxOf(label);
    const nearest = Math.hypot(Math.max(x1 - meter.x, 0, meter.x - x2), Math.max(y1 - meter.y, 0, meter.y - y2));
    const farthest = Math.max(...label.corners.map(([x, y]) => Math.hypot(x - meter.x, y - meter.y)));
    // The meter is drawn over the wire: inside it only its rim counts.
    // The strokes of the ions' signs (half 1) move; they are not the picture's lines.
    const near = (farthest < meter.r ? [] : segments.filter((s) => s.half !== 1)).filter((s) => gap([x1, y1, x2, y2], s.from, s.to) < s.half + 4).map((s) => `${label.words}: line ${s.from} to ${s.to}`);
    if (nearest < meter.r + 1.5 + 4 && farthest > meter.r - 1.5 - 4) near.push(`${label.words}: the meter's rim`);
    // The key's dots, beside the names.
    for (const dot of circles.filter((c) => c.r === 7)) if (Math.hypot(Math.max(x1 - dot.x, 0, dot.x - x2), Math.max(y1 - dot.y, 0, dot.y - y2)) < dot.r + 4) near.push(`${label.words}: a dot`);
    return near;
  });
}

/** Every label there, whole, apart, and clear of the lines. */
function check(state: CellState, showAnswers = true, discharged = 0) {
  const { draw, height } = onScreen(state, showAnswers, discharged);
  const labels = written(draw);
  const what = `${state.left.cell} / ${state.right.cell}`;
  expect({ what, words: labels.map((l) => l.words).sort() }).toEqual({ what, words: expected(state, showAnswers) });
  expect({ what, cut: cutOff(labels, SMALL_SCENE_W, height), over: onEachOther(labels), crowded: crowded(draw) }).toEqual({ what, cut: [], over: [], crowded: [] });
  expect(Math.min(...labels.map((l) => l.size))).toBeGreaterThanOrEqual(15);
}

/** Every species of a cell at this value. */
const at = (cell: string, value: number) => {
  const side = sideFor(cell);
  for (const formula of Object.keys(side.amounts)) side.amounts[formula] = value;
  return side;
};

describe("on a phone", () => {
  it.each(HALF_CELLS.map((c) => c.id))("writes every label whole, apart and clear of the lines: %s against every half-cell", (id) => {
    for (const other of HALF_CELLS)
      for (const showAnswers of [true, false]) check({ ...DEFAULT_STATE, left: sideFor(id), right: sideFor(other.id), load: !showAnswers }, showAnswers);
  });

  it.each(ELECTROLYTES.map((e) => e.id))("does so with the longest writing, on a mesh that has grown: %s", (electrolyte) => {
    // Amounts as a run leaves them, a cold and a hot cell, the biggest resistor.
    for (const value of [1.234e-150, 0.000123456, 2])
      for (const [left, right] of [["fe3", "fe3"], ["ag", "mg"], ["h", "al"]])
        for (const saltBridge of [true, false])
          check({ ...DEFAULT_STATE, left: at(left, value), right: at(right, 1.987), electrolyte, saltBridge, load: true, loadOhms: 98765.43, area: "mesh", temperature: value < 1 ? 373 : 273 }, true, 1);
  });

  it("does so for a cell that has run flat and for one the concentrations have turned round", () => {
    let flat: CellState = { ...DEFAULT_STATE, load: true, loadOhms: 0 };
    for (let i = 0; i < 2000; i++) flat = advance(flat, analyse(flat), 1, 20);
    expect(analyse(flat).flat).toBe(true);
    check(flat, true, 1);
    const turned = { ...DEFAULT_STATE, left: at("sn", 2), right: at("pb", FLOOR) };
    expect(analyse(turned).polarityReversed).toBe(true);
    check(turned);
  });

  it("gives each dissolved species one dot of its colour under its own beaker, and a gas none", () => {
    for (const cell of HALF_CELLS) {
      const state = { ...DEFAULT_STATE, left: sideFor(cell.id), right: sideFor("cu") };
      const { scene, draw } = onScreen(state);
      const dots = inked(draw).circles.filter((c) => c.r === 7);
      for (const side of ["left", "right"] as Side[]) {
        const b = smallLayout(scene).beaker[side];
        const here = dots.filter((d) => d.x > b.x && d.x < b.x + b.w);
        expect(here.map((d) => d.fill)).toEqual(scene[side].ions.map((i) => i.colour));
        for (const d of here) expect(d.y).toBeGreaterThan(b.y + b.h);
      }
    }
  });

  it("marks every ion with its sign: an upright stroke on the positive ones only", () => {
    const state: CellState = { ...DEFAULT_STATE, electrolyte: "kcl" };
    const { draw } = onScreen(state);
    const { segments, circles } = inked(draw);
    const ions = circles.filter((c) => c.r === 8);
    expect(ions.length).toBeGreaterThan(40);
    // The strokes through an ion's middle, flat and upright.
    const through = (c: { x: number; y: number }, upright: boolean) =>
      segments.filter((s) => s.half === 1 && Math.abs((s.from[0] + s.to[0]) / 2 - c.x) < 1e-6 && Math.abs((s.from[1] + s.to[1]) / 2 - c.y) < 1e-6 && (s.from[0] === s.to[0]) === upright).length;
    for (const c of ions) {
      // Chloride in the bridge is the only negative ion here.
      const negative = c.fill === "#d9772f";
      expect([through(c, false), through(c, true)]).toEqual([1, negative ? 0 : 1]);
    }
    expect(ions.filter((c) => c.fill === "#d9772f").length).toBe(5);
  });

  it.each(["strip", "mesh"] as Area[])("moves the ions as on a laptop, inside the small beakers: %s", (area) => {
    const state: CellState = { ...DEFAULT_STATE, left: sideFor("fe3"), right: sideFor("fe3"), area };
    state.left.amounts["Fe³⁺"] = 0.001;
    for (const frames of [1, 100, 1000]) {
      const { scene, draw } = onScreen(state, true, 0, frames);
      const small = smallLayout(scene);
      const inBeaker = inked(draw).circles.filter((c) => c.r === 8 && c.y > small.beaker.left.solutionY);
      const ions = inBeaker.filter((c) => c.fill !== "#5b6ee1" && c.fill !== "#d9772f");
      expect(ions.length).toBe([...scene.left.ions, ...scene.right.ions].reduce((n, i) => n + i.count, 0));
      for (const c of ions) {
        const b = c.x < SMALL_SCENE_W / 2 ? small.beaker.left : small.beaker.right;
        expect(c.x - c.r).toBeGreaterThan(b.x);
        expect(c.x + c.r).toBeLessThan(b.x + b.w);
        expect(c.y + c.r).toBeLessThan(b.y + b.h);
      }
    }
    // The electrode's edges and the nearest an ion goes to a wall keep their places.
    const { scene } = onScreen(state);
    const [wide, small] = [layoutFor(scene), smallLayout(scene)];
    for (const side of ["left", "right"] as Side[]) {
      const [e, s, b, sb] = [wide.electrode[side], small.electrode[side], wide.beaker[side], small.beaker[side]];
      for (const d of [-e.w / 2, e.w / 2]) expect(inSmallBeaker(scene, side, { x: e.cx + d, y: b.solutionY }).x).toBeCloseTo(s.cx + d, 6);
      expect(inSmallBeaker(scene, side, { x: b.x + 14, y: b.solutionY }).x).toBeCloseTo(sb.x + 14, 6);
      expect(inSmallBeaker(scene, side, { x: b.x + b.w - 14, y: b.solutionY }).x).toBeCloseTo(sb.x + sb.w - 14, 6);
      expect(inSmallBeaker(scene, side, { x: e.cx + 60, y: b.solutionY + 100 }).y).toBe(sb.solutionY + 100);
    }
  });

  it("points the electrons from the anode to the cathode, each electrode's name beside it", () => {
    for (const [left, right] of [["zn", "cu"], ["cu", "zn"]]) {
      const { scene, draw } = onScreen({ ...DEFAULT_STATE, left: sideFor(left), right: sideFor(right) });
      const layout = smallLayout(scene);
      const { segments } = inked(draw);
      // The arrowhead is the one filled shape of straight sides over the wire; it starts at its tip.
      const head = segments.filter((e) => e.half === 0 && e.to[1] < layout.wireY && e.from[1] < layout.wireY);
      expect(head.length).toBe(3);
      const [tip, back] = [head[0].from, head[0].to];
      const toCathode = scene.anodeSide === "left" ? 1 : -1;
      expect(Math.sign(tip[0] - back[0])).toBe(toCathode);
      // And it is on the anode's side of the meter.
      expect((layout.meter.x - tip[0]) * toCathode).toBeGreaterThan(layout.meterR);
      const names = written(draw).filter((l) => l.words.endsWith("(s)"));
      expect(names.map((l) => l.words)).toEqual([scene.left.electrodeLabel, scene.right.electrodeLabel]);
      names.forEach((l, i) => {
        const e = layout.electrode[i ? "right" : "left"];
        const [x1, y1, x2] = boxOf(l);
        expect(i ? x1 - (e.cx + e.w / 2) : e.cx - e.w / 2 - x2).toBeCloseTo(8, 6);
        expect(y1 - e.top).toBeGreaterThan(0);
        expect(y1 - e.top).toBeLessThan(20);
      });
    }
  });
});

describe("without a current", () => {
  const FLAT: CellState = { ...DEFAULT_STATE, left: sideFor("cu"), right: sideFor("cu") };
  it("draws no electrons and no arrows: no salt bridge, a flat cell, or hydrogen as the reference", () => {
    const zincHydrogen = { ...DEFAULT_STATE, right: sideFor("h") };
    for (const [state, flows] of [
      [DEFAULT_STATE, true],
      [{ ...DEFAULT_STATE, saltBridge: false }, false],
      [FLAT, false],
      [zincHydrogen, true],
      [{ ...zincHydrogen, reference: true }, false],
    ] as Array<[CellState, boolean]>) {
      const scene = buildScene(state, analyse(state), { showAnswers: true, discharged: 0 });
      for (const small of [false, true]) {
        const words = written((ctx) => new CellAnimator().draw(ctx, scene, small)).map((l) => l.words);
        expect(words.some((w) => /[→←]/.test(w))).toBe(flows);
        expect(words.some((w) => w.startsWith("e"))).toBe(flows);
      }
    }
  });
});

describe("the ions beside the key in the beaker", () => {
  const beaker = { x: 95, y: 245, w: 300, h: 335, solutionY: 312 };
  it("are never drawn over it, stay in the solution, and move without a jump", () => {
    // Every point is checked, but the faults are compared only once: 130 000 points with an `expect` each take seconds.
    const faults: string[] = [];
    for (const side of ["left", "right"] as const)
      for (const n of [1, 2, 3]) {
        const ions = Array.from({ length: n }, () => ({ formula: "Zn²⁺", colour: "#000", count: 1, drift: "none" as const, positive: true }));
        for (let y = beaker.solutionY + 14; y <= beaker.y + beaker.h - 14; y += 3) {
          let before: { x: number; y: number } | null = null;
          for (let x = beaker.x + 14; x <= beaker.x + beaker.w - 14; x += 1) {
            const at = belowKey({ x, y }, beaker, side, ions);
            const fault = (what: string) => faults.push(`${what}: ${side}, ${n} in the key, from (${x}, ${y}) to (${at.x}, ${at.y})`);
            const across = side === "left" ? at.x - beaker.x : beaker.x + beaker.w - at.x;
            // The key's lines are 18 apart from 18 under the surface; an ion is 7 round.
            if (across < 118 && !(at.y - 7 > beaker.solutionY + 18 * n + 7)) fault("over the key");
            if (!(at.y <= beaker.y + beaker.h - 14 + 1e-9)) fault("out of the solution");
            if (before && !(Math.abs(at.y - before.y) < 3)) fault("a jump");
            before = at;
          }
        }
      }
    expect(faults).toEqual([]);
  });
});
