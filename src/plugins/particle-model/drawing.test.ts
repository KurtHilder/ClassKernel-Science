import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { DiffusionSetup, DiffusionSim, createDiffusion, lift, ringAt, stepDiffusion } from "./diffusion";
import {
  HEAT_BOX,
  SMALL_GRAPH_H,
  SMALL_GRAPH_W,
  SMALL_PIC_H,
  SMALL_PIC_W,
  drawDiffusion,
  drawDiffusionGraph,
  drawHeatGraph,
  drawHeating,
  drawPressure,
  drawPressureGraph,
  drawStates,
  onPlunger,
  plungerX,
  volumeAtX,
} from "./drawing";
import { HeatRun, SUBSTANCES, SUBSTANCE_IDS, SubstanceId, createRun, setHeater, stateAt, stepRun } from "./matter";
import { createBox } from "./particles";
import { N_MAX, createPressure, setCount, setGasTemperature, setVolume } from "./pressure";
import { createStates } from "./states";

const look = { screen: true, question: false, small: true };

/** Everything whole inside the picture, nothing on anything else, and nothing too small to read. */
function tidy(labels: Label[], w: number, h: number) {
  expect({ cut: cutOff(labels, w, h), over: onEachOther(labels), tiny: labels.filter((l) => l.size < 13).map((l) => l.words) }).toEqual({ cut: [], over: [], tiny: [] });
}
const words = (labels: Label[]) => labels.map((l) => l.words);

type Pt = [number, number];
const areaOf = ({ corners }: Label) => ({ l: corners[0][0], t: corners[0][1], r: corners[2][0], b: corners[2][1] });
function middle(label: Label): Pt {
  const { l, t, r, b } = areaOf(label);
  return [(l + r) / 2, (t + b) / 2];
}
/** How far a label's letters are from the nearest of these points. */
function away(label: Label, points: Pt[]) {
  const { l, t, r, b } = areaOf(label);
  return Math.min(...points.map(([x, y]) => Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b))));
}

/** The labels, and every line with its colour, width and dashes. The thinnest lead from a name to what it names. */
function drawn(draw: (ctx: CanvasRenderingContext2D) => void) {
  const lines: Array<{ pen: string; width: number; points: Pt[] }> = [];
  const pen: Record<string, unknown> = { strokeStyle: "", lineWidth: 1, dash: [] };
  let path: Pt[] = [];
  const labels = written((ctx) => {
    const seen: Record<string, unknown> = {
      setLineDash: (dash: number[]) => (pen.dash = dash),
      beginPath: () => (path = []),
      moveTo: (x: number, y: number) => path.push([x, y]),
      lineTo: (x: number, y: number) => path.push([x, y]),
      stroke: () => lines.push({ pen: JSON.stringify(pen), width: pen.lineWidth as number, points: path }),
    };
    draw(
      new Proxy(ctx, {
        get: (c, key) => seen[String(key)] ?? Reflect.get(c, key),
        set: (c, key, v) => (String(key) in pen && (pen[String(key)] = v), Reflect.set(c, key, v)),
      }),
    );
  });
  return { labels, lines, thin: lines.filter((l) => l.width === 0.8).map((l) => l.points) };
}

/** The number that a label writes, or null: "−114" and "2,5". */
const numberIn = (l: Label) => (/^[−\d][\d,]*$/.test(l.words) ? Number(l.words.replace("−", "-").replace(",", ".")) : null);

/** Where a value lies along a row (0) or a column (1) of numbers, read from the numbers themselves, which must stand evenly. */
function scaleOf(numbers: Label[], along: 0 | 1) {
  const marks = numbers.map((l) => ({ at: middle(l)[along], v: numberIn(l)! })).sort((a, b) => a.v - b.v);
  expect(marks.length).toBeGreaterThan(2);
  const [a, b] = [marks[0], marks[marks.length - 1]];
  const at = (v: number) => a.at + ((v - a.v) / (b.v - a.v)) * (b.at - a.at);
  for (const m of marks) expect(Math.abs(at(m.v) - m.at)).toBeLessThan(0.5);
  return at;
}
/** A graph's two scales, from the numbers along its axes. */
function scales(labels: Label[]) {
  const numbers = labels.filter((l) => numberIn(l) !== null);
  const foot = Math.max(...numbers.map((l) => middle(l)[1]));
  const under = numbers.filter((l) => Math.abs(middle(l)[1] - foot) < 1);
  return { X: scaleOf(under, 0), Y: scaleOf(numbers.filter((l) => !under.includes(l)), 1) };
}
/** A name beside its own part of a curve, or a thin line from it that ends there. */
function names(label: Label, part: Pt[], thin: Pt[][]) {
  if (away(label, part) < 26) return true;
  return thin.some(([from, to]) => away(label, [from]) < 9 && part.some(([x, y]) => Math.hypot(to[0] - x, to[1] - y) < 6));
}

/** A run that heats and cools for these seconds of model time, by turns. */
function run(id: SubstanceId, from: "top" | "bottom", turns: number[]): HeatRun {
  const r = createRun(id, from);
  turns.forEach((seconds, i) => {
    if (i) setHeater(r, r.heater === "heat" ? "cool" : "heat");
    stepRun(r, seconds);
  });
  return r;
}

describe("on a phone", () => {
  it("names the three boxes and their temperatures, or only letters them in question mode", () => {
    const states = createStates(3);
    for (const trace of [false, true])
      for (const forces of [false, true]) {
        const labels = written((ctx) => drawStates(ctx, states, { ...look, trace, forces }));
        const says = [...(forces ? ["Lines: forces between neighbours, thick where strong"] : []), ...(trace ? ["Red: one particle's path"] : [])].join(" ") || "The same particles: a solid, a liquid and a gas";
        expect(words(labels).slice(0, 6)).toEqual(["Solid", "ice at −15 °C", "Liquid", "water at 25 °C", "Gas", "steam at 110 °C"]);
        expect(words(labels).slice(6).filter(Boolean).join(" ")).toBe(says);
        tidy(labels, SMALL_PIC_W, SMALL_PIC_H.states);
        const asked = written((ctx) => drawStates(ctx, states, { ...look, question: true, trace, forces }));
        expect(words(asked).slice(0, 3)).toEqual(["A", "B", "C"]);
        expect(words(asked).slice(3).filter(Boolean).join(" ")).toBe(says);
        tidy(asked, SMALL_PIC_W, SMALL_PIC_H.states);
      }
  });

  it.each(SUBSTANCE_IDS)("writes the heating picture whole, with its thermometer: %s", (id) => {
    const s = SUBSTANCES[id];
    const box = createBox(HEAT_BOX, "gas", 373, 1);
    for (const [from, seconds] of [["bottom", 0], ["bottom", 200], ["top", 0], ["top", 4000], ["bottom", 4000]] as const) {
      const r = run(id, from, [seconds]);
      const T = stateAt(s, r.E).T;
      for (const question of [false, true]) {
        const labels = written((ctx) => drawHeating(ctx, box, r, stateAt(s, r.E), { ...look, question }));
        const reading = `${T.toFixed(0).replace("-", "−")} °C`;
        expect(words(labels)).toEqual(expect.arrayContaining([s.name, "100 g in a sealed box", reading]));
        expect(words(labels).filter((w) => w.startsWith("Melting point") || w.includes("oil")).length).toBe(question ? 0 : 2 + Number(stateAt(s, r.E).phase === "boiling"));
        // Its numbers stand evenly, the higher ones higher up, over the whole range.
        const numbers = labels.filter((l) => numberIn(l) !== null);
        const at = scaleOf(numbers, 1);
        expect(at(s.tMin)).toBeGreaterThan(at(s.tMax) + 200);
        tidy(labels, SMALL_PIC_W, SMALL_PIC_H.heating);
      }
    }
  });

  const TURNS = [[4000], [200, 120, 260, 90, 500], [300, 100, 200, 100, 600]];
  const RUNS = SUBSTANCE_IDS.flatMap((id) => (["bottom", "top"] as const).flatMap((from) => TURNS.map((turns) => [id, from, turns] as const)));

  it.each(RUNS)("names the graph's stretches and points, each beside its own: %s from the %s, %j s", (id, from, turns) => {
    const s = SUBSTANCES[id];
    const total = turns.reduce((a, b) => a + b, 0);
    // Along the whole run, not only at its end: names have to find room while the curve grows.
    for (const share of [0.02, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      let left = share * total;
      const r = run(id, from, turns.map((t) => ([t, left] = [Math.min(t, left), Math.max(0, left - t)])[0]));
      const { labels, thin } = drawn((ctx) => drawHeatGraph(ctx, r, { ...look, values: true }));
      tidy(labels, SMALL_GRAPH_W, SMALL_GRAPH_H);
      const { X, Y } = scales(labels);
      const plot = X(1) - X(0);
      const curve = r.history.map(([t, T]): Pt => [X(t / 60), Y(T)]);
      // Each stretch, by its name's first long one.
      const stretches = new Map<string, Pt[]>();
      for (let i = 1, start = 0; i <= curve.length; i++) {
        if (i < curve.length && r.history[i][2] === r.history[start][2]) continue;
        const [name, part] = [r.history[start][2], curve.slice(start, i)];
        if (part[part.length - 1][0] - part[0][0] > 0.0701 * (SMALL_GRAPH_W - 82) && !stretches.has(name)) stretches.set(name, part);
        start = i;
      }
      expect(plot).toBeGreaterThan(0);
      const at: Record<string, number> = { melting: s.mp, freezing: s.mp, boiling: s.bp, condensing: s.bp };
      for (const [name, part] of stretches) {
        const label = labels.find((l) => l.words === (name in at ? `${name} at ${at[name]} °C`.replace("-", "−") : name));
        expect({ name, share, there: !!label && names(label, part, thin) }).toEqual({ name, share, there: true });
      }
      const points = labels.filter((l) => / point /.test(l.words));
      const wanted = [`melting point ${s.mp} °C`, ...(s.bp < s.tMax ? [`boiling point ${s.bp} °C`] : [])].map((w) => w.replace("-", "−"));
      expect(words(points).sort()).toEqual(wanted.sort());
      // Each names its own dashed line, across the whole plot.
      const along = (T: number) => Array.from({ length: 80 }, (_, i): Pt => [54 + i * 4.5, Y(T)]);
      for (const p of points) expect({ share, words: p.words, there: names(p, along(p.words.startsWith("melting") ? s.mp : s.bp), thin) }).toEqual({ share, words: p.words, there: true });
      const asked = written((ctx) => drawHeatGraph(ctx, r, { ...look, question: true, values: true }));
      expect(words(asked).join(" ")).not.toMatch(/point|melting|boiling|freezing|condensing|liquid|solid| gas/);
    }
  });

  const runFor = (sim: DiffusionSim, seconds: number) => {
    for (let t = 0; t < seconds * 20; t++) stepDiffusion(sim, 1 / 20);
  };

  it.each(["gases", "ink", "tube"] as DiffusionSetup[])("writes the diffusion picture whole: %s", (setup) => {
    const sim = createDiffusion(setup, 100, 5);
    for (const seconds of [0, 2, 60]) {
      if (seconds === 2 && setup === "gases") lift(sim);
      runFor(sim, seconds);
      for (const question of [false, true]) {
        const labels = written((ctx) => drawDiffusion(ctx, sim, { ...look, question, clock: 1 }));
        const time = `t = ${sim.t.toFixed(0)} s`;
        const ring = setup === "tube" && !question ? ringAt(sim) : null;
        const need = {
          gases: ["Bromine (brown)", "Air (pale blue)", ...(sim.open ? [time] : ["partition", "Lift the partition to start"])],
          ink: ["Ink in water", "100 °C", "halfway", "down", time],
          tube: ["NH₃", "HCl", "ammonia solution", "concentrated hydrochloric acid", "ammonia, NH₃", "hydrogen chloride, HCl", "ammonium chloride, NH₄Cl", "air", time, ...[0, 20, 40, 60, 80, 100].map((cm) => `${cm} cm`), ...(ring === null ? [] : ["the white ring of NH₄Cl,", `${(100 * ring).toFixed(0)} cm from the NH₃ end`])],
        }[setup];
        expect(words(labels)).toEqual(expect.arrayContaining(need));
        expect(words(labels)).toHaveLength(need.length + (setup === "tube" ? 2 : 0)); // "cotton wool soaked in", twice
        tidy(labels, SMALL_PIC_W, SMALL_PIC_H[setup]);
      }
    }
    if (setup === "tube") expect(ringAt(sim)).not.toBeNull();
  });

  it.each(["gases", "ink"] as DiffusionSetup[])("keeps the diffusion graph's names still, outside the plot: %s", (setup) => {
    for (const [first, second] of [[0, 100], [100, 0], [100, 100]]) {
      const [a, b] = [first, second].map((T) => createDiffusion(setup, T, 5));
      const held = { history: a.history, label: `kept run (${first} °C)` };
      if (setup === "gases") [a, b].forEach(lift);
      runFor(a, 30);
      const places = new Set<string>();
      for (const seconds of [0.05, 2, 8, 30]) {
        runFor(b, seconds);
        const labels = written((ctx) => drawDiffusionGraph(ctx, b, held, { ...look, values: true }));
        tidy(labels, SMALL_GRAPH_W, SMALL_GRAPH_H);
        const { X, Y } = scales(labels);
        const find = (w: string) => labels.filter((l) => l.words === w).map(middle);
        const [kept, now, evenly, mixed] = [held.label, `now (${second} °C)`, "evenly", "mixed"].map(find);
        expect([kept, now, evenly, mixed].map((l) => l.length)).toEqual([1, 1, 1, 1]);
        places.add(JSON.stringify([kept, now, evenly, mixed]));
        // Under the numbers, and past the end of the line at 50 %.
        for (const [, y] of [kept[0], now[0]]) expect(y).toBeGreaterThan(Y(0) + 25);
        for (const [x] of [evenly[0], mixed[0]]) expect(x).toBeGreaterThan(X(b.t > 30 ? 50 : 30) + 15);
        expect((evenly[0][1] + mixed[0][1]) / 2).toBeCloseTo(Y(50), 6);
      }
      expect(places.size).toBe(1);
      const alone = words(written((ctx) => drawDiffusionGraph(ctx, b, null, { ...look, values: true })));
      expect(alone).toEqual(expect.arrayContaining(["evenly", "mixed"]));
      expect(alone.join(" ")).not.toMatch(/now|kept/);
    }
  });

  it("draws each of the two runs just as the key under the graph shows it", () => {
    const [a, b] = [createDiffusion("ink", 25, 5), createDiffusion("ink", 80, 6)];
    [a, b].forEach((sim) => runFor(sim, 12));
    const { labels, lines } = drawn((ctx) => drawDiffusionGraph(ctx, b, { history: a.history, label: "kept run (25 °C)" }, { ...look, values: true }));
    // Each run's line in the key is the one that ends just before its name.
    const inKey = (name: string) => {
      const { l } = areaOf(labels.find((x) => x.words === name)!);
      const y = middle(labels.find((x) => x.words === name)!)[1];
      return lines.filter(({ points: p }) => p.length === 2 && p[0][1] === y && p[1][1] === y && l - p[1][0] > 0 && l - p[1][0] < 10).map((x) => x.pen);
    };
    // Each curve, by its own readings.
    const { X, Y } = scales(labels);
    const curve = (history: Array<[number, number]>) =>
      lines.filter(({ points }) => points.length === history.length && points.every(([x, y], i) => Math.hypot(x - X(history[i][0]), y - Y(100 * history[i][1])) < 1)).map((x) => x.pen);
    const [kept, now] = [curve(a.history), curve(b.history)];
    expect([kept.length, now.length]).toEqual([1, 1]);
    expect(kept).not.toEqual(now);
    expect(inKey("kept run (25 °C)")).toEqual(kept);
    expect(inKey("now (80 °C)")).toEqual(now);
  });

  it("marks the white ring at the place on the scale that its words say", () => {
    const sim = createDiffusion("tube", 100, 5);
    runFor(sim, 60);
    const { labels, lines } = drawn((ctx) => drawDiffusion(ctx, sim, { ...look, clock: 1 }));
    const [zero, hundred] = ["0 cm", "100 cm"].map((w) => areaOf(labels.find((l) => l.words === w)!));
    const says = Number(/^(\d+) cm from the NH₃ end$/.exec(labels.find((l) => l.words.endsWith("from the NH₃ end"))!.words)![1]);
    const marks = lines.filter(({ points: p, width }) => width === 1.5 && p.length === 2 && p[0][0] === p[1][0]);
    expect(marks).toHaveLength(1);
    expect(Math.abs(marks[0].points[0][0] - (zero.l + (says / 100) * (hundred.r - zero.l)))).toBeLessThan(4);
  });

  it("writes the syringe, its scale and the gauge whole at every setting", () => {
    for (const volume of [0, 50, 100])
      for (const temperature of [-100, 25, 1000])
        for (const question of [false, true]) {
          const gas = createPressure(2);
          setCount(gas, N_MAX);
          setGasTemperature(gas, temperature);
          setVolume(gas, volume);
          const labels = written((ctx) => drawPressure(ctx, gas, { ...look, question }));
          expect(words(labels)).toEqual(expect.arrayContaining(["0", "20", "40", "60", "80", "100", "cm³", "200", "300", "400", "500", "600", "kPa", `${N_MAX} particles`]));
          tidy(labels, SMALL_PIC_W, SMALL_PIC_H.pressure);
          // The scale's numbers stand where the plunger is at that volume.
          const scale = labels.filter((l) => numberIn(l) !== null && middle(l)[1] < 40);
          expect(scale.map((l) => numberIn(l))).toEqual([0, 20, 40, 60, 80, 100]);
          for (const l of scale) expect(middle(l)[0]).toBeCloseTo(plungerX(numberIn(l)!, true), 6);
          const graph = written((ctx) => drawPressureGraph(ctx, gas, { ...look, question, values: true }));
          expect(words(graph)).toEqual(expect.arrayContaining(["pressure (kPa)", "time (s)"]));
          scales(graph);
          tidy(graph, SMALL_GRAPH_W, SMALL_GRAPH_H);
        }
  });

  it("finds the finger on the small syringe", () => {
    for (const volume of [20, 50, 100]) {
      const x = plungerX(volume, true);
      expect(volumeAtX(x, true)).toBeCloseTo(volume);
      expect(x).toBeLessThan(SMALL_PIC_W - 60);
      // 22 px of a 336 px picture round the plunger.
      const room = (22 * SMALL_PIC_W) / 336;
      expect(onPlunger(x - room, 118, volume, true)).toBe(true);
      expect(onPlunger(x + room, 118, volume, true)).toBe(true);
      // The gauge below is not the plunger.
      expect(onPlunger(x, 320, volume, true)).toBe(false);
    }
  });
});
