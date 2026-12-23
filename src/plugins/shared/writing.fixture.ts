// For the unit tests: a canvas that only remembers what is written on it, and where, so that a test can see over many
// settings whether every label is whole inside its picture and none lies on another.

export interface Label {
  words: string;
  /** Its size, in scene units. */
  size: number;
  /** The corners round its letters, in scene units: turned, if the label is. */
  corners: Array<[number, number]>;
}

/** Arial's widths, as shares of the letters' size: most letters and all digits are near 0,556. */
const NARROW: Record<string, number> = { " ": 0.278, ",": 0.278, ".": 0.278, ":": 0.278, "·": 0.333, "(": 0.333, ")": 0.333, "/": 0.278, i: 0.222, j: 0.222, l: 0.222, f: 0.278, t: 0.278, r: 0.333, I: 0.278, "⁻": 0.35, "¹": 0.333, "²": 0.333 };
const WIDE: Record<string, number> = { m: 0.833, w: 0.722, M: 0.833, W: 0.944, A: 0.667, B: 0.667, E: 0.667, F: 0.611, N: 0.722, C: 0.722, "=": 0.584, "−": 0.584, "+": 0.584, "Δ": 0.668 };
const width = (words: string, size: number, bold: boolean) => [...words].reduce((sum, c) => sum + (NARROW[c] ?? WIDE[c] ?? 0.556), 0) * size * (bold ? 1.07 : 1);

type Matrix = [number, number, number, number, number, number];

/** What `draw` writes: each label with its place. A subscript is a label of its own, right beside its letter. */
export function written(draw: (ctx: CanvasRenderingContext2D) => void): Label[] {
  const labels: Label[] = [];
  let at: Matrix = [1, 0, 0, 1, 0, 0];
  const kept: Array<{ at: Matrix; font: unknown; textAlign: unknown; textBaseline: unknown }> = [];
  const by = ([a, b, c, d, e, f]: Matrix, [a2, b2, c2, d2, e2, f2]: Matrix): Matrix => [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
  const canvas: Record<string | symbol, unknown> = {
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save: () => kept.push({ at, font: canvas.font, textAlign: canvas.textAlign, textBaseline: canvas.textBaseline }),
    restore: () => {
      const last = kept.pop();
      if (last) ({ at, font: canvas.font, textAlign: canvas.textAlign, textBaseline: canvas.textBaseline } = last);
    },
    translate: (x: number, y: number) => (at = by(at, [1, 0, 0, 1, x, y])),
    rotate: (turn: number) => (at = by(at, [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0])),
    scale: (x: number, y: number) => (at = by(at, [x, 0, 0, y, 0, 0])),
    measureText: (words: string) => ({ width: width(words, size(), bold()) }),
    fillText: (words: string, x: number, y: number) => {
      if (!words.trim()) return;
      const w = width(words, size(), bold());
      const left = x - (canvas.textAlign === "center" ? w / 2 : canvas.textAlign === "right" || canvas.textAlign === "end" ? w : 0);
      // Capitals and digits are 0,72 of the letters' size high.
      const high = 0.72 * size();
      const top = y - (canvas.textBaseline === "middle" ? high / 2 : canvas.textBaseline === "top" ? -0.1 * size() : high);
      const [a, b, c, d, e, f] = at;
      const corners = [[left, top], [left + w, top], [left + w, top + high], [left, top + high]].map(([px, py]): [number, number] => [a * px + c * py + e, b * px + d * py + f]);
      labels.push({ words, size: size() * Math.hypot(c, d), corners });
    },
  };
  const size = () => Number(/([\d.]+)px/.exec(String(canvas.font))?.[1]);
  const bold = () => /^(700|bold)/.test(String(canvas.font));
  const gradient = { addColorStop: () => undefined };
  draw(new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : /^create.*Gradient$/.test(String(key)) ? () => gradient : () => undefined) }) as unknown as CanvasRenderingContext2D);
  return labels;
}

/** The labels that reach past the edges of a picture this size. */
export function cutOff(labels: Label[], w: number, h: number): string[] {
  return labels.filter(({ corners }) => corners.some(([x, y]) => x < 0 || y < 0 || x > w || y > h)).map((l) => l.words);
}

/** The pairs of labels that lie on each other by more than a unit, turned ones too. */
export function onEachOther(labels: Label[]): string[] {
  const apart = (p: Label, q: Label) =>
    [p, q].some(({ corners }) =>
      corners.some(([x1, y1], i) => {
        const [x2, y2] = corners[(i + 1) % 4];
        const long = Math.hypot(x2 - x1, y2 - y1) || 1;
        const across = (l: Label) => l.corners.map(([x, y]) => (x * (y2 - y1) + y * (x1 - x2)) / long);
        const [a, b] = [across(p), across(q)];
        return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) < 1;
      }),
    );
  return labels.flatMap((p, i) => labels.slice(i + 1).filter((q) => !apart(p, q)).map((q) => `${p.words} × ${q.words}`));
}

/** What a picture writes, and every straight piece it strokes (a box is four), in scene units. */
export function drawn(draw: (ctx: CanvasRenderingContext2D) => void) {
  const lines: number[][] = [];
  let path: number[][] = [];
  const box = (x: number, y: number, w: number, h: number) => path.push([x, y, x + w, y], [x, y + h, x + w, y + h], [x, y, x, y + h], [x + w, y, x + w, y + h]);
  let at = [0, 0];
  const seen: Record<string | symbol, unknown> = {
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => (at = [x, y]),
    lineTo: (x: number, y: number) => {
      path.push([...at, x, y]);
      at = [x, y];
    },
    roundRect: box,
    stroke: () => lines.push(...path),
    strokeRect: (...r: [number, number, number, number]) => {
      path = [];
      box(...r);
      lines.push(...path);
    },
  };
  const labels = written((ctx) => draw(new Proxy(ctx, { get: (c, key) => seen[key] ?? Reflect.get(c, key), set: (c, key, v) => Reflect.set(c, key, v) })));
  return { labels, lines };
}

/** The labels with a line through them, or nearer than `room` units. */
export function struck(labels: Label[], lines: number[][], room: number): string[] {
  return labels
    .filter(({ corners }) => {
      const [a, b, c, d] = [corners[0][0] - room, corners[0][1] - room, corners[2][0] + room, corners[2][1] + room];
      return lines.some(([x1, y1, x2, y2]) => {
        // The share of the piece inside the box.
        let [t0, t1] = [0, 1];
        for (const [p, q] of [[x1 - x2, x1 - a], [x2 - x1, c - x1], [y1 - y2, y1 - b], [y2 - y1, d - y1]]) {
          if (p === 0 && q < 0) return false;
          if (p < 0) t0 = Math.max(t0, q / p);
          if (p > 0) t1 = Math.min(t1, q / p);
        }
        return t0 <= t1;
      });
    })
    .map((l) => l.words);
}
