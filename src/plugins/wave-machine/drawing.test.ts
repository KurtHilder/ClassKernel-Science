import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { APP_H, APP_W, GRAPH_H, GRID, GRAPH_W, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawGraph, drawScene } from "./drawing";
import { LENGTH, WaveMode, WaveParams, WaveState, antinodes, displacementAt, features, nodes, sendPulse, startState, step, wavelength } from "./waveModel";
import { DEFAULT_PARAMS, WaveGraph } from "./waveStore";

const look = { screen: true, question: false, labels: false, parts: false, grid: false, values: true };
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

// ---------- on a phone ----------

const PHONE = { screen: true, question: false, labels: true, parts: true, grid: true, small: true, values: true };
const TABS = Object.keys(SMALL_APP_H) as WaveMode[];

/** What a picture writes; every straight piece (a box is four) and circle it draws, in scene units; its longest line; and, apart, the pale grid that the rest lies on. */
function drawn(draw: (ctx: CanvasRenderingContext2D) => void) {
  const lines: number[][] = [];
  const squares: number[][] = [];
  const circles: number[][] = [];
  let path: number[][] = [];
  let curve: number[][] = [];
  const box = (x: number, y: number, w: number, h: number) => lines.push([x, y, x + w, y], [x, y + h, x + w, y + h], [x, y, x, y + h], [x + w, y, x + w, y + h]);
  const seen: Record<string | symbol, unknown> = {
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([x, y]),
    lineTo: (x: number, y: number) => {
      lines.push([...path[path.length - 1], x, y]);
      path.push([x, y]);
      if (path.length > curve.length) curve = path;
    },
    rect: box,
    roundRect: box,
    strokeRect: box,
    arc: (...circle: number[]) => circles.push(circle.slice(0, 3)),
    ellipse: (x: number, y: number, a: number, b: number) => box(x - a, y - b, 2 * a, 2 * b),
  };
  const labels = written((ctx) => {
    const lineTo = seen.lineTo as (x: number, y: number) => void;
    seen.lineTo = (x: number, y: number) => {
      if (GRID.screen.includes(String(ctx.strokeStyle))) squares.push([...path[path.length - 1], x, y]);
      else lineTo(x, y);
    };
    draw(new Proxy(ctx, { get: (c, key) => seen[key] ?? Reflect.get(c, key) }));
  });
  return { labels, lines, squares, circles, curve };
}
type Drawn = Pick<ReturnType<typeof drawn>, "labels" | "lines" | "circles">;

const middleOf = ({ corners }: Label) => Math.round((corners[0][0] + corners[1][0]) * 5e5) / 1e6;
const places = (all: number[]) => all.map((x) => Math.round(x * 1e6) / 1e6);
/** Every word, whichever lines they stand on. */
const wordsOf = (labels: Label[]) => labels.flatMap((l) => l.words.split(" ")).filter((w) => w).sort();

/** The labels that something is drawn over. */
function struck({ labels, lines, circles }: Drawn): string[] {
  return labels
    .filter(({ corners }) => {
      const [[a, b], , [c, d]] = corners;
      const crosses = ([x1, y1, x2, y2]: number[]) => {
        // The share of the piece inside the box.
        let [t0, t1] = [0, 1];
        for (const [p, q] of [[x1 - x2, x1 - a], [x2 - x1, c - x1], [y1 - y2, y1 - b], [y2 - y1, d - y1]]) {
          if (p === 0 && q < 0) return false;
          if (p < 0) t0 = Math.max(t0, q / p);
          if (p > 0) t1 = Math.min(t1, q / p);
        }
        return t0 <= t1;
      };
      return lines.some(crosses) || circles.some(([x, y, r]) => Math.hypot(x - Math.min(c, Math.max(a, x)), y - Math.min(d, Math.max(b, y))) < r);
    })
    .map((l) => l.words);
}

/** The run after t seconds, with a pulse sent from each of these ends at the start. */
function after(p: WaveParams, t: number, from: Array<"left" | "right"> = []): WaveState {
  const s = startState();
  s.pulses = from.map((end) => sendPulse(end, p[end]));
  step(s, p, t);
  return s;
}

const KINDS = ["transverse", "longitudinal"] as const;
/** Waves from one end of the sliders to the other: λ from 0,25 m to 25 m. */
const WAVES = KINDS.flatMap((kind) => [0.2, 0.35, 0.5, 0.95, 1.45, 2].flatMap((f) => [0.5, 1, 2, 3.3, 5].flatMap((v) => [0.1, 0.8].map((amp): WaveParams => ({ ...DEFAULT_PARAMS, kind, f, v, amp })))));

/** A tab's settings from one end of the sliders to the other, each at several moments. */
function* moments(mode: WaveMode): Generator<[WaveParams, WaveState]> {
  const set = { ...DEFAULT_PARAMS, mode };
  if (mode === "waves")
    // The first moment as the wave sets off, the others with the rope full.
    for (const wave of WAVES) for (let k = 0; k < 6; k++) yield [{ ...wave, mark: (k * 7) % 11 }, after(wave, k ? 25 + (k * 0.618) / wave.f : 0.6 / wave.f)];
  if (mode === "pulses")
    for (const left of [-0.8, -0.25, 0, 0.5, 0.8])
      for (const right of [-0.8, 0.3, 0.8])
        for (let t = 0; t <= 6; t += 0.25) yield [{ ...set, left, right }, after({ ...set, left, right }, t, ["left", "right"])];
  if (mode === "reflection")
    for (const end of ["fixed", "free"] as const)
      for (const left of [-0.8, -0.25, 0.5, 0.8])
        for (let t = 0; t <= 11; t += 0.25) yield [{ ...set, end, left }, after({ ...set, end, left }, t, ["left"])];
  if (mode === "standing")
    for (let harmonic = 1; harmonic <= 6; harmonic++)
      for (const v of [0.5, 3.3])
        for (const amp of [0.1, 0.45, 0.8])
          for (let k = 0; k < 6; k++) yield [{ ...set, harmonic, v, amp, mark: k * 2 }, after({ ...set, harmonic, v, amp }, 20 + k * 0.618)];
}

const comma = (x: number) => `${Math.round(x * 100) / 100}`.replace(".", ",");

/** What must be written in every picture of these settings. */
function expected(p: WaveParams): string[] {
  const always = [...Array.from({ length: 11 }, (_, m) => `${m}`), `position along the ${p.mode === "waves" && p.kind === "longitudinal" ? "spring" : "rope"} (m)`];
  if (p.mode === "pulses") return [...always, "Two pulses meet: superposition"];
  if (p.mode === "reflection") return [...always, `A pulse reflected at a ${p.end} end`, p.end === "fixed" ? "A fixed end: tied to the wall" : "A free end: a ring that slides on a pole"];
  if (p.mode === "standing") return [...always, `A standing wave: harmonic ${p.harmonic}, v = ${comma(p.v)} m·s⁻¹`, "N", "A", p.harmonic > 1 ? `λ = ${comma(20 / p.harmonic)} m` : "λ/2 = 10 m"];
  const long = p.kind === "longitudinal";
  return [
    ...always,
    `A ${p.kind} wave: f = ${comma(p.f)} Hz, v = ${comma(p.v)} m·s⁻¹`,
    "the wave travels",
    `The red particle only moves ${long ? "back and forth" : "up and down"}:`,
    "the energy travels, not the rope",
    `λ = ${comma(p.v / p.f)} m`,
    ...(long ? ["C: compression   R: rarefaction", "The spring carries on: no reflection"] : [`A = ${comma(p.amp)} m`, "A", "The rope carries on: no reflection"]),
  ];
}

/** Metres along the rope, or the spring, to where they are in the small scene. */
const along = (p: WaveParams) => {
  const [from, to] = p.mode === "standing" ? [49, 428] : p.kind === "longitudinal" ? [64, 412] : [71, 406];
  return { X: (x: number) => from + (x * (to - from)) / LENGTH, perMetre: (to - from) / LENGTH };
};
/** The two ends of the λ mark on the rope: strokes 12 units high, as the ruler's longest ones under them are. */
const ends = ({ lines }: Drawn, { mode }: WaveParams) => lines.filter(([x1, y1, x2, y2]) => x1 === x2 && y2 - y1 === 12 && y1 < SMALL_APP_H[mode] - 58).map(([x]) => x);
/** Waves, from the longest to the shortest. */
const RIDES = [[0.2, 5], [0.35, 3.3], [0.5, 2], [0.95, 3.3], [2, 5], [0.5, 0.5], [1.45, 1], [2, 0.5]].flatMap(([f, v]) => KINDS.map((kind) => [kind, f, v] as const));

describe("on a phone", () => {
  it.each([["waves", 720], ["pulses", 375], ["reflection", 360], ["standing", 216]] as const)("writes everything big enough to read, whole, apart, and clear of the rope: %s", (mode, pictures) => {
    let looked = 0;
    const faults = new Set<string>();
    for (const [p, s] of moments(mode)) {
      const picture = drawn((ctx) => drawScene(ctx, p, s, PHONE));
      const { labels } = picture;
      const words = labels.map((l) => l.words);
      const say = (kind: string, which: string[]) => which.forEach((w) => faults.add(`${kind}: ${w} (${p.kind} f ${p.f} v ${p.v} A ${p.amp} n ${p.harmonic} ${p.left} ${p.right}, ${s.t.toFixed(2)} s)`));
      say("missing", expected(p).filter((w) => !words.includes(w)));
      // 14 units are 10,5 pixels on a phone 390 pixels wide.
      say("too small", labels.filter((l) => l.size < 14).map((l) => l.words));
      say("cut off", cutOff(labels, SMALL_APP_W, SMALL_APP_H[p.mode]));
      say("on each other", onEachOther(labels));
      say("struck", struck(picture));
      looked++;
    }
    expect([...faults].slice(0, 12)).toEqual([]);
    expect(looked).toBe(pictures);
  });

  it("names every crest and trough, C and R at its place, and with many on the rope one in so many, evenly", () => {
    let [all, some] = [0, 0];
    for (const [p, s] of moments("waves")) {
      const { labels } = drawn((ctx) => drawScene(ctx, p, s, PHONE));
      const { X, perMetre } = along(p);
      const long = p.kind === "longitudinal";
      const { high, low } = features(s, p);
      const apart = wavelength(p) * perMetre;
      const named = (long ? ["C", "R"] : ["crest", "trough"]).map((name) => labels.filter((l) => l.words === name).map(middleOf));
      for (const [k, on] of [high, low].entries()) {
        // Where a name may stand: the hand is over the rope's first 0,6 m.
        const spots = on.filter((x) => long || x > 0.6).map(X);
        for (const x of named[k]) expect(Math.min(...spots.map((spot) => Math.abs(spot - x)))).toBeLessThan(2e-6);
        if (apart >= 64) {
          expect(named[k].length).toBe(spots.length);
          all += spots.length;
        } else if (s.t > 20) {
          // Evenly: from each name to the next as few waves as leave room for them, C and R in turn in one row.
          const waves = long ? Math.ceil(56 / apart) | 1 : Math.ceil(64 / apart);
          for (const [i, x] of named[k].slice(1).entries()) expect((x - named[k][i]) / apart).toBeCloseTo(waves, 6);
          expect(named[k].length).toBeGreaterThan(1);
          some += named[k].length;
        }
      }
    }
    expect(all).toBeGreaterThan(300);
    expect(some).toBeGreaterThan(1000);
  });

  it.each(RIDES)("lets the names ride along with the wave: %s, %s Hz, %s m·s⁻¹", (kind, f, v) => {
    const p = { ...DEFAULT_PARAMS, kind, f, v };
    const s = after(p, 25);
    const { X, perMetre } = along(p);
    const every = p.v / 60;
    const look = () => {
      const picture = drawn((ctx) => drawScene(ctx, p, s, PHONE));
      const at = (names: string[]) => picture.labels.filter((l) => names.includes(l.words)).map(middleOf);
      return { names: at(["crest", "trough", "C", "R"]), mark: ends(picture, p), lambda: at(["λ"]) };
    };
    let before = look();
    let [lost, jumps, hops, marked] = [0, 0, 0, 0];
    // Twelve seconds of a run, 60 pictures a second.
    for (let k = 0; k < 720; k++) {
      step(s, p, 1 / 60);
      const now = look();
      const moved = (x: number, all: number[]) => all.some((to) => Math.abs(to - x - every * perMetre) < 1e-5);
      // A name goes only as what it names leaves the rope.
      for (const x of before.names) if (x + every * perMetre < X(LENGTH - 0.05) - 1e-5 && !moved(x, now.names)) lost++;
      if (now.mark.length) {
        marked++;
        expect(now.mark.length).toBe(2);
        // From crest to crest: one wavelength.
        expect(now.mark[1] - now.mark[0]).toBeCloseTo(wavelength(p) * perMetre, 6);
        const { high } = features(s, p);
        for (const x of now.mark) expect(Math.min(...high.map((c) => Math.abs(X(c) - x)))).toBeLessThan(1e-6);
        expect(now.lambda.length).toBe(1);
        if (before.mark.length) {
          if (!moved(before.mark[1], [now.mark[1]])) jumps++;
          else if (!moved(before.lambda[0], now.lambda)) hops++;
        }
      }
      before = now;
    }
    expect(lost).toBe(0);
    // Two crests at a time fit on the rope: they are marked at almost every moment.
    const fits = LENGTH / wavelength(p);
    if (fits > 2.1) expect(marked).toBe(720);
    if (fits < 1) expect(marked).toBe(0);
    // The mark goes back once for every ride along the rope, and its name changes sides once in a ride at most.
    const rides = (12 * p.v) / (Math.max(1, Math.floor(9.9 / wavelength(p)) - 1) * wavelength(p));
    expect(jumps).toBeLessThanOrEqual(Math.ceil(rides));
    expect(hops).toBeLessThanOrEqual(Math.ceil(rides) + 1);
  });

  it("gives the values the laptop gives, and marks A from the rest position up to the crests", () => {
    for (const amp of [0.1, 0.4, 0.8]) {
      const p = { ...DEFAULT_PARAMS, amp };
      const s = after(p, 27.3);
      const { labels, lines } = drawn((ctx) => drawScene(ctx, p, s, PHONE));
      const laptop = drawn((ctx) => drawScene(ctx, p, s, { ...PHONE, small: false })).labels.map((l) => l.words);
      for (const value of [`A = ${comma(amp)} m`, "λ = 4 m"]) {
        expect(laptop).toContain(value);
        expect(labels.map((l) => l.words)).toContain(value);
      }
      // The arrow past the rope's end, where there is room for one: 90 units for a metre, up from the rest position.
      const arrow = lines.filter(([x1, , x2]) => x1 === 420 || x2 === 420).flatMap(([, y1, , y2]) => [y1, y2]);
      if (amp < 0.2) expect(arrow).toEqual([]);
      else {
        expect(Math.max(...arrow)).toBe(226);
        expect(Math.min(...arrow)).toBeCloseTo(226 - 90 * amp + 1, 6);
      }
    }
  });

  it("points at a mark too short for its arrows from outside", () => {
    for (const [f, v, outside] of [[2, 0.5, true], [0.5, 2, false]] as const) {
      const p = { ...DEFAULT_PARAMS, f, v };
      const picture = drawn((ctx) => drawScene(ctx, p, after(p, 27.3), PHONE));
      const [from, to] = ends(picture, p);
      const y = picture.lines.find(([x1, y1, x2, y2]) => x1 === x2 && y2 - y1 === 12 && y1 < SMALL_APP_H.waves - 58)![1] + 6;
      const shafts = picture.lines.filter(([, y1, , y2]) => y1 === y && y2 === y).map(([x1]) => x1);
      expect(shafts.length).toBe(2);
      expect(shafts[0] < from && shafts[1] > to).toBe(outside);
    }
  });

  it("puts N under every node and A over every antinode, clear of the rope's swing, and marks two loops", () => {
    for (const [p, s] of moments("standing")) {
      const picture = drawn((ctx) => drawScene(ctx, p, s, PHONE));
      const { X, perMetre } = along(p);
      const at = (name: string) => picture.labels.filter((l) => l.words === name);
      const [n, a] = [at("N"), at("A")];
      expect(n.map(middleOf)).toEqual(places(nodes(p).map((x) => X(x) + (x === 0 ? 12 : x === LENGTH ? -12 : 0))));
      expect(a.map(middleOf)).toEqual(places(antinodes(p).map(X)));
      const swing = 2 * p.amp * 90;
      for (const l of n) expect(l.corners[0][1]).toBeGreaterThan(206 + swing);
      for (const l of a) expect(l.corners[2][1]).toBeLessThan(206 - swing);
      const [from, to] = ends(picture, p);
      expect(from).toBe(X(0));
      expect((to - from) / perMetre).toBeCloseTo(p.harmonic > 1 ? 20 / p.harmonic : 10, 6);
    }
  });

  it("points an arrow over each pulse the way it goes, also after its reflection", () => {
    const going = (p: WaveParams, s: WaveState) => {
      const [{ lines }, bare] = [true, false].map((labels) => drawn((ctx) => drawScene(ctx, p, s, { ...PHONE, labels })));
      const key = (l: number[]) => l.map((n) => n.toFixed(3)).join();
      const plain = new Set(bare.lines.map(key));
      // What the arrows add: each one's shaft is level.
      return lines.filter((l) => l[1] === l[3] && !plain.has(key(l))).map(([x1, y, x2]) => ({ way: Math.sign(x2 - x1), at: (x1 + x2) / 2, y }));
    };
    const meet = { ...DEFAULT_PARAMS, mode: "pulses" as const, left: 0.5, right: -0.3 };
    for (const t of [1.5, 3, 4.5]) {
      const [a, b] = going(meet, after(meet, t, ["left", "right"]));
      expect([a.way, b.way]).toEqual([1, -1]);
      // The one that goes up has its arrow above the rope, the other below it.
      expect(a.y).toBeLessThan(208);
      expect(b.y).toBeGreaterThan(208);
    }
    // While they lie on top of each other the rope is as high as both together, and the arrows are above that.
    const both = { ...meet, left: 0.5, right: 0.3 };
    const over = going(both, after(both, 3, ["left", "right"]));
    expect(over.length).toBe(2);
    for (const { y } of over) expect(y).toBeLessThan(208 - 90 * 0.8 - 10);
    for (const end of ["fixed", "free"] as const) {
      const p = { ...DEFAULT_PARAMS, mode: "reflection" as const, end, left: 0.5 };
      const [there] = going(p, after(p, 3, ["left"]));
      const [back] = going(p, after(p, 8, ["left"]));
      expect([there.way, back.way]).toEqual([1, -1]);
      expect(there.y).toBeLessThan(196);
      // Upside down from a fixed end, the same way up from a free one.
      expect(back.y > 196).toBe(end === "fixed");
    }
  });

  it("tells no more than a laptop does in Question mode or with the labels off", () => {
    for (const mode of TABS)
      for (const kind of KINDS)
        for (const off of [{ question: true }, { labels: false }]) {
          const p = { ...DEFAULT_PARAMS, mode, kind };
          const s = after(p, 12, mode === "pulses" ? ["left", "right"] : ["left"]);
          const [phone, laptop] = [true, false].map((small) => wordsOf(drawn((ctx) => drawScene(ctx, p, s, { ...PHONE, ...off, small })).labels));
          expect(phone).toEqual(laptop);
          const history = noted(p, 12);
          for (const graph of ["position", "time"] as const) {
            const [there, here] = [true, false].map((small) => wordsOf(drawn((ctx) => drawGraph(ctx, { kind: graph, p, s, history }, { ...PHONE, ...off, small }, true)).labels).filter((w) => /[a-zλ]/i.test(w)));
            expect(there.filter((w) => !here.includes(w))).toEqual([]);
          }
        }
  });

  /** The red particle's displacement over the 10 s before t, 100 times a second, as the tool notes it down. */
  function noted(p: WaveParams, t: number): Array<[number, number]> {
    const s = startState();
    const history: Array<[number, number]> = [];
    if (t > 10) step(s, p, t - 10);
    while (s.t < t - 1e-9) {
      step(s, p, 0.01);
      history.push([s.t, displacementAt(s, p, p.mark)]);
    }
    return history;
  }

  it.each(["position", "time"] as const)("writes the graph's numbers, names and values whole, apart and clear of the curve: %s", (kind: WaveGraph) => {
    let [looked, marked] = [0, 0];
    for (const mode of TABS) {
      const cases: Array<[WaveParams, WaveState]> = mode === "waves" ? WAVES.map((p, k) => [{ ...p, mark: (k * 3) % 11 }, after(p, [7, 13.37, 28.9][k % 3])]) : [...moments(mode)].filter((_, k) => k % 7 === 0);
      for (const [p, s] of cases) {
        const { labels, curve } = drawn((ctx) => drawGraph(ctx, { kind, p, s, history: kind === "time" ? noted(p, s.t) : [] }, PHONE, true));
        const what = `${mode} ${p.kind} f ${p.f} v ${p.v} A ${p.amp} at ${s.t} s`;
        const words = labels.map((l) => l.words);
        const long = mode === "waves" && p.kind === "longitudinal";
        const name = kind === "position" ? "λ" : "T";
        const value = kind === "position" ? `λ = ${comma(wavelength(p))} m` : `T = ${comma(1 / p.f)} s`;
        const from = kind === "position" ? 0 : Math.max(0, Math.ceil(s.t - 10 - 1e-9));
        const wanted = [kind === "position" ? "position (m)" : "time (s)", long ? "displacement along the spring (m)" : "displacement (m)", ...[0, 2, 4, 6, 8, 10].map((n) => `${from + n}`), ...(mode === "waves" ? ["-1", "-0,5", "0", "0,5", "1"] : ["-2", "-1", "0", "1", "2"])];
        // The value stands there with its mark, and never without it.
        if (words.includes(name)) {
          marked++;
          wanted.push(value);
        } else expect(words.join(), what).not.toContain("=");
        const minus = (w: string) => w.replace("−", "-");
        expect({ what, missing: wanted.filter((w) => !words.map(minus).includes(minus(w))) }).toEqual({ what, missing: [] });
        const line = curve.slice(1).map((to, k) => [...curve[k], ...to]);
        expect({ what, cut: cutOff(labels, SMALL_W, SMALL_H), over: onEachOther(labels), struck: struck({ labels, lines: line, circles: [] }) }).toEqual({ what, cut: [], over: [], struck: [] });
        // 13 units are 10,4 pixels in the graph's box.
        expect(Math.min(...labels.map((l) => l.size)), what).toBeGreaterThanOrEqual(13);
        // The curve stays inside the plot; against time there is none yet as the run begins.
        expect(curve.length > 20, what).toBe(kind === "position" || s.t > 0);
        if (curve.length > 20) {
          expect(Math.min(...curve.map(([, y]) => y)), what).toBeGreaterThanOrEqual(30);
          expect(Math.max(...curve.map(([, y]) => y)), what).toBeLessThanOrEqual(SMALL_H - 46);
        }
        looked++;
      }
    }
    expect(looked).toBe(120 + 54 + 52 + 31);
    expect(marked).toBeGreaterThan(60);
  });

  it("marks one period between the graph's last two peaks", () => {
    const p = { ...DEFAULT_PARAMS, f: 0.35 };
    const { labels, lines } = drawn((ctx) => drawGraph(ctx, { kind: "time", p, s: after(p, 20), history: noted(p, 20) }, PHONE, true));
    expect(labels.map((l) => l.words)).toContain("T = 2,86 s");
    const strokes = lines.filter(([x1, y1, x2, y2]) => x1 === x2 && y2 - y1 === 12).map(([x]) => x);
    // The plot's 332 units are 10 s.
    expect(((strokes[1] - strokes[0]) / 332) * 10).toBeCloseTo(1 / 0.35, 1);
  });

  it("has in teacher mode a box of each picture's own shape", () => {
    const css = readFileSync(new URL("./wave-machine.css", import.meta.url), "utf8");
    for (const mode of TABS) expect(css).toMatch(new RegExp(`\\.tm-stage:has\\(\\.wm-${mode}\\) > \\.tm-picture-box \\{[^}]*aspect-ratio: ${SMALL_APP_W} / ${SMALL_APP_H[mode]};`));
  });
});

// ---------- on a laptop ----------

describe("the grid behind the wave", () => {
  const SCREEN = { ...PHONE, labels: false, parts: false };
  /** The grid's upright and level lines, where they are, in order and once each. */
  const gridOf = ({ squares }: { squares: number[][] }) => {
    const once = (all: number[]) => [...new Set(places(all))].sort((a, b) => a - b);
    return { upright: once(squares.filter(([x1, , x2]) => x1 === x2).map(([x]) => x)), level: once(squares.filter(([, y1, , y2]) => y1 === y2).map(([, y]) => y)) };
  };

  it.each([true, false])("is to scale, with its numbers at their lines, and the red particle on it where the model has it (phone: %s)", (small) => {
    for (const mode of TABS)
      for (const mark of [0, 2.5, 7, 10]) {
        const p: WaveParams = { ...DEFAULT_PARAMS, mode, mark, left: 0.8, amp: 0.8 };
        const s = after(p, 4.3, ["left", "right"].slice(0, mode === "pulses" ? 2 : 1) as Array<"left" | "right">);
        const picture = drawn((ctx) => drawScene(ctx, p, s, { ...SCREEN, small }));
        const { upright, level } = gridOf(picture);
        const far = mode === "waves" ? 10 : 16;
        // Every 0,5 m along and every 0,1 m up and down, evenly.
        expect(upright.length).toBe(21);
        expect(level.length).toBe(2 * far + 1);
        const [across, up] = [upright[1] - upright[0], level[1] - level[0]];
        upright.forEach((x, k) => expect(x).toBeCloseTo(upright[0] + k * across, 5));
        level.forEach((y, k) => expect(y).toBeCloseTo(level[0] + k * up, 5));
        // The ruler's metres and the scale's half metres stand at their lines.
        const middle = (l: Label) => [(l.corners[0][0] + l.corners[1][0]) / 2, (l.corners[0][1] + l.corners[2][1]) / 2];
        const numbers = picture.labels.filter((l) => /^−?\d+(,5)?$/.test(l.words)).map((l) => ({ is: Number(l.words.replace("−", "-").replace(",", ".")), at: middle(l) }));
        const [scale, ruler] = [numbers.filter((n) => n.at[0] < upright[0] - 1), numbers.filter((n) => n.at[0] >= upright[0] - 1)];
        expect(ruler.length).toBe(11);
        for (const n of ruler) expect(n.at[0]).toBeCloseTo(upright[2 * n.is], 5);
        expect(scale.length).toBe(mode === "waves" ? 5 : 7);
        for (const n of scale) expect(n.at[1]).toBeCloseTo(level[far - 10 * n.is], 5);
        // The red particle, read off the grid.
        const [x, y] = picture.circles.find(([, , r]) => r === 8)!;
        expect((x - upright[0]) / (2 * across)).toBeCloseTo(mark, 5);
        expect((level[far] - y) / (10 * up)).toBeCloseTo(displacementAt(s, p, mark), 5);
      }
  });

  it("reaches as far as the rope ever goes", () => {
    for (const small of [true, false])
      for (const mode of TABS)
        for (const [p, s] of moments(mode)) {
          if (p.mode === "waves" && p.kind === "longitudinal") continue;
          const picture = drawn((ctx) => drawScene(ctx, p, s, { ...SCREEN, small }));
          const { level } = gridOf(picture);
          const ys = picture.curve.map(([, y]) => y);
          expect(Math.min(...ys)).toBeGreaterThanOrEqual(level[0] - 1e-6);
          expect(Math.max(...ys)).toBeLessThanOrEqual(level[level.length - 1] + 1e-6);
        }
  });

  it("has only the lines along a spring, and goes away with its switch", () => {
    for (const small of [true, false]) {
      const spring = { ...DEFAULT_PARAMS, kind: "longitudinal" as const };
      const lines = gridOf(drawn((ctx) => drawScene(ctx, spring, after(spring, 6), { ...SCREEN, small })));
      expect([lines.upright.length, lines.level.length]).toEqual([21, 0]);
      const off = drawn((ctx) => drawScene(ctx, DEFAULT_PARAMS, after(DEFAULT_PARAMS, 6), { ...SCREEN, small, grid: false }));
      expect(off.squares).toEqual([]);
      expect(off.labels.map((l) => l.words)).not.toContain("displacement (m)");
    }
  });
});

describe("on a laptop", () => {
  const LAPTOP = { screen: true, question: false, labels: true, parts: true, grid: true, values: true };

  it.each(["waves", "pulses", "reflection", "standing"] as const)("writes every label whole and none on another: %s", (mode) => {
    const faults = new Set<string>();
    for (const [p, s] of moments(mode)) {
      const labels = written((ctx) => drawScene(ctx, p, s, LAPTOP));
      for (const fault of [...cutOff(labels, APP_W, APP_H), ...onEachOther(labels)]) faults.add(`${fault} (${p.kind} f ${p.f} v ${p.v} A ${p.amp} n ${p.harmonic}, ${s.t.toFixed(2)} s)`);
    }
    expect([...faults].slice(0, 12)).toEqual([]);
  });

  it("keeps the graph's numbers and its name under the curve", () => {
    for (const kind of KINDS)
      for (const which of ["position", "time"] as const) {
        const wave: WaveParams = { ...DEFAULT_PARAMS, kind, f: 2, v: 1, amp: 0.8 };
        const s = after(wave, 12);
        const { labels, curve } = drawn((ctx) => drawGraph(ctx, { kind: which, p: wave, s, history: [[10, -0.8], [11, 0.8], [12, 0]] }, LAPTOP));
        const lowest = Math.max(...curve.map(([, y]) => y));
        const under = labels.filter((l) => /^(\d+|position \(m\)|t \(s\)|time \(s\))$/.test(l.words) && l.corners[0][0] > 110);
        expect(under.length).toBeGreaterThan(3);
        for (const l of under) expect({ words: l.words, clear: l.corners[0][1] > lowest }).toEqual({ words: l.words, clear: true });
      }
  });
});
