import { describe, expect, it, vi } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import {
  GRAPH_H,
  GraphKind,
  SMALL_APP_H,
  SMALL_APP_W,
  SMALL_GRAPH_W,
  SMALL_LEVELS_H,
  SMALL_LEVELS_W,
  SMALL_LEV_X0,
  SMALL_LEV_X1,
  SMALL_SPEC_H,
  SMALL_SPEC_W,
  drawCell,
  drawFingerprints,
  drawGraph,
  drawHydrogenSpectrum,
  drawLevels,
  levelAt,
  smallFingerprintsHeight,
  smallGraphHeight,
  smallLevelY,
  smallNameY,
  GRAPH_W,
} from "./drawing";
import { CUSTOM_METAL, ELEMENTS, EV, FILAMENT_LAMP, H, HYDROGEN_LEVELS, METALS, allTransitions, emission, frequencyOf, photocurrent, thresholdFrequency, transition, wavelengthOf } from "./photons";
import { DEFAULT_PARAMS, metalOf } from "./photonStore";

const LOOK = { screen: true, values: true, extend: false, gradient: false, question: false };

/** The current–intensity graph: its line and dot in µA, and what is written. */
function graph(intensity: number, battery: number, wavelength: number, workFunction: number, small: boolean) {
  const s = { frequency: frequencyOf(wavelength), workFunction, intensity, battery, metalName: "Metal", compare: null };
  let path: number[][] = [];
  let curve: number[][] = [];
  let dot: number[] = [];
  const spy = (ctx: CanvasRenderingContext2D) =>
    new Proxy(ctx, {
      get: (c, key) => {
        if (key === "beginPath") return () => (path = []);
        if (key === "moveTo" || key === "lineTo") return (x: number, y: number) => path.push([x, y]);
        if (key === "stroke") return () => void (Number(Reflect.get(c, "lineWidth")) === 3 && (curve = path));
        if (key === "arc") return (x: number, y: number) => (dot = [x, y]);
        return Reflect.get(c, key);
      },
      set: (c, key, v) => Reflect.set(c, key, v),
    });
  const words = written((ctx) => drawGraph(spy(ctx), "i-i", s, "eV", { ...LOOK, small })).map((l) => l.words).join(" ");
  // The scale runs from 0 at the bottom to 10 µA at the top.
  const [bottom, top] = small ? [336, 36] : [GRAPH_H - 70, 60];
  const uA = (y: number) => (10 * (bottom - y)) / (bottom - top);
  return { from: uA(curve[0][1]), to: uA(curve[curve.length - 1][1]), now: uA(dot[1]), words };
}

describe.each([["on a laptop", false], ["on a phone", true]] as const)("current against intensity, with the battery, %s", (_, small) => {
  // 500 nm on caesium: V_s = 0,375 V.
  it("is the ammeter's current: nothing once every electron is turned back", () => {
    for (const intensity of [0, 30, 100]) {
      const g = graph(intensity, -1, 500, 2.1, small);
      expect([g.from, g.to, g.now]).toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9), expect.closeTo(0, 9)]);
      expect(g.words).toContain("every electron is turned back: no current at any intensity");
      expect(g.words).toContain("10");
    }
  });
  it("is a straight line through the origin, less steep, when some are turned back", () => {
    const e = emission(frequencyOf(500), 2.1);
    for (const battery of [-0.2, -0.05, 0, 1.5])
      for (const intensity of [10, 60, 100]) {
        const g = graph(intensity, battery, 500, 2.1, small);
        expect(g.from).toBeCloseTo(0, 9);
        expect(g.to).toBeCloseTo(photocurrent(100, e, battery) * 1e6, 9);
        expect(g.now).toBeCloseTo(photocurrent(intensity, e, battery) * 1e6, 9);
        expect(g.words).toContain("more photons a second");
      }
    expect(graph(50, -0.2, 500, 2.1, small).to).toBeLessThan(9);
  });
});

const METAL_LIST = [...METALS.map((m) => m.id), CUSTOM_METAL].flatMap((id) => (id === CUSTOM_METAL ? [0.5, 10] : [2.3]).map((customW0) => metalOf({ ...DEFAULT_PARAMS, metalId: id, customW0 })));
const WAVELENGTHS = [100, 200, 320, 450, 532, 700, 1000];

const clean = (labels: Label[], w: number, h: number) => ({ cut: cutOff(labels, w, h), over: onEachOther(labels) });
const CLEAN = { cut: [], over: [] };

// ---------- what else is drawn: lines, dots, arrowheads and white patches ----------

type Pt = [number, number];
type Area = [number, number, number, number];
interface Stroke { pts: Pt[]; colour: string; width: number; dashed: boolean }

/** The labels, and everything a label must keep clear of. A white patch hides the lines drawn before it. */
function drawn(draw: (ctx: CanvasRenderingContext2D) => void) {
  const strokes: Stroke[] = [];
  const heads: Pt[][] = [];
  const dots: Array<{ x: number; y: number; r: number }> = [];
  const patches: Array<{ area: Area; after: number }> = [];
  let path: Pt[][] = [];
  let arcs: typeof dots = [];
  let dash: number[] = [];
  const to = (x: number, y: number) => (path.length ? path[path.length - 1].push([x, y]) : path.push([[x, y]]));
  const labels = written((ctx) => {
    const ink = ctx as unknown as { strokeStyle: string; fillStyle: string; lineWidth: number };
    const seen: Record<string, (...a: number[]) => void> = {
      beginPath: () => ((path = []), (arcs = [])),
      moveTo: (x, y) => path.push([[x, y]]),
      lineTo: to,
      closePath: () => path.length && path[path.length - 1].push(path[path.length - 1][0]),
      arcTo: to,
      arc: (x, y, r, a, b) => {
        arcs.push({ x, y, r });
        path.push(Array.from({ length: 25 }, (_, i): Pt => [x + r * Math.cos(a + ((b - a) * i) / 24), y + r * Math.sin(a + ((b - a) * i) / 24)]));
      },
      setLineDash: (d) => (dash = d as unknown as number[]),
      stroke: () => path.forEach((pts) => strokes.push({ pts: [...pts], colour: ink.strokeStyle, width: ink.lineWidth, dashed: dash.length > 0 })),
      fill: () => {
        dots.push(...arcs);
        if (!arcs.length && path.length === 1 && path[0].length === 4) heads.push([...path[0]]);
      },
      fillRect: (x, y, w, h) => ink.fillStyle === "#fff" && patches.push({ area: [x, y, x + w, y + h], after: strokes.length }),
      strokeRect: (x, y, w, h) => strokes.push({ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], colour: ink.strokeStyle, width: ink.lineWidth, dashed: false }),
    };
    draw(new Proxy(ctx, { get: (c, key) => (String(key) in seen ? seen[String(key)] : Reflect.get(c, key)) }));
  });
  return { labels, strokes, heads, dots, patches };
}

const areaOf = (l: Label, room = 0): Area => {
  const [xs, ys] = [l.corners.map((c) => c[0]), l.corners.map((c) => c[1])];
  return [Math.min(...xs) - room, Math.min(...ys) - room, Math.max(...xs) + room, Math.max(...ys) + room];
};
const middle = (l: Label) => ({ x: (areaOf(l)[0] + areaOf(l)[2]) / 2, y: (areaOf(l)[1] + areaOf(l)[3]) / 2 });
const inside = ([x, y]: Pt, [l, t, r, b]: Area) => x > l && x < r && y > t && y < b;
const through = (pts: Pt[], area: Area) =>
  pts.slice(1).some(([x2, y2], i) => {
    const [x1, y1] = pts[i];
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) || 1;
    return Array.from({ length: steps + 1 }, (_, k): Pt => [x1 + ((x2 - x1) * k) / steps, y1 + ((y2 - y1) * k) / steps]).some((p) => inside(p, area));
  });
/** The faint grid is paper, not a line. */
const GRID = ["#e6eaee", "#ddd"];

/** Labels with a line, a dot or an arrowhead on them or nearer than `room` to them. */
function marked({ labels, strokes, heads, dots, patches }: ReturnType<typeof drawn>, room = 2, skip: (l: Label) => boolean = () => false) {
  return labels.filter((l) => !skip(l)).flatMap((l) => {
    const area = areaOf(l, room);
    const hidden = patches.filter((p) => inside([middle(l).x, middle(l).y], p.area)).map((p) => p.after);
    const found: string[] = [];
    if (strokes.some((s, i) => !GRID.includes(s.colour) && !hidden.some((after) => i < after) && through(s.pts, area))) found.push(`a line by ${l.words}`);
    if (dots.some((d) => d.r < 9 && Math.hypot(Math.max(area[0] - d.x, 0, d.x - area[2]), Math.max(area[1] - d.y, 0, d.y - area[3])) < d.r)) found.push(`a dot by ${l.words}`);
    if (heads.some((h) => h.some((p) => inside(p, area)))) found.push(`an arrowhead by ${l.words}`);
    return found;
  });
}

/** No white patch may hide an arrowhead. */
const headsCovered = ({ heads, patches }: ReturnType<typeof drawn>) => heads.filter((h) => h.some((p) => patches.some((q) => q.area[2] - q.area[0] < 200 && inside(p, q.area))));

/** A label and its subscript, written back into one string: "f0 = 5,82". */
const said = (labels: Label[]) => labels.map((l) => l.words).join("");
const minus = (v: number, places = 2) => v.toFixed(places).replace(".", ",").replace(/^-/, "−");

describe("on a phone", () => {
  it.each(METAL_LIST.map((m) => [`${m.name} ${m.workFunction}`, m] as const))("the photocell writes every label whole, and none on another: %s", (_, m) => {
    for (const wavelength of [...WAVELENGTHS, 437.5])
      for (const [battery, emitted, turnedBack] of [[-6, true, true], [-0.55, true, false], [3, true, false], [0, false, false]] as const)
        for (const question of [false, true]) {
          const state = { wavelength, intensity: 100, metalName: m.name, workFunction: m.workFunction, emitted, current: 1, currentText: "10,0 µA", battery, turnedBack };
          const electrons = [{ x: 600, y: 260, vx: 0, vy: 0, x0: 730, ax: 0, ay: 0 }];
          const picture = drawn((ctx) => drawCell(ctx, state, [], electrons, [], { screen: true, question, small: true }));
          const { labels } = picture;
          // The electron is a moving thing: it may pass a label.
          const still = { ...picture, dots: [] };
          expect({ wavelength, battery, ...clean(labels, SMALL_APP_W, SMALL_APP_H), marked: marked(still) }).toEqual({ wavelength, battery, ...CLEAN, marked: [] });
          const surface = question ? `${m.name} surface` : `${m.name} surface (W₀ = ${String(m.workFunction).replace(".", ",")} eV)`;
          const says = turnedBack && !question ? ["every electron turned back"] : emitted ? [battery < 0 ? "the slower electrons turn back" : "photoelectrons"] : question ? [] : ["no electrons emitted"];
          const numbers = question ? ["battery"] : [`battery ${minus(battery)} V`, "10,0 µA"];
          const words = labels.map((l) => l.words);
          expect(words).toEqual(expect.arrayContaining(["light source", "vacuum", "collector", "µA", surface, ...says, ...numbers]));
          expect(words).toHaveLength(5 + says.length + numbers.length + (question ? 0 : 1));
          if (!question) expect(words.some((w) => w.includes(" nm ("))).toBe(true);
        }
  });

  // One test for each unit: all of them together come close to GitHub's 5 s a test.
  const EACH = METAL_LIST.flatMap((m) => [true, false].flatMap((extend) => (["J", "eV"] as const).map((unit) => [`${m.name} ${m.workFunction}${extend ? ", carried back to W₀" : ""}, in ${unit}`, m, extend, unit] as const)));

  it.each(EACH)("the frequency graph keeps its labels apart and off its lines, with every other metal: %s", (_, m, extend, unit) => {
    for (const other of [null, ...METALS.filter((o) => o.name !== m.name)])
        for (const wavelength of [100, 250, wavelengthOf(thresholdFrequency(m.workFunction)), 450, 1000]) {
            const s = { frequency: frequencyOf(wavelength), workFunction: m.workFunction, intensity: 60, battery: 0, metalName: m.name, compare: other };
            const look = { screen: true, values: true, extend, gradient: true, question: false, small: true };
            const picture = drawn((ctx) => drawGraph(ctx, "ek-f", s, unit, look));
            const { labels } = picture;
            const at = `${other?.name} ${unit} ${extend} ${wavelength}`;
            const height = smallGraphHeight("ek-f", !!other, true);
            expect({ at, ...clean(labels, SMALL_GRAPH_W, height), marked: marked(picture), heads: headsCovered(picture) }).toEqual({ at, ...CLEAN, marked: [], heads: [] });
            // Nothing is left out to make room: the points' names, the value now, the triangle and the key.
            const words = labels.map((l) => l.words);
            const metals = other ? [m, other] : [m];
            expect(words.filter((w) => w === "f")).toHaveLength(metals.length);
            expect(words.filter((w) => w === "−W")).toHaveLength(extend ? metals.length : 0);
            const perUnit = unit === "J" ? 1e-19 : EV;
            const now = H * s.frequency - m.workFunction * EV;
            const value = now >= -1e-9 * m.workFunction * EV ? `${minus(Math.max(0, now) / perUnit)} ${unit === "J" ? "×10⁻¹⁹ J" : "eV"}` : "no emission";
            expect(words).toEqual(expect.arrayContaining([value, "Δf", "ΔE", "K(max)", "f (×10¹⁴ Hz)", "gradient = " + (unit === "J" ? "h = 6,6 × 10⁻³⁴ J·s" : "h/e = 4,13 × 10⁻¹⁵ eV·s")]));
            for (const metal of metals) {
              const numbers = `${metal.name}:  f0 = ${minus(thresholdFrequency(metal.workFunction) / 1e14)}`;
              expect(said(labels)).toContain(extend ? `${numbers}  −W0 = ${minus((-metal.workFunction * EV) / perUnit)}` : numbers);
            }
          }
  });

  it("the graph's numbers and points are where their values are, and a thin line ends at its point and its label", () => {
    let leaders = 0;
    for (const m of METAL_LIST)
      for (const other of METALS.filter((o) => o.name !== m.name))
        for (const wavelength of [200, 450]) {
          const s = { frequency: frequencyOf(wavelength), workFunction: m.workFunction, intensity: 60, battery: 0, metalName: m.name, compare: other };
          const { labels, strokes, dots } = drawn((ctx) => drawGraph(ctx, "ek-f", s, "J", { screen: true, values: true, extend: true, gradient: false, question: false, small: true }));
          const axis = labels.find((l) => l.words.startsWith("f (×10"))!;
          const ticks = labels.filter((l) => l.size === 13 && /^\d+$/.test(l.words) && middle(l).y < middle(axis).y && areaOf(l)[0] > 40);
          expect(ticks.length).toBeGreaterThan(2);
          // The numbers stand evenly, each on a grid line; from two of them, where any frequency lies.
          const [a, b] = [ticks[0], ticks[ticks.length - 1]];
          const X = (v: number) => middle(a).x + ((v - Number(a.words)) / (Number(b.words) - Number(a.words))) * (middle(b).x - middle(a).x);
          for (const t of ticks) {
            expect(Math.abs(middle(t).x - X(Number(t.words)))).toBeLessThan(0.5);
            expect(strokes.some((q) => GRID.includes(q.colour) && Math.abs(q.pts[0][0] - middle(t).x) < 0.5)).toBe(true);
          }
          for (const metal of [m, other]) expect(dots.some((d) => d.r === 4.5 && Math.abs(d.x - X(thresholdFrequency(metal.workFunction) / 1e14)) < 0.5)).toBe(true);
          expect(dots.some((d) => d.r === 7 && Math.abs(d.x - X(s.frequency / 1e14)) < 0.5)).toBe(true);
          for (const q of strokes.filter((q) => q.width === 0.8)) {
            leaders++;
            const [from, end] = q.pts;
            expect(dots.some((d) => Math.abs(Math.hypot(d.x - from[0], d.y - from[1]) - 8) < 1)).toBe(true);
            expect(labels.some((l) => inside(end, areaOf(l, 9)))).toBe(true);
          }
        }
    expect(leaders).toBeGreaterThan(0);
  });

  it("the graph's labels stay put from one frame to the next, and move with a setting", async () => {
    const places = [];
    // One thing changes at a time: the light, the unit, the lines carried back.
    for (const [wavelength, unit, extend] of [[200, "J", true], [230, "J", true], [230, "eV", true], [230, "eV", false]] as const) {
      const s = { frequency: frequencyOf(wavelength), workFunction: 5.1, intensity: 60, battery: 0, metalName: "Gold", compare: { name: "Caesium", workFunction: 2.1 } };
      const look = { screen: true, values: true, extend, gradient: true, question: false, small: true };
      const drawnBy = (draw: typeof drawGraph) => {
        const { labels, strokes } = drawn((ctx) => draw(ctx, "ek-f", s, unit, look));
        return { labels, strokes };
      };
      // What it looks like where nothing was drawn before it, so that no place can be an older graph's.
      vi.resetModules();
      const alone = drawnBy((await import("./drawing")).drawGraph);
      expect(drawnBy(drawGraph)).toEqual(alone);
      expect(drawnBy(drawGraph)).toEqual(alone);
      places.push(alone);
    }
    for (const other of places.slice(1)) expect(other).not.toEqual(places[0]);
    expect(places.some(({ strokes }) => strokes.some((q) => q.width === 0.8))).toBe(true);
  });

  it.each(["ek-i", "i-i"] as GraphKind[])("the graph against intensity writes every label whole: %s", (kind) => {
    for (const [wavelength, battery] of WAVELENGTHS.flatMap((w) => [0, -0.2, -12].map((v) => [w, v])))
      for (const intensity of [0, 1, 60, 100])
        for (const unit of ["J", "eV"] as const) {
          const s = { frequency: frequencyOf(wavelength), workFunction: 2.4, intensity, battery, metalName: "Sodium", compare: null };
          const picture = drawn((ctx) => drawGraph(ctx, kind, s, unit, { screen: true, values: true, extend: true, gradient: true, question: false, small: true }));
          // At 0 % the point lies on the axis beside the "0" there, which is the axes' own.
          expect({ ...clean(picture.labels, SMALL_GRAPH_W, smallGraphHeight(kind, false, true)), marked: marked({ ...picture, dots: [] }, 2, (l) => l.words === "0") }).toEqual({ ...CLEAN, marked: [] });
          expect(headsCovered(picture)).toEqual([]);
          // The point moves over the axes' numbers at the smallest intensities, as on a laptop; no other writing is under it.
          expect(marked(picture, 2, (l) => l.size === 13).filter((f) => f.startsWith("a dot"))).toEqual([]);
          const emitted = H * s.frequency >= 2.4 * EV;
          const current = battery === -12 ? "every electron is turned back:no current at any intensity" : "more photons a second →more electrons a second";
          const note = !emitted ? "f < f₀: no electronsat any intensity" : kind === "i-i" ? current : "EK(max) doesn't dependon the intensity";
          expect(said(picture.labels)).toContain(note);
          const numbers = picture.labels.filter((l) => l.size === 13).map((l) => l.words);
          expect(numbers).toEqual(expect.arrayContaining(["0", "20", "40", "60", "80", "100"]));
        }
  });

  it.each([false, true])("the energy levels write every label whole, after every fall and excitation (to scale: %s)", (toScale) => {
    for (const t of allTransitions())
      for (const question of [false, true])
        for (const excite of [null, { from: 1, to: 6 }]) {
          const look = { screen: true, question, toScale, energies: true, small: true };
          const picture = drawn((ctx) => drawLevels(ctx, excite ? 6 : t.to, allTransitions(), t, excite, 2, look));
          const { labels, strokes, heads, dots } = picture;
          // The electron moves, and carries its own name.
          const still = { ...picture, dots: [] };
          expect({ t: `${t.from}-${t.to}`, ...clean(labels, SMALL_LEVELS_W, SMALL_LEVELS_H), marked: marked(still, 2, (l) => l.words === "e⁻") }).toEqual({ t: `${t.from}-${t.to}`, ...CLEAN, marked: [] });
          const electron = dots.find((d) => d.r === 12)!;
          expect(heads.filter((h) => h.some(([x, y]) => Math.hypot(x - electron.x, y - electron.y) < electron.r + 2))).toEqual([]);
          const words = labels.map((l) => l.words);
          const photon = question ? [] : [`${transition(t.from, t.to).energyEv.toFixed(2).replace(".", ",")} eV photon`];
          expect(words).toEqual(expect.arrayContaining(["n = ∞", "0 eV", "ground state", "e⁻", "below to make it fall", ...(excite ? ["energy absorbed"] : [])]));
          for (const p of photon) expect(said(labels)).toContain(p);
          // Each level's name and energy are at its own line, or a thin line leads there from them.
          HYDROGEN_LEVELS.forEach((energy, i) => {
            const y = smallLevelY(i + 1, toScale);
            expect(strokes.some((q) => q.width === 2.4 && q.pts[0][1] === y && q.pts[1][1] === y)).toBe(true);
            const name = labels.find((l) => l.words === `n = ${i + 1}`)!;
            const value = labels.find((l) => l.words === `${String(energy).replace(".", ",").replace("-", "−")} eV`)!;
            for (const [label, end] of [[name, SMALL_LEV_X0], [value, SMALL_LEV_X1]] as const) {
              if (Math.abs(middle(label).y - y) < 0.5) continue;
              expect(strokes.some((q) => q.width === 0.8 && q.pts.some(([a, b]) => a === end && b === y) && q.pts.some(([a, b]) => Math.abs(a - end) <= 8 && Math.abs(b - middle(label).y) < 0.5))).toBe(true);
            }
          });
        }
  });

  it("the spectra write every label whole, and none on another", () => {
    const counts = allTransitions().map((t) => ({ t, n: 1 }));
    const hydrogen = drawn((ctx) => drawHydrogenSpectrum(ctx, counts, { screen: true, small: true }));
    expect({ ...clean(hydrogen.labels, SMALL_SPEC_W, SMALL_SPEC_H), marked: marked(hydrogen) }).toEqual({ ...CLEAN, marked: [] });
    const words = hydrogen.labels.map((l) => l.words.replace(/\s/g, " "));
    expect(words).toEqual(["What a spectroscope shows: the visible lines", "400", "450", "500", "550", "600", "650", "700", "750", "λ (nm)", "All the lines, ultraviolet to infrared (log scale)", "ultraviolet", "visible", "infrared", "100", "200", "500", "1 000", "2 000", "5 000"]);
    // Every number of a scale stands over or under a tick of its own.
    for (const l of hydrogen.labels.filter((l) => /^[\d\s]+$/.test(l.words))) expect(hydrogen.strokes.some((q) => q.pts.length === 2 && q.pts[0][0] === q.pts[1][0] && Math.abs(q.pts[1][1] - q.pts[0][1]) <= 6 && Math.abs(q.pts[0][0] - middle(l).x) < 0.5)).toBe(true);
    const rows = [...ELEMENTS.map((el) => ({ el, hidden: false })), { el: FILAMENT_LAMP, hidden: false }, { el: ELEMENTS[1], hidden: true }];
    for (let n = 1; n <= rows.length; n++) {
      const picture = drawn((ctx) => drawFingerprints(ctx, rows.slice(-n), { screen: true, small: true }));
      expect({ ...clean(picture.labels, SMALL_SPEC_W, smallFingerprintsHeight(n)), marked: marked(picture) }).toEqual({ ...CLEAN, marked: [] });
      const names = rows.slice(-n).map((r) => (r.hidden ? "?" : r.el.name));
      expect(picture.labels.map((l) => l.words)).toEqual(["Each element's own lines: its emission spectrum", ...names, "400", "450", "500", "550", "600", "650", "700", "750", "λ (nm)"]);
    }
  });

  it("a tap picks the nearest level, on its line or on its name", () => {
    for (const toScale of [false, true])
      for (let n = 1; n <= 6; n++) {
        expect(levelAt(220, smallLevelY(n, toScale), toScale, true)).toBe(n);
        for (const x of [SMALL_LEV_X0 - 30, SMALL_LEV_X1 + 30]) expect(levelAt(x, smallNameY(toScale)[n - 1], toScale, true)).toBe(n);
      }
    // Not to scale each level has at least 32 px of its own on a phone 390 px wide (336 px for the picture).
    for (let n = 1; n < 6; n++) expect(((smallLevelY(n, false) - smallLevelY(n + 1, false)) * 336) / SMALL_LEVELS_W).toBeGreaterThan(32);
    expect(levelAt(220, (smallLevelY(1, false) + smallLevelY(2, false)) / 2, false, true)).toBeNull();
  });
});

describe("Question mode on the graphs", () => {
  const s = { frequency: frequencyOf(400), workFunction: 2.4, intensity: 60, battery: 0, metalName: "Sodium", compare: null };
  const said = (kind: GraphKind, question: boolean, small: boolean, more: Partial<typeof s> = {}) =>
    written((ctx) => drawGraph(ctx, kind, { ...s, ...more }, "J", { screen: true, values: true, extend: true, gradient: true, question, small }))
      .map((l) => l.words)
      .join(" ");

  it.each([true, false])("hides the notes that answer the question (small: %s)", (small) => {
    const tell = /electrons|depend|any intensity/;
    for (const more of [{}, { battery: -6 }, { frequency: frequencyOf(700) }])
      for (const kind of ["ek-i", "i-i"] as const) {
        expect(said(kind, false, small, more)).toMatch(tell);
        expect(said(kind, true, small, more)).not.toMatch(tell);
      }
    expect(said("ek-f", false, small)).toContain("gradient = h = 6,6");
    expect(said("ek-f", true, small)).toContain("gradient = ?");
    expect(said("ek-f", true, small)).not.toContain("6,6");
  });
});

describe("the frequency graph on a laptop", () => {
  // One test for each unit, in and out of Question mode: all of them together take up to GitHub's 5 s a test.
  const EACH = METAL_LIST.flatMap((m) => (["J", "eV"] as const).flatMap((unit) => [false, true].map((question) => [`${m.name} ${m.workFunction}, in ${unit}${question ? ", Question mode" : ""}`, m, unit, question] as const)));
  it.each(EACH)("keeps its labels whole, apart and off its lines, with every other metal: %s", (_, m, unit, question) => {
    for (const other of [null, ...METALS.filter((o) => o.name !== m.name)])
          for (const wavelength of [250, 450, 1000]) {
            const s = { frequency: frequencyOf(wavelength), workFunction: m.workFunction, intensity: 60, battery: 0, metalName: m.name, compare: other };
            const picture = drawn((ctx) => drawGraph(ctx, "ek-f", s, unit, { screen: true, values: true, extend: true, gradient: true, question }));
            const at = `${other?.name} ${unit} ${question} ${wavelength}`;
            expect({ at, ...clean(picture.labels, GRAPH_W, GRAPH_H), marked: marked(picture, 0) }).toEqual({ at, ...CLEAN, marked: [] });
            expect(said(picture.labels)).toContain(question ? "gradient = ?" : "gradient = h");
          }
  });
});
