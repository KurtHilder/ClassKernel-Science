import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { SMALL_APP_H, SMALL_APP_W, aimAt, drawGraph, drawScene, onRay, prismDeviations, SMALL_GRAPH_H, SMALL_GRAPH_W } from "./drawing";
import { blockAngles, criticalAngle, fibreOf, mediumById, snell } from "./optics";
import { DEFAULT_PARAMS, RefractionParams } from "./refractionStore";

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

// ---------- on a phone ----------

interface Drawn {
  /** A straight piece, in scene units. */
  from: [number, number];
  to: [number, number];
  /** What drew it: a stroke's width, or 0 for the edge of a filled shape. */
  width: number;
  colour?: unknown;
  arc?: { centre: [number, number]; r: number };
}

/** The colour of the critical angle's line. */
const CRITICAL = "#6a1b9a";

/** Every stroke and filled shape a picture draws, where it ends up after the turns and shrinking, and what it writes. */
function drawn(draw: (ctx: CanvasRenderingContext2D) => void) {
  const lines: Drawn[] = [];
  const labels = written((words) => lineRecorder(draw, words, lines));
  return { lines, labels };
}

/** The share of a straight piece where it enters a box widened by `gap`, and where it leaves it; null if it misses it. */
function within([x1, y1, x2, y2]: number[], [a, b, c, d]: number[], gap = 0): [number, number] | null {
  let [t0, t1] = [0, 1];
  for (const [p, q] of [[x1 - x2, x1 - a + gap], [x2 - x1, c + gap - x1], [y1 - y2, y1 - b + gap], [y2 - y1, d + gap - y1]]) {
    if (p === 0 && q < 0) return null;
    if (p < 0) t0 = Math.max(t0, q / p);
    if (p > 0) t1 = Math.min(t1, q / p);
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** What is left of a straight piece outside a box. */
function outside(l: Drawn, box: number[]): Drawn[] {
  const inside = within([...l.from, ...l.to], box);
  if (!inside) return [l];
  const at = (t: number): [number, number] => [l.from[0] + t * (l.to[0] - l.from[0]), l.from[1] + t * (l.to[1] - l.from[1])];
  const [t0, t1] = inside;
  return [...(t0 > 0 ? [{ ...l, to: at(t0) }] : []), ...(t1 < 1 ? [{ ...l, from: at(t1) }] : [])];
}

/** Records the lines, passing every call on to the recorder of the words, whose measuring places the labels. */
function lineRecorder(draw: (ctx: CanvasRenderingContext2D) => void, words: CanvasRenderingContext2D, out: Drawn[]) {
  let at = [1, 0, 0, 1, 0, 0];
  const kept: number[][] = [];
  let path: Drawn[] = [];
  let here: [number, number] = [0, 0];
  let first: [number, number] = [0, 0];
  const to = (x: number, y: number): [number, number] => [at[0] * x + at[2] * y + at[4], at[1] * x + at[3] * y + at[5]];
  const add = (p: [number, number], arc?: Drawn["arc"]) => {
    path.push({ from: here, to: p, width: 0, arc });
    here = p;
  };
  const move = (x: number, y: number) => (here = first = to(x, y));
  const corners = (x: number, y: number, w: number, h: number) => {
    move(x, y);
    for (const [px, py] of [[x + w, y], [x + w, y + h], [x, y + h], [x, y]]) add(to(px, py));
  };
  const ctx: Record<string | symbol, unknown> = {
    lineWidth: 1,
    save: () => kept.push(at),
    restore: () => (at = kept.pop() ?? at),
    translate: (x: number, y: number) => (at = [at[0], at[1], at[2], at[3], ...to(x, y)]),
    rotate: (a: number) => (at = [at[0] * Math.cos(a) + at[2] * Math.sin(a), at[1] * Math.cos(a) + at[3] * Math.sin(a), at[2] * Math.cos(a) - at[0] * Math.sin(a), at[3] * Math.cos(a) - at[1] * Math.sin(a), at[4], at[5]]),
    scale: (x: number, y: number) => (at = [at[0] * x, at[1] * x, at[2] * y, at[3] * y, at[4], at[5]]),
    beginPath: () => (path = []),
    moveTo: move,
    lineTo: (x: number, y: number) => add(to(x, y)),
    closePath: () => add(first),
    roundRect: corners,
    arc: (cx: number, cy: number, r: number, a: number, b: number, anti?: boolean) => {
      const turn = anti ? -((((a - b) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI) : b - a;
      const n = Math.ceil(Math.abs(turn) * 24) + 1;
      const arc = { centre: to(cx, cy), r: r * Math.hypot(at[0], at[1]) };
      // Joined to the path's last point only if there is one.
      const start = to(cx + r * Math.cos(a), cy + r * Math.sin(a));
      if (path.length === 0) here = first = start;
      else add(start);
      for (let k = 1; k <= n; k++) add(to(cx + r * Math.cos(a + (turn * k) / n), cy + r * Math.sin(a + (turn * k) / n)), arc);
    },
    stroke: () => path.forEach((l) => out.push({ ...l, width: Number(ctx.lineWidth) * Math.hypot(at[0], at[1]), colour: ctx.strokeStyle })),
    fill: () => path.forEach((l) => out.push(l)),
    strokeRect: (x: number, y: number, w: number, h: number) => {
      path = [];
      corners(x, y, w, h);
      path.forEach((l) => out.push({ ...l, width: 1 }));
    },
    // A name's own ground hides the critical angle's line, and may hide nothing else.
    fillRect: (x: number, y: number, w: number, h: number) => {
      const box = [...to(x, y), ...to(x + w, y + h)];
      out.push(...out.splice(0).flatMap((l) => (l.colour === CRITICAL ? outside(l, box) : [l])));
    },
  };
  const w = words as unknown as Record<string | symbol, unknown>;
  draw(
    new Proxy(ctx, {
      get: (c, k) => {
        if (k === "measureText" || k === "fillText") return w[k];
        if (typeof w[k] !== "function") return k in c ? c[k] : w[k];
        return (...a: unknown[]) => {
          (w[k] as (...x: unknown[]) => void)(...a);
          (c[k] as ((...x: unknown[]) => void) | undefined)?.(...a);
        };
      },
      set: (c, k, v) => ((c[k] = w[k] = v), true),
    }) as unknown as CanvasRenderingContext2D,
  );
}

const PHONE = { screen: true, question: false, small: true };
const MEDIA_IDS = ["air", "water", "perspex", "glass", "diamond"];

/** Every set-up at its smallest, biggest and awkward settings; the angles every `step` degrees. */
function settings(step: number): RefractionParams[] {
  const out: Array<Partial<RefractionParams>> = [];
  const upTo = (lo: number, hi: number) => [...Array.from({ length: Math.ceil((hi - lo) / step) }, (_, k) => lo + k * step), hi];
  for (const top of MEDIA_IDS) for (const bottom of MEDIA_IDS) for (const angle of [...upTo(0, 89), 1, 5, 42, 62, 84]) out.push({ setup: "flat", top, bottom, angle });
  for (const way of ["flat", "curved"] as const) for (const blockN of [1.3, 1.5, 2]) for (const blockAngle of [...upTo(0, 89), 1, 5, 30]) out.push({ setup: "block", way, blockN, blockAngle });
  for (const core of [1.4, 1.5, 1.7]) for (const cladding of [1.3, 1.4, 1.6]) for (const entry of [...upTo(0, 80), 1, 33]) out.push({ setup: "fibre", core, cladding, entry });
  for (const light of ["white", "red", "violet"]) for (const spread of [true, false]) for (const incidence of upTo(20, 85)) out.push({ setup: "prism", light, spread, incidence });
  return out.map((p) => ({ ...DEFAULT_PARAMS, ...p }));
}

/** A label's box, upright: none of the phone's writing is turned. */
const boxed = (l: Label) => [l.corners[0][0], l.corners[0][1], l.corners[2][0], l.corners[2][1]];

/** The labels with a line, an arc, a box's edge or an arrowhead through them. */
function crossed({ lines, labels }: ReturnType<typeof drawn>): string[] {
  return labels.flatMap((l) => lines.filter((s) => within([...s.from, ...s.to], boxed(l), 2.5 + s.width / 2)).slice(0, 1).map((s) => `${l.words} ${JSON.stringify([boxed(l).map(Math.round), s])}`));
}

/** The words a phone's picture must have at these settings, subscripts run into their letters. */
function mustSay(p: RefractionParams, question: boolean): RegExp[] {
  const q = question;
  if (p.setup === "flat") {
    const [n1, n2] = [mediumById(p.top).n, mediumById(p.bottom).n];
    const t2 = snell(n1, n2, p.angle);
    const c = criticalAngle(n1, n2);
    return [
      /n1 = \d,\d\d/, /n2 = \d,\d\d/, /normal/, /Drag the ray box to aim the ray/,
      new RegExp(`θ1 = ${p.angle}°`),
      ...(p.angle > 0.5 ? [/θ1(?! =)/] : []),
      ...(p.angle > 0.5 && n1 !== n2 ? [/θr/] : []),
      ...(t2 !== null ? [q ? /θ2 = \?/ : /θ2 = [\d,]+°/] : []),
      ...(t2 !== null && t2 > 0.5 ? [/θ2(?! =)/] : []),
      ...(!q && c !== null ? [/θc = [\d,]+°/, /θc(?! =)/] : []),
      ...(!q && t2 === null ? [/Total internal reflection/] : []),
    ];
  }
  if (p.setup === "block") {
    const a = blockAngles(p.way, p.blockN, p.blockAngle);
    return [
      /block, n = \d,\d\d/, /air/, /The light enters/,
      ...Array.from({ length: 2 }, () => /0°/),
      q && p.way === "flat" ? /θglass = \?/ : /θglass = [\d,]+°/,
      ...(a.glass > 0.5 ? [/θglass(?! =)/] : []),
      ...(a.air !== null ? [q && p.way === "curved" ? /θair = \?/ : /θair = [\d,]+°/] : []),
      ...(a.air !== null && a.air > 0.5 ? [/θair(?! =)/] : []),
      ...(!q && p.way === "curved" ? [/θc = [\d,]+°/] : []),
      ...(!q && a.air === null ? [/Total internal reflection/] : []),
    ];
  }
  if (p.setup === "fibre") {
    const f = fibreOf(p.entry, p.core, p.cladding);
    return [
      /core: n = \d,\d\d/, /cladding: n = \d,\d\d/, /air/, /[\d,]+°/,
      // At 1,3 and 80° the light goes a long way before it meets the wall, but it always does within the fibre's length, or goes straight.
      ...(f.inside > 4 ? [/θ = [\d,]+°/] : []),
      ...(q ? [] : [/The light goes straight|The cladding isn't|total internal reflection|refracts out/]),
      ...(!q && f.critical !== null ? [/is kept in/] : []),
    ];
  }
  const d = prismDeviations(p);
  // Red and violet wherever the laptop's picture names them (the nearer card catches them more often).
  const laptop = said(written((ctx) => drawScene(ctx, p, { screen: true, question: q })));
  return [/glass prism, 60°/, /i = \d+°/, ...(p.spread ? [/drawn 4 times bigger/] : []), ...(d.length > 1 ? [/\bred\b/, /\bviolet\b/].filter((w) => w.test(laptop)) : [])];
}

/** The words of a picture as sentences: a subscript and a wrapped line joined to what they follow. */
function said(labels: Label[]) {
  let out = "";
  let last: Label | null = null;
  for (const l of labels) {
    const joined = last && Math.abs(last.corners[1][0] - l.corners[0][0]) < 0.01;
    out += (last && !joined ? " " : "") + l.words;
    last = l;
  }
  return out;
}

describe("on a phone", () => {
  it("writes everything each set-up has to say, at every kind of setting, and none of the answers in question mode", () => {
    const missing: string[] = [];
    let pictures = 0;
    for (const p of settings(7))
      for (const question of [false, true]) {
        const words = said(written((ctx) => drawScene(ctx, p, { ...PHONE, question })));
        pictures++;
        for (const w of mustSay(p, question)) if (!w.test(words)) missing.push(`${JSON.stringify(p)} ${question}: ${w}`);
        if (question) for (const answer of [/θ2 = \d/, /θc/, /Total internal/, /kept in/, /\bred\b.*\bviolet\b/]) if (answer.test(words)) missing.push(`given away ${p.setup}: ${answer}`);
      }
    expect(missing.slice(0, 5)).toEqual([]);
    expect(pictures).toBeGreaterThan(1500);
  }, 30000);

  for (const setup of ["flat", "block", "fibre", "prism"] as const)
    it(`keeps every label of the ${setup} picture whole, big, apart and off the lines`, () => {
      const faults: string[] = [];
      let count = 0;
      for (const p of settings(4).filter((x) => x.setup === setup))
        for (const question of [false, true]) {
          const all = drawn((ctx) => drawScene(ctx, p, { ...PHONE, question }));
          count += all.labels.length;
          const small = all.labels.filter((l) => l.size < (all.labels.some((m) => Math.abs(m.corners[1][0] - l.corners[0][0]) < 0.01) ? 9 : 14) - 0.01).map((l) => l.words);
          for (const [what, list] of [["cut off", cutOff(all.labels, SMALL_APP_W, SMALL_APP_H[setup])], ["on each other", onEachOther(all.labels)], ["small", small], ["crossed", crossed(all)]] as const)
            if (list.length) faults.push(`${what}: ${list} at ${JSON.stringify(p)} ${question}`);
        }
      expect(faults.slice(0, 5)).toEqual([]);
      expect(count).toBeGreaterThan(500);
    }, 30000);

  /** A picture's labels, each with its place: a subscript and what follows it belong to the letter before. */
  const placed = (p: RefractionParams) => {
    const out: Array<{ words: string; left: number; right: number; y: number }> = [];
    for (const l of written((ctx) => drawScene(ctx, p, PHONE))) {
      const last = out[out.length - 1];
      const [left, top, right, low] = boxed(l);
      if (last && Math.abs(last.right - left) < 0.01) Object.assign(last, { words: last.words + l.words, right });
      else out.push({ words: l.words, left, right, y: (top + low) / 2 });
    }
    return out;
  };

  it("keeps every value still while a ray is dragged; a name moves with its arc, and changes sides once at most", () => {
    const wrong: string[] = [];
    const seen = new Set<string>();
    const drags: Array<[Partial<RefractionParams>, "angle" | "blockAngle" | "entry" | "incidence", number, number]> = [
      ...[["air", "glass"], ["glass", "air"], ["diamond", "air"], ["glass", "perspex"]].map(([top, bottom]): (typeof drags)[number] => [{ setup: "flat", top, bottom }, "angle", 0, 89]),
      ...(["flat", "curved"] as const).flatMap((way) => [1.3, 1.5, 2].map((blockN): (typeof drags)[number] => [{ setup: "block", way, blockN }, "blockAngle", 0, 89])),
      ...[[1.5, 1.4], [1.7, 1.3], [1.4, 1.6]].map(([core, cladding]): (typeof drags)[number] => [{ setup: "fibre", core, cladding }, "entry", 0, 80]),
      [{ setup: "prism" }, "incidence", 20, 85],
    ];
    for (const [set, angle, from, to] of drags) {
      const before = new Map<string, { left: number; right: number; y: number }>();
      const sides = new Map<string, number>();
      for (let a = from; a <= to; a++)
        for (const n of placed({ ...DEFAULT_PARAMS, ...set, [angle]: a })) {
          const name = n.words.replace(/^[\d,]+°$/, "entry angle").replace(/[\d,]+°/, "…");
          // A protractor's numbers stand there twice or more. The fibre's θ and the prism's colours go with the light's spot.
          if ((set.setup === "block" && name === "entry angle") || name === "θ = …" || /^[a-z]+$/.test(name)) continue;
          seen.add(name);
          const was = before.get(name);
          before.set(name, n);
          if (!was) continue;
          const moved = Math.hypot(was.left - n.left, was.y - n.y);
          if (/ = …$/.test(name) && name !== "i = …" && moved > 0.01) wrong.push(`${name} moved ${moved} at ${JSON.stringify(set)} ${a}`);
          if (moved > 14) sides.set(name, (sides.get(name) ?? 0) + 1);
        }
      for (const [name, times] of sides) if (times > 1) wrong.push(`${name} hopped ${times} times over ${JSON.stringify(set)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    for (const name of ["θ1 = …", "θ2 = …", "θc = …", "θ1", "θ2", "θr", "θc", "θair = …", "θglass = …", "θair", "θglass", "entry angle", "i = …"]) expect([...seen]).toContain(name);
  });

  it("writes the fibre's θ at the end of the normal where the light meets the wall", () => {
    let met = 0;
    for (const core of [1.4, 1.5, 1.7])
      for (let entry = 10; entry <= 80; entry += 5) {
        const p = { ...DEFAULT_PARAMS, setup: "fibre" as const, core, entry };
        const [theta] = placed(p).filter((n) => /^θ = /.test(n.words));
        const { lines } = drawn((ctx) => drawScene(ctx, p, PHONE));
        // The normal at the wall is the only level dashed line, 80 long.
        const normal = lines.filter((l) => Math.abs(l.width - 1.5) < 1e-9 && Math.abs(l.from[1] - l.to[1]) < 1e-6 && Math.abs(Math.abs(l.from[0] - l.to[0]) - 80) < 1e-6);
        expect(normal).toHaveLength(1);
        const end = Math.min(normal[0].from[0], normal[0].to[0]);
        expect(theta.y).toBeCloseTo(normal[0].from[1], 0);
        expect(end - theta.right).toBeGreaterThan(3);
        expect(end - theta.right).toBeLessThan(10);
        met++;
      }
    expect(met).toBe(45);
  });

  it("has a box of each small scene's shape in teacher mode, so that the picture fills it", () => {
    const css = readFileSync(new URL("./refraction.css", import.meta.url), "utf8");
    for (const [setup, h] of Object.entries(SMALL_APP_H)) expect(css).toContain(`:has(.rf-${setup}) > .tm-picture-box { flex: none; aspect-ratio: ${SMALL_APP_W} / ${h}; }`);
  });

  it("reads the finger's place on the small scene: on the ray box, the angle it was drawn at", () => {
    let aimed = 0;
    for (const patch of [{ setup: "flat" }, { setup: "block", way: "flat" }, { setup: "block", way: "curved" }] as const)
      for (let angle = 0; angle <= 85; angle += 5) {
        const p = { ...DEFAULT_PARAMS, ...patch, angle, blockAngle: angle };
        // The ray box is the only thing stroked 1,6 wide.
        const box = drawn((ctx) => drawScene(ctx, p, PHONE)).lines.filter((l) => Math.abs(l.width - 1.6) < 1e-9);
        expect(box.length).toBe(4);
        const [x, y] = [0, 1].map((k) => box.reduce((sum, l) => sum + l.from[k], 0) / box.length);
        const h = SMALL_APP_H[patch.setup];
        expect(aimAt(p, true, x / SMALL_APP_W, y / h), `${patch.setup} ${angle}`).toBe(angle);
        // A finger takes hold there, and a fingertip to either side; further off, or where the ray hits, it scrolls the page.
        const o = patch.setup === "flat" ? [225, 300] : [225, 250];
        const r = Math.hypot(x - o[0], y - o[1]);
        const [ux, uy] = [(x - o[0]) / r, (y - o[1]) / r];
        const held = (along: number, beside: number) => onRay(p, (o[0] + along * ux - beside * uy) / SMALL_APP_W, (o[1] + along * uy + beside * ux) / h);
        for (const [along, beside, takes] of [[r, 0, true], [r, 40, true], [r, -40, true], [80, 0, true], [r, 60, false], [r, -60, false], [50, 0, false], [0, 0, false], [-r, 0, false]] as const)
          expect(held(along, beside), `${patch.setup} ${angle}: ${along} along the ray, ${beside} beside it`).toBe(takes);
        // The middle of the picture is free, so a finger there always scrolls the page.
        expect(onRay(p, 0.5, 0.5)).toBe(false);
        aimed++;
      }
    expect(aimed).toBe(54);
    for (const setup of ["fibre", "prism"] as const) expect(onRay({ ...DEFAULT_PARAMS, setup }, 0.3, 0.3)).toBe(false);
  });

  it("draws the phone's graph in its own box: every label whole, apart, and clear of the upper edge", () => {
    const faults: string[] = [];
    let count = 0;
    const readings = [{ air: 30, glass: 19 }, { air: 80, glass: 41 }];
    for (const p of settings(11))
      for (const [question, flatGraph, values, kept] of [[false, "angles", true, readings], [false, "sines", true, []], [true, "angles", false, readings]] as const) {
        const d = { p, o: { flatGraph, question, values }, readings: [...kept] };
        const labels = written((ctx) => drawGraph(ctx, d, { ...PHONE, question, values }, true));
        count += labels.length;
        const low = labels.filter((l) => l.corners[0][1] < 6).map((l) => l.words);
        for (const list of [cutOff(labels, SMALL_GRAPH_W, SMALL_GRAPH_H), onEachOther(labels), low]) if (list.length) faults.push(`${list} at ${JSON.stringify(d)}`);
        const words = said(labels);
        const c = p.setup === "flat" ? criticalAngle(mediumById(p.top).n, mediumById(p.bottom).n) : p.setup === "fibre" ? fibreOf(p.entry, p.core, p.cladding).critical : null;
        const need = [
          ...(c !== null && !question ? [/θc = [\d,]+°/] : []),
          ...(p.setup === "block" && !question ? [kept.length ? /gradient = n = / : /Record readings/] : []),
          ...(p.setup === "fibre" && c !== null && !question && fibreOf(p.entry, p.core, p.cladding).acceptance < 80 ? [/acceptance [\d,]+°/] : []),
          p.setup === "flat" ? /θ1/ : p.setup === "block" ? /glass/ : p.setup === "fibre" ? /entry angle/ : /wavelength/,
        ];
        for (const w of need) if (!w.test(words)) faults.push(`missing ${w} at ${JSON.stringify(d)}`);
        if (question && /θc|gradient/.test(words)) faults.push(`given away at ${JSON.stringify(d)}`);
      }
    expect(faults.slice(0, 5)).toEqual([]);
    expect(count).toBeGreaterThan(5000);
  });
});

describe("on a laptop", () => {
  it("keeps the ray box and every label whole, and none on another, at every angle", () => {
    for (const [top, bottom] of [["air", "glass"], ["diamond", "air"], ["glass", "air"], ["perspex", "water"]] as const)
      for (let angle = 0; angle <= 88; angle += 0.5) {
        const p: RefractionParams = { ...DEFAULT_PARAMS, setup: "flat", top, bottom, angle };
        const box: number[][] = [];
        let at = { x: 0, y: 0, turn: 0 };
        const labels = written((ctx) =>
          drawScene(
            new Proxy(ctx, {
              get: (c, key) => {
                const real = Reflect.get(c, key) as unknown;
                if (key === "translate") return (x: number, y: number) => ((at = { ...at, x, y }), (real as (x: number, y: number) => void)(x, y));
                if (key === "rotate") return (turn: number) => ((at = { ...at, turn }), (real as (t: number) => void)(turn));
                if (key === "restore") return () => ((at = { x: 0, y: 0, turn: 0 }), (real as () => void)());
                if (key === "roundRect") return (x: number, y: number, w: number, h: number) => box.push(...[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [at.x + a * Math.cos(at.turn) - b * Math.sin(at.turn), at.y + a * Math.sin(at.turn) + b * Math.cos(at.turn)]));
                return real;
              },
            }),
            p,
            look,
          ),
        );
        const name = `${top} to ${bottom}, ${angle}°`;
        expect(box.length).toBeGreaterThan(3);
        expect({ name, whole: box.every(([x, y]) => x >= 0 && y >= 0 && x <= 1000 && y <= 600) }).toEqual({ name, whole: true });
        // No label under the ray box either.
        const [xs, ys] = [box.map((c) => c[0]), box.map((c) => c[1])];
        const centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
        const under = labels.filter(({ corners: [[a, b], , [c, d]] }) => Math.hypot(centre[0] - Math.min(c, Math.max(a, centre[0])), centre[1] - Math.min(d, Math.max(b, centre[1]))) < 13).map((l) => l.words);
        expect({ name, faults: [...cutOff(labels, 1000, 600), ...onEachOther(labels), ...under] }).toEqual({ name, faults: [] });
      }
  });
});
