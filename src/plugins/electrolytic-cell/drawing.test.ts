import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { MATERIALS, ELECTROLYTES, PRESETS, Progress, Setup, advance, analyse, freshProgress } from "./electrolysis";
import { CellAnimator, SCENE_W, SMALL_SCENE_W, buildScene, inSmallBeaker, smallSceneH } from "./drawing";

/** A random number that is the same every time. */
function seeded() {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

interface On {
  showAnswers?: boolean;
  amperes?: number;
  volts?: number;
  running?: boolean;
  frames?: number;
}

/** The cell some way into a run. */
function after(setup: Setup, seconds: number, amperes = 5): Progress {
  const fresh = freshProgress(setup);
  return seconds ? advance(setup, fresh, amperes, seconds) : fresh;
}

/** The cell on screen, ready to draw on a phone or on a laptop. */
function onScreen(setup: Setup, progress: Progress, { showAnswers = true, amperes = 5, volts, running = true, frames = 30 }: On = {}) {
  const scene = buildScene(setup, progress, analyse(setup, progress), { showAnswers, running, amperes, volts });
  const animator = new CellAnimator(seeded());
  for (let i = 0; i < frames; i++) animator.update(1 / 60, scene);
  const draw = (ctx: CanvasRenderingContext2D) => animator.draw(ctx, scene, true);
  const laptop = (ctx: CanvasRenderingContext2D) => animator.draw(ctx, scene);
  return { scene, draw, laptop, height: smallSceneH(scene) };
}

/** Every word, but the ions' signs, which a laptop writes 10 units high. */
const tokens = (labels: Label[]) => labels.filter((l) => l.size !== 10).flatMap((l) => l.words.split(" ")).sort();

type Point = [number, number];
type Box = [number, number, number, number];
const boxOf = ({ corners }: Label): Box => [corners[0][0], corners[0][1], corners[2][0], corners[2][1]];

/** Everything inked: straight edges (of lines, plates, tubes, arrowheads, the ions' signs) and circles. */
function inked(draw: (ctx: CanvasRenderingContext2D) => void) {
  const segments: Array<{ from: Point; to: Point; half: number }> = [];
  const circles: Array<{ x: number; y: number; r: number; fill: string }> = [];
  let path: Point[][] = [];
  const state: Record<string | symbol, unknown> = { lineWidth: 1, fillStyle: "" };
  const ink = (half: number, runs = path) => {
    for (const run of runs) for (let i = 1; i < run.length; i++) segments.push({ from: run[i - 1], to: run[i], half });
  };
  const rect = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  const to = (x: number, y: number) => (path.length ? path[path.length - 1].push([x, y]) : path.push([[x, y]]));
  const gradient = { addColorStop: () => undefined };
  Object.assign(state, {
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([[x, y]]),
    lineTo: to,
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => to(x, y),
    closePath: () => path.length && to(...path[path.length - 1][0]),
    rect: (x: number, y: number, w: number, h: number) => path.push(rect(x, y, w, h)),
    roundRect: (x: number, y: number, w: number, h: number) => path.push(rect(x, y, w, h)),
    arc: (x: number, y: number, r: number, from = 0, end = 2 * Math.PI) => {
      circles.push({ x, y, r, fill: "" });
      // The tubes' round tops and the meter are edges too; dots, electrons and bubbles are not.
      if (r >= 20) for (let i = 0; i <= 16; i++) to(x + r * Math.cos(from + ((end - from) * i) / 16), y + r * Math.sin(from + ((end - from) * i) / 16));
    },
    stroke: () => ink(Number(state.lineWidth) / 2),
    fill: () => {
      if (typeof state.fillStyle === "string") ink(0);
      if (circles.length) circles[circles.length - 1].fill ||= String(state.fillStyle);
    },
    strokeRect: (x: number, y: number, w: number, h: number) => ink(Number(state.lineWidth) / 2, [rect(x, y, w, h)]),
    // Not the white sheet itself, nor a cloud that fades to nothing at its edges.
    fillRect: (x: number, y: number, w: number, h: number) => {
      if (typeof state.fillStyle === "string" && !(x === 0 && y === 0)) ink(0, [rect(x, y, w, h)]);
    },
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    measureText: (s: string) => ({ width: s.length * 9 }),
  });
  draw(new Proxy(state, { get: (s, key) => (key in s ? s[key] : () => undefined) }) as unknown as CanvasRenderingContext2D);
  return { segments, circles };
}

/** How far a point is from a box. */
const off = ([x1, y1, x2, y2]: Box, [x, y]: Point) => Math.hypot(Math.max(x1 - x, 0, x - x2), Math.max(y1 - y, 0, y - y2));

/** How far a segment is from a box, 0 if it goes through it. */
function gap(box: Box, a: Point, b: Point): number {
  const [x1, y1, x2, y2] = box;
  // Clip the segment to the box.
  let [t0, t1] = [0, 1];
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - x1], [d[0], x2 - a[0]], [-d[1], a[1] - y1], [d[1], y2 - a[1]]]) {
    if (p === 0) {
      if (q < 0) t1 = -1;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  if (t0 <= t1) return 0;
  const long = d[0] * d[0] + d[1] * d[1] || 1;
  const fromLine = ([x, y]: Point) => {
    const t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / long));
    return Math.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]);
  };
  return Math.min(off(box, a), off(box, b), fromLine([x1, y1]), fromLine([x2, y1]), fromLine([x1, y2]), fromLine([x2, y2]));
}

/** The labels with a line, an edge, an arrow, a terminal, a dot or the meter's rim within 4 units. */
function crowded(draw: (ctx: CanvasRenderingContext2D) => void, labels: Label[]): string[] {
  const { segments, circles } = inked(draw);
  // The ions' signs (half 1) move: they are not the picture's lines.
  const lines = segments.filter((s) => s.half !== 1);
  const meter = circles.find((c) => c.r === 38)!;
  // Terminals and key dots stand still; the ions, as big, are in the beaker.
  const dots = circles.filter((c) => c.r === 8 && (c.y === 118 || (c.x === 20 && c.y > 640)));
  const supply: Box = [170, 90, 310, 146];
  return labels.flatMap((label) => {
    const box = boxOf(label);
    const near = dots.filter((d) => off(box, [d.x, d.y]) < d.r + 2).map(() => `${label.words}: a dot`);
    const inSupply = box[0] >= supply[0] + 4 && box[2] <= supply[2] - 4 && box[1] >= supply[1] + 4 && box[3] <= supply[3] - 4;
    const inMeter = label.corners.every(([x, y]) => Math.hypot(x - meter.x, y - meter.y) < meter.r - 4);
    if (!inSupply && !inMeter) near.push(...lines.filter((s) => gap(box, s.from, s.to) < s.half + 4).map((s) => `${label.words}: line ${s.from} to ${s.to}`));
    return near;
  });
}

/** Every word of the laptop's picture there, whole, apart, readable and clear of the lines. */
function check(setup: Setup, progress: Progress, on: On = {}) {
  const { draw, laptop, height, scene } = onScreen(setup, progress, on);
  const what = `${setup.electrolyte} ${setup.anode} ${setup.cathode} t=${progress.time}`;
  const labels = written(draw);
  const wide = tokens(written(laptop));
  expect(wide.length).toBeGreaterThan(8);
  expect({ what, words: tokens(labels) }).toEqual({ what, words: wide });
  expect({ what, cut: cutOff(labels, SMALL_SCENE_W, height), over: onEachOther(labels), crowded: crowded(draw, labels) }).toEqual({ what, cut: [], over: [], crowded: [] });
  expect(Math.min(...labels.map((l) => l.size))).toBeGreaterThanOrEqual(15);
  return { scene, labels };
}

const base = PRESETS[0].setup;
const cell = (patch: Partial<Setup>): Setup => ({ ...base, ...patch });
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.setup;
const CASES = ELECTROLYTES.flatMap((el) => MATERIALS.map((anode) => [el.id, anode.id] as const));

describe("on a phone", () => {
  it.each(CASES)("says all the laptop says, whole, apart and clear of the lines: %s with a %s anode", (electrolyte, anode) => {
    const molten = ELECTROLYTES.find((e) => e.id === electrolyte)!.molten;
    MATERIALS.forEach((cathode, i) => {
      // Tubes on every other cathode; a melt takes none.
      const setup = cell({ electrolyte, anode, cathode: cathode.id, concentration: ELECTROLYTES.find((e) => e.id === electrolyte)!.defaultConcentration, collectGas: !molten && i % 2 === 0 });
      check(setup, after(setup, [0, 600, 360000][i % 3]), { showAnswers: i !== 5, volts: i === 3 ? 12 : undefined, running: i !== 4 });
    });
  });

  const RUNS = PRESETS.flatMap((p) => [true, false].map((showAnswers) => [p.id, showAnswers] as const));
  it.each(RUNS)("does so through a run, the tiniest current and hours of the biggest: %s, answers %s", (id, showAnswers) => {
    const setup = preset(id);
    const molten = ELECTROLYTES.find((e) => e.id === setup.electrolyte)!.molten;
    for (const [seconds, amperes] of [[0, 0], [1, 0.1], [60, 2], [1800, 5], [36000, 5], [2_000_000, 5]]) {
      const progress = after(setup, seconds, amperes);
      check(setup, progress, { amperes, showAnswers });
      if (!molten) check({ ...setup, collectGas: true, indicator: true }, progress, { amperes, showAnswers, volts: 0 });
    }
  });

  it("stays as tall when the cell is switched on, and for the first two hours, in every set-up offered", () => {
    for (const { id, setup } of PRESETS) {
      const tall = (seconds: number) => onScreen(setup, after(setup, seconds, 2)).height;
      expect(tall(0), id).toBe(id === "refining" ? 848 : 826);
      for (const seconds of [1, 60, 1800, 7200]) expect(tall(seconds), `${id} after ${seconds} s`).toBe(tall(0));
    }
  });

  it("has room for volumes in powers of ten, side by side between the tubes, and for the membrane's name", () => {
    const setup = { ...preset("brine"), collectGas: true };
    for (const [seconds, amperes] of [[1, 1e-7], [1e6, 5]]) {
      const { labels } = check(setup, after(setup, seconds, amperes));
      expect(labels.map((l) => l.words).join()).toContain("× 10");
      expect(labels.map((l) => l.words)).toContain("Membrane (lets Na⁺ through)");
    }
  });

  it("puts each electrode's name and gas beside it, its role under it and its half-reaction under that", () => {
    const setup = preset("water");
    const { labels } = check(setup, after(setup, 600));
    const find = (words: string) => boxOf(labels.find((l) => l.words === words)!);
    for (const [name, gas, role, half, x] of [["Pt(s)", "O₂:", "Anode (+) · oxidation", "2H₂O(l) → O₂(g) + 4H⁺(aq) + 4e⁻", 80], ["Pt(s)", "H₂:", "Cathode (−) · reduction", "2H⁺(aq) + 2e⁻ → H₂(g)", 400]] as const) {
      const names = labels.filter((l) => l.words === name).map(boxOf);
      // Beside the tube, inwards.
      expect(Math.min(...names.map(([x1, , x2]) => Math.max(x1 - (x + 30), x - 30 - x2)))).toBeCloseTo(8, 6);
      const [x1, y1, x2] = find(gas);
      expect(Math.max(x1 - (x + 30), x - 30 - x2)).toBeCloseTo(8, 6);
      expect(y1).toBeGreaterThan(names[0][1]);
      expect(find(role)[1]).toBeGreaterThan(640);
      expect(find(half)[1]).toBeGreaterThan(find(role)[3]);
      // Centred under its role.
      expect(find(half)[0] + find(half)[2]).toBeCloseTo(find(role)[0] + find(role)[2], 6);
      expect((find(role)[0] + find(role)[2]) / 2 < 240).toBe(x < 240);
    }
    // Each half-reaction on a row of its own: side by side they would read as one long line.
    expect(find("2H⁺(aq) + 2e⁻ → H₂(g)")[1]).toBeGreaterThan(find("2H₂O(l) → O₂(g) + 4H⁺(aq) + 4e⁻")[3] + 8);
  });

  it("keys every ion with a dot of its colour and where it goes, row by row", () => {
    const setup = preset("refining");
    const { scene, draw } = onScreen(setup, after(setup, 600));
    const dots = inked(draw).circles.filter((c) => c.r === 8 && c.x === 20);
    expect(scene.ions.length).toBeGreaterThan(3);
    expect(dots.map((d) => d.fill)).toEqual(scene.ions.map((i) => i.colour));
    // Row under row, the dots apart.
    dots.slice(1).forEach((d, i) => expect(d.y - dots[i].y).toBe(22));
    const labels = written(draw);
    scene.ions.forEach((ion, i) => {
      for (const words of [`${ion.formula}(aq)`, `→ ${ion.target}`]) {
        const [, y1, , y2] = boxOf(labels.filter((l) => l.words === words && boxOf(l)[1] > 700).find((l) => Math.abs((boxOf(l)[1] + boxOf(l)[3]) / 2 - dots[i].y) < 1)!);
        expect((y1 + y2) / 2).toBeCloseTo(dots[i].y, 6);
      }
    });
  });

  it("points the electrons the same way as on a laptop, from the anode to the supply and on to the cathode", () => {
    const { draw } = onScreen(base, after(base, 600));
    // Each arrowhead is three filled edges over the wire (y = 118); the first starts at its tip.
    const head = inked(draw).segments.filter((s) => s.half === 0 && s.from[1] < 118 && s.to[1] < 118 && s.from[1] > 90);
    expect(head.length).toBe(6);
    for (const i of [0, 3]) expect(head[i].from[0] - head[i].to[0]).toBe(10);
    expect(head[0].from[0]).toBeLessThan(170);
    expect(head[3].from[0]).toBeGreaterThan(310);
  });

  it.each(["cucl2", "brine", "refining", "nacl-molten"])("moves the ions as on a laptop, inside the small beaker: %s", (id) => {
    const setup = preset(id);
    for (const frames of [1, 200, 1200]) {
      const { scene, draw, laptop } = onScreen(setup, after(setup, 60), { frames });
      const count = scene.ions.reduce((n, i) => n + i.count, 0);
      const ions = (on: typeof draw, r: number, from: number) => inked(on).circles.filter((c) => c.r === r && c.y > from);
      const small = ions(draw, 8, 340).filter((c) => c.y < 640);
      const wide = ions(laptop, 7, 290).filter((c) => c.y < 590 && c.x > 190);
      expect(count).toBeGreaterThan(20);
      expect(small.length).toBe(count);
      small.forEach((c, i) => {
        expect(c.x - c.r).toBeGreaterThan(12);
        expect(c.x + c.r).toBeLessThan(468);
        expect(c.y).toBeCloseTo(wide[i].y + 50, 6);
        expect({ x: c.x, y: c.y }).toEqual(inSmallBeaker(wide[i]));
        // A membrane keeps each on its own side here too.
        if (scene.membrane) expect(c.x < 240).toBe(wide[i].x < SCENE_W / 2);
      });
    }
  });

  it("keeps the walls, both faces of each electrode and the membrane in their places", () => {
    for (const [laptop, phone] of [[204, 26], [327, 67], [340, 80], [353, 93], [492, 232], [500, 240], [508, 248], [647, 387], [673, 413], [796, 454]])
      expect(inSmallBeaker({ x: laptop, y: 400 })).toEqual({ x: phone, y: 450 });
  });

  it("marks every ion with its sign: an upright stroke on the positive ones only", () => {
    const setup = preset("refining");
    const { scene, draw } = onScreen(setup, after(setup, 600));
    const { segments, circles } = inked(draw);
    const signs = new Map(scene.ions.map((i) => [i.colour, i.positive]));
    const ions = circles.filter((c) => c.r === 8 && signs.has(c.fill));
    expect(ions.length).toBeGreaterThan(20);
    const through = (c: { x: number; y: number }, upright: boolean) =>
      segments.filter((s) => s.half === 1 && Math.abs((s.from[0] + s.to[0]) / 2 - c.x) < 1e-6 && Math.abs((s.from[1] + s.to[1]) / 2 - c.y) < 1e-6 && (s.from[0] === s.to[0]) === upright).length;
    for (const c of ions) expect([through(c, false), through(c, true)]).toEqual([1, signs.get(c.fill) ? 1 : 0]);
  });

  it("raises the bubbles and fills the tubes as on a laptop", () => {
    const setup = preset("water");
    const { draw, laptop, scene } = onScreen(setup, after(setup, 600), { frames: 120 });
    const bubbles = (on: typeof draw) => inked(on).circles.filter((c) => c.r < 5);
    const [small, wide] = [bubbles(draw), bubbles(laptop)];
    expect(wide.length).toBeGreaterThan(20);
    expect(small.map((c) => [c.x, c.y])).toEqual(wide.map((c) => [c.x + (c.x < 500 ? 80 - 340 : 400 - 660), c.y + 50]));
    // The liquid's surface in each tube: a line across it.
    const levels = (on: typeof draw, xs: number[]) => inked(on).segments.filter((s) => s.half === 1 && s.from[1] === s.to[1] && xs.includes((s.from[0] + s.to[0]) / 2) && s.to[0] - s.from[0] === 60).map((s) => s.from[1]);
    expect(scene.tubes).not.toBeNull();
    const before = levels(laptop, [340, 660]);
    expect(before.length).toBe(2);
    expect(levels(draw, [80, 400])).toEqual(before.map((y) => y + 50));
  });
});

describe("what has been made so far", () => {
  it("gives a gas one line, also when two half-reactions make it", () => {
    const setup = PRESETS.find((p) => p.id === "brine")!.setup;
    const progress = after(setup, 40 * 3600, 10);
    const { scene } = onScreen(setup, progress);
    const names = scene.made.map((line) => line.split(":")[0]);
    expect(names).toEqual([...new Set(names)]);
    // All the hydrogen: half a mole for each mole of electrons at the cathode.
    const electrons = Object.entries(progress.electrons).filter(([key]) => key.startsWith("cathode:"));
    expect(electrons.length).toBeGreaterThan(1);
  });
});
