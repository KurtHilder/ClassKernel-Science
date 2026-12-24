// Painting the energy profile: the axes and their labels, the energies
// marked on the vertical axis with dashed lines across to them, the curve
// (and the catalysed path, dashed), the arrows for Ea and ΔH, and the labels
// for the reactants, the products and the activated complex.
//
// Everything is in scene units with y down; drawEnergy sizes the canvas for
// the page at 300 dpi and sets the transform.

import { PX_PER_MM } from "../png";
import { FONT, INK, sizePreview, subscriptRuns } from "../shared/canvas";
import {
  COURSE,
  EnergySettings,
  axisLevels,
  axisValue,
  curvePoints,
  dhLabel,
  eaCatalysedLabel,
  eaLabel,
  energyRange,
  problems,
} from "./energy";

export const SCENE_W = 900;
export const PLOT_H = 600;
export const TITLE_H = 50;

const LABEL = 21;
const GUIDE = "#555";
/** Where the arrows stand, as fractions of the plot's width. */
const EA_AT = 0.28;
const EA_CAT_AT = 0.215;
const DH_AT = 0.8;

type Rect = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

type Segment = [number, number, number, number];

/** Whether a straight line passes through a box. */
function crosses([x1, y1, x2, y2]: Segment, r: Rect): boolean {
  let from = 0;
  let to = 1;
  for (const [p, q] of [[x1 - x2, x1 - r.x0], [x2 - x1, r.x1 - x1], [y1 - y2, y1 - r.y0], [y2 - y1, r.y1 - y1]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
  }
  return from <= to;
}

const grow = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by });

/** Numbers beside the axis, pushed apart where two levels are too close for both, each group kept about its levels. */
function spread(wanted: number[], gap: number): number[] {
  const groups: Array<{ sum: number; n: number }> = [];
  const start = (g: { sum: number; n: number }) => g.sum / g.n - ((g.n - 1) * gap) / 2;
  for (const y of wanted) {
    let group = { sum: y, n: 1 };
    let above = groups[groups.length - 1];
    while (above && start(above) + above.n * gap > start(group)) {
      group = { sum: above.sum + group.sum, n: above.n + group.n };
      groups.pop();
      above = groups[groups.length - 1];
    }
    groups.push(group);
  }
  return groups.flatMap((g) => Array.from({ length: g.n }, (_, i) => start(g) + i * gap));
}

export function sceneSize(s: EnergySettings): { w: number; h: number } {
  return { w: SCENE_W, h: PLOT_H + (s.title.trim() ? TITLE_H : 0) };
}

function textWidth(ctx: CanvasRenderingContext2D, s: string, size: number, weight = "400"): number {
  let w = 0;
  for (const [t, sub] of subscriptRuns(s)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    w += ctx.measureText(t).width;
  }
  return w;
}

/** Text with E_a-style subscripts. Returns the box it covers. */
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: "left" | "center" | "right", size = LABEL, colour = INK, weight = "400"): Rect {
  const w = textWidth(ctx, s, size, weight);
  let left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  const box = { x0: left, y0: y - size * 0.62, x1: left + w, y1: y + size * 0.62 };
  ctx.fillStyle = colour;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const [t, sub] of subscriptRuns(s)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    ctx.fillText(t, left, sub ? y + size * 0.3 : y);
    left += ctx.measureText(t).width;
  }
  return box;
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string, width: number, dash: number[] = []) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function head(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(angle) * size - Math.sin(angle) * size * 0.42, y - Math.sin(angle) * size + Math.cos(angle) * size * 0.42);
  ctx.lineTo(x - Math.cos(angle) * size + Math.sin(angle) * size * 0.42, y - Math.sin(angle) * size - Math.cos(angle) * size * 0.42);
  ctx.closePath();
  ctx.fill();
}

/** A vertical arrow from y1 to y2 (its head at y2). */
function vArrow(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, colour: string, width = 2.6, most = 14) {
  const dir = Math.sign(y2 - y1) || 1;
  const size = Math.min(most, Math.abs(y2 - y1) * 0.5);
  line(ctx, x, y1, x, y2 - dir * size * 0.8, colour, width);
  head(ctx, x, y2, dir > 0 ? Math.PI / 2 : -Math.PI / 2, size, colour);
}

/**
 * A label of one or two lines (split at " = " when it's too wide), right of
 * or left of a point; a little smaller if even that won't fit `maxW`:
 * the box it takes at a height, and how to write it there.
 */
function label(ctx: CanvasRenderingContext2D, s: string, x: number, align: "left" | "right", maxW: number) {
  const whole = textWidth(ctx, s, LABEL) <= maxW || !s.includes(" = ");
  const lines = whole ? [s] : [s.slice(0, s.indexOf(" = ")), s.slice(s.indexOf(" = ") + 1)];
  const size = Math.max(15, Math.min(LABEL, Math.floor((LABEL * maxW) / Math.max(...lines.map((l) => textWidth(ctx, l, LABEL))))));
  const wide = Math.max(...lines.map((l) => textWidth(ctx, l, size)));
  const half = size * 0.62 * lines.length;
  return {
    /** The height it takes: one line, or two when it's split. */
    high: LABEL * 1.25 * lines.length,
    /** The air in its box under the letters: none under a subscript in its last line. */
    air: lines[lines.length - 1].includes("_") ? -1 : 3,
    box: (y: number): Rect => ({ x0: align === "left" ? x : x - wide, y0: y - half, x1: align === "left" ? x + wide : x, y1: y + half }),
    write: (y: number) => lines.forEach((l, i) => text(ctx, l, x, y + (i * 2 - lines.length + 1) * size * 0.62, align, size)),
  };
}

export function paintEnergy(ctx: CanvasRenderingContext2D, s: EnergySettings) {
  const { w, h } = sceneSize(s);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  let top0 = 0;
  if (s.title.trim()) {
    text(ctx, s.title.trim(), w / 2, TITLE_H / 2 + 6, "center", 24, INK, "700");
    top0 = TITLE_H;
  }
  const left = s.axisValues ? 118 : 72;
  const right = w - 28;
  const top = top0 + 26;
  const bottom = h - 70;
  const { lo, hi } = energyRange(s);
  const X = (f: number) => left + f * (right - left);
  const Y = (e: number) => bottom - ((e - lo) / (hi - lo)) * (bottom - top);
  const bad = problems(s).length > 0;
  const placed: Rect[] = [];
  const drawn: Segment[] = [];
  /** A line that no label may lie on. */
  const rule = (x1: number, y1: number, x2: number, y2: number, colour: string, width: number, dash?: number[]) => {
    drawn.push([x1, y1, x2, y2]);
    line(ctx, x1, y1, x2, y2, colour, width, dash);
  };
  const arrow = (x: number, y1: number, y2: number) => {
    drawn.push([x, y1, x, y2]);
    vArrow(ctx, x, y1, y2, INK);
  };
  /** Writes a label at the first of these heights where nothing is in its way, or else at the nearest one to the first. */
  const put = ({ air, box, write }: ReturnType<typeof label>, wanted: number[]) => {
    const free = (y: number, room: number) => {
      const r = grow(box(y), room);
      return !placed.some((q) => overlaps(q, r)) && !drawn.some((l) => crosses(l, r));
    };
    // Where the label usually stands, a line may come into the air round its letters.
    let y = wanted.find((at) => free(at, -air));
    for (let step = 1; y === undefined && step < bottom - top; step++) {
      y = [wanted[0] - step, wanted[0] + step].find((at) => box(at).y0 > top0 && box(at).y1 < bottom && free(at, 3));
    }
    y ??= wanted[0];
    placed.push(box(y));
    write(y);
  };

  // The axes, with arrowheads, and their labels.
  line(ctx, left, bottom, left, top - 4, INK, 2.4);
  head(ctx, left, top - 12, -Math.PI / 2, 14, INK);
  line(ctx, left, bottom, right + 4, bottom, INK, 2.4);
  head(ctx, right + 14, bottom, 0, 14, INK);
  ctx.save();
  ctx.translate(26, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, s.yLabel, 0, 0, "center");
  ctx.restore();
  text(ctx, s.xLabel, (left + right) / 2, bottom + 38, "center");

  // The energies on the axis, and dashed lines across to where each is reached.
  const reach = new Map<number, number>([
    [s.reactants, X(COURSE.start)],
    [s.peak, X(COURSE.peak)],
    [s.products, X(COURSE.fall)],
  ]);
  if (s.catalysed) reach.set(s.catalysedPeak, X(COURSE.peak));
  if (s.axisValues && !bad) {
    // Two levels close together: their numbers move apart, each with a leader to its own level.
    const levels = axisLevels(s);
    const beside = spread(levels.map(Y), 18);
    levels.forEach((e, i) => {
      const y = Y(e);
      const moved = Math.abs(beside[i] - y) > 0.5;
      line(ctx, left - 7, y, left, y, INK, 2);
      if (moved) line(ctx, left - 14, beside[i], left - 7, y, INK, 1.2);
      rule(left, y, reach.get(e) ?? X(COURSE.peak), y, GUIDE, 1.4, [6, 6]);
      placed.push(text(ctx, axisValue(e), left - (moved ? 17 : 12), beside[i], "right"));
    });
  }

  // The curves: the catalysed hump dashed, under the solid one.
  const plot = (pts: Array<{ x: number; e: number }>) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.e)) : ctx.moveTo(X(p.x), Y(p.e))));
    ctx.stroke();
    pts.slice(1).forEach((p, i) => drawn.push([X(pts[i].x), Y(pts[i].e), X(p.x), Y(p.e)]));
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (s.catalysed) {
    ctx.strokeStyle = s.curveColor;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 7]);
    plot(curvePoints(s, s.catalysedPeak).filter((p) => p.x >= COURSE.climb && p.x <= COURSE.fall));
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = s.curveColor;
  ctx.lineWidth = 3.4;
  plot(curvePoints(s, s.peak));
  if (bad) return; // the controls say what's wrong; no arrows on a curve that can't be right

  const yR = Y(s.reactants);
  const yP = Y(s.products);
  const yTop = Y(s.peak);
  const yCat = Y(s.catalysedPeak);

  // The arrows first: Ea, from the reactants up to the activated complex (and to the catalysed one), and ΔH, from the
  // reactants' level across to the products'. No label may lie on them.
  const xEa = X(EA_AT);
  const xCat = X(EA_CAT_AT);
  const xDh = X(DH_AT);
  const dh = s.dhArrow && s.products !== s.reactants;
  if (s.eaArrow) {
    if (!s.axisValues) {
      rule(xEa - 8, yTop, X(COURSE.peak), yTop, GUIDE, 1.4, [6, 6]);
      if (s.catalysed) rule(xCat - 8, yCat, X(COURSE.peak), yCat, GUIDE, 1.4, [6, 6]);
    }
    arrow(xEa, yR, yTop);
    if (s.catalysed) arrow(xCat, yR, yCat);
  }
  if (dh) {
    rule(X(COURSE.climb), yR, xDh + 26, yR, GUIDE, 1.4, [6, 6]);
    arrow(xDh, yR, yP);
  }

  // The activated complex above the hump.
  if (s.complexLabel) placed.push(text(ctx, "Activated complex", X(COURSE.peak), yTop - 22, "center"));

  if (s.eaArrow) {
    const ea = label(ctx, eaLabel(s), xEa - 8, "right", xEa - left - 16);
    if (s.catalysed) {
      put(label(ctx, eaCatalysedLabel(s), xCat - 8, "right", xCat - left - 16), [(yR + yCat) / 2]);
      // The uncatalysed label above the catalysed arrow's top, so it crosses nothing.
      put(ea, [yCat - yTop > ea.high + 10 ? (yTop + yCat) / 2 : yTop - ea.high / 2 - 6]);
    } else put(ea, [(yR + yTop) / 2]);
  }
  if (dh) put(label(ctx, dhLabel(s), xDh + 10, "left", right - xDh - 14), [(yR + yP) / 2]);

  // Reactants and products just above their lines, or under them if something is already there.
  const species = (name: string, x: number, y: number, align: "left" | "right") => {
    if (name.trim()) put(label(ctx, name.trim(), x, align, Infinity), [y - 19, y + 19]);
  };
  species(s.reactantsLabel, X(COURSE.start) + 4, yR, "left");
  species(s.productsLabel, X(COURSE.end), yP, "right");
}

/** The sheet's size in pixels at 300 dpi. */
export function pixelSize(s: EnergySettings): { width: number; height: number; scale: number } {
  const { w, h } = sceneSize(s);
  const scale = (s.widthMm * PX_PER_MM) / w;
  return { width: Math.round(w * scale), height: Math.round(h * scale), scale };
}

/** `preview`: for the page, as sharp as the screen is, and laid out for a "phone" there; without it, for a saved picture. */
export function drawEnergy(canvas: HTMLCanvasElement, s: EnergySettings, preview?: "phone" | "laptop") {
  if (preview === "phone") return drawPhone(canvas, s);
  const { width, height, scale: print } = pixelSize(s);
  let scale = print;
  if (preview) scale *= sizePreview(canvas, width, height);
  else {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paintEnergy(ctx, s);
}

// ---------- on a phone ----------
// The page on a phone gets its own layout: a narrower, taller picture with
// writing that can be read. Each label is put in the first place where no
// line, arrow or other label is in its way. Saved pictures never use this.

export const SMALL_SCENE_W = 450;
const SMALL_PLOT_H = 440;
/** The page's picture on a phone has this many pixels, whatever width is set for the file. */
const SMALL_MM = 95;
const SMALL_LABEL = 15;
const SMALL_ROW = 17;
/** Longer level lines than on paper, so that the labels have room beside the arrows. */
const SMALL_COURSE = { start: 0.02, climb: 0.4, peak: 0.55, fall: 0.7, end: 0.98 };
const SMALL_EA_AT = 0.35;
const SMALL_EA_CAT_AT = 0.27;
const SMALL_DH_AT = 0.75;

type Align = "left" | "center" | "right";
/** A place to try: the label's anchor, the band its box must stay in, and the height it would like. */
type Place = { x: number; align: Align; top: number; bottom: number; at: number };

/** Words joined into lines no wider than `max`; a single word wider than the picture is cut into pieces. */
function wrap(ctx: CanvasRenderingContext2D, words: string[], max: number, size = SMALL_LABEL, weight = "400"): string[] {
  const fits = (l: string, w: number) => textWidth(ctx, l, size, weight) <= w;
  const lines: string[] = [];
  let joined = false;
  for (let word of words.filter(Boolean)) {
    if (joined && fits(`${lines[lines.length - 1]} ${word}`, max)) {
      lines[lines.length - 1] += ` ${word}`;
      continue;
    }
    while (!fits(word, SMALL_SCENE_W * 0.6) && word.length > 1) {
      let n = word.length - 1;
      while (n > 1 && !fits(word.slice(0, n), SMALL_SCENE_W * 0.6)) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    lines.push(word);
    joined = true;
  }
  return lines;
}

/** "E_a with catalyst = 60 kJ" → the words that may stand on lines of their own: the number stays with its "=". */
function parts(text1: string, unit: string): string[] {
  const at = text1.indexOf(" = ");
  if (at < 0) return text1.split(" ");
  const value = text1.slice(at + 3);
  const u = unit && value.endsWith(unit) ? unit : "";
  return [...text1.slice(0, at).split(" "), `= ${value.slice(0, value.length - u.length).trim()}`, u];
}

/** The phone's picture: its size, how to paint it, and whether every label found room. */
export function phoneLayout(ctx: CanvasRenderingContext2D, s: EnergySettings) {
  const w = SMALL_SCENE_W;
  const bad = problems(s).length > 0;
  const titleLines = s.title.trim() ? wrap(ctx, s.title.trim().split(" "), w - 24, 17, "700") : [];
  const titleH = titleLines.length ? titleLines.length * 20 + 8 : 0;
  const top = titleH + 24;
  const bottom = top + SMALL_PLOT_H;
  const yLines = wrap(ctx, s.yLabel.split(" "), SMALL_PLOT_H);
  const values = s.axisValues && !bad ? axisLevels(s) : [];
  const widest = Math.max(0, ...values.map((e) => textWidth(ctx, axisValue(e), SMALL_LABEL)));
  const left = 8 + yLines.length * SMALL_ROW + (values.length ? widest + 14 : 4);
  const right = w - 14;
  const xLines = wrap(ctx, s.xLabel.split(" "), right - left);
  const h = bottom + 16 + Math.max(1, xLines.length) * SMALL_ROW;
  const { lo, hi } = energyRange(s);
  const X = (f: number) => left + f * (right - left);
  const Y = (e: number) => bottom - ((e - lo) / (hi - lo)) * (bottom - top);

  const marks: Array<() => void> = [];
  const lines: Segment[] = [];
  const boxes: Rect[] = [];
  let ok = true;

  const rule = (x1: number, y1: number, x2: number, y2: number, colour: string, width: number, dash: number[] = []) => {
    lines.push([x1, y1, x2, y2]);
    marks.push(() => line(ctx, x1, y1, x2, y2, colour, width, dash));
  };
  const arrow = (x: number, y1: number, y2: number) => {
    lines.push([x, y1, x, y2]);
    const size = Math.min(12, Math.abs(y2 - y1) * 0.5);
    boxes.push({ x0: x - size * 0.42, x1: x + size * 0.42, y0: Math.min(y2, y2 - Math.sign(y2 - y1) * size), y1: Math.max(y2, y2 - Math.sign(y2 - y1) * size) });
    marks.push(() => vArrow(ctx, x, y1, y2, INK, 2, 12));
  };
  const write = (t: string, x: number, y: number, align: Align, size = SMALL_LABEL, weight = "400") => marks.push(() => text(ctx, t, x, y, align, size, INK, weight));

  /** Puts a label of one or more lines in the first free place; `ways` are its wrappings, the widest first. */
  const put = (ways: string[][], places: Place[]) => {
    for (const p of places)
      for (const rows of ways) {
        const wide = Math.max(...rows.map((r) => textWidth(ctx, r, SMALL_LABEL)));
        const high = rows.length * SMALL_ROW;
        const x0 = p.align === "left" ? p.x : p.align === "right" ? p.x - wide : p.x - wide / 2;
        const first = p.top + high / 2;
        const last = p.bottom - high / 2;
        if (x0 < left + 5 || x0 + wide > w - 4 || first > last) continue;
        const want = Math.min(last, Math.max(first, p.at));
        for (let step = 0; step <= last - first + 3; step += 3)
          for (const y of [want - step, want + step]) {
            if (y < first || y > last) continue;
            const box = { x0, y0: y - high / 2, x1: x0 + wide, y1: y + high / 2 };
            const near = grow(box, 4);
            if (boxes.some((b) => overlaps(b, grow(box, 3))) || lines.some((l) => crosses(l, near))) continue;
            boxes.push(box);
            rows.forEach((r, i) => write(r, p.x, box.y0 + (i + 0.5) * SMALL_ROW, p.align));
            return;
          }
      }
    ok = false;
  };
  const ways = (words: string[], widths: number[]) => widths.map((max) => wrap(ctx, words, max));

  titleLines.forEach((t, i) => write(t, w / 2, 16 + i * 20, "center", 17, "700"));

  // The axes, with arrowheads, and their labels.
  rule(left, bottom, left, top - 4, INK, 1.8);
  rule(left, bottom, right + 2, bottom, INK, 1.8);
  marks.push(
    () => head(ctx, left, top - 12, -Math.PI / 2, 11, INK),
    () => head(ctx, right + 10, bottom, 0, 11, INK),
  );
  boxes.push({ x0: left - 5, x1: left + 5, y0: top - 12, y1: top });
  yLines.forEach((t, i) =>
    marks.push(() => {
      ctx.save();
      ctx.translate(13 + i * SMALL_ROW, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      text(ctx, t, 0, 0, "center", SMALL_LABEL);
      ctx.restore();
    }),
  );
  xLines.forEach((t, i) => write(t, (left + right) / 2, bottom + 20 + i * SMALL_ROW, "center"));

  // The energies on the axis: a number moved off its level keeps a leader to it.
  const reach = new Map<number, number>([
    [s.reactants, X(SMALL_COURSE.start)],
    [s.peak, X(SMALL_COURSE.peak)],
    [s.products, X(SMALL_COURSE.fall)],
  ]);
  if (s.catalysed) reach.set(s.catalysedPeak, X(SMALL_COURSE.peak));
  const at = spread(values.map(Y), SMALL_ROW);
  values.forEach((e, i) => {
    const y = Y(e);
    rule(left - 6, y, left, y, INK, 1.6);
    rule(left, y, reach.get(e) ?? X(SMALL_COURSE.peak), y, GUIDE, 1, [5, 5]);
    if (Math.abs(at[i] - y) > 0.5) rule(left - 11, at[i], left - 6, y, INK, 1);
    write(axisValue(e), left - 13, at[i], "right");
  });

  const curve = (peakAt: number, width: number, dash: number[], from: number, to: number) => {
    const pts = curvePoints(s, peakAt, 200, SMALL_COURSE).filter((p) => p.x >= from && p.x <= to);
    pts.slice(1).forEach((p, i) => lines.push([X(pts[i].x), Y(pts[i].e), X(p.x), Y(p.e)]));
    marks.push(() => {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = s.curveColor;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.e)) : ctx.moveTo(X(p.x), Y(p.e))));
      ctx.stroke();
      ctx.setLineDash([]);
    });
  };
  if (s.catalysed) curve(s.catalysedPeak, 2.2, [8, 6], SMALL_COURSE.climb, SMALL_COURSE.fall);
  curve(s.peak, 2.8, [], 0, 1);

  if (!bad) {
    const yR = Y(s.reactants);
    const yP = Y(s.products);
    const yTop = Y(s.peak);
    const yCat = Y(s.catalysedPeak);
    const xEa = X(SMALL_EA_AT);
    const xCat = X(SMALL_EA_CAT_AT);
    const xDh = X(SMALL_DH_AT);
    const edge = right + 8;
    const whole = { top: titleH + 4, bottom: bottom - 4 };
    const dh = s.dhArrow && s.products !== s.reactants;

    // The arrows and their guides first: every label then has to clear them all.
    if (s.eaArrow) {
      if (!s.axisValues) {
        rule(xEa - 8, yTop, X(SMALL_COURSE.peak), yTop, GUIDE, 1, [5, 5]);
        if (s.catalysed) rule(xCat - 8, yCat, X(SMALL_COURSE.peak), yCat, GUIDE, 1, [5, 5]);
      }
      arrow(xEa, yR, yTop);
      if (s.catalysed) arrow(xCat, yR, yCat);
    }
    if (dh) {
      rule(X(SMALL_COURSE.climb), yR, xDh + 16, yR, GUIDE, 1, [5, 5]);
      arrow(xDh, yR, yP);
    }

    if (s.eaArrow && s.catalysed) {
      const mid = (yR + yCat) / 2;
      const x = xCat - 9;
      put(ways(parts(eaCatalysedLabel(s), s.unit), [Infinity, 120, 85, 60]), [
        { x, align: "right", top: yCat, bottom: yR, at: mid },
        { x, align: "right", top: yR, bottom: whole.bottom, at: yR },
        { x, align: "right", ...whole, at: mid },
        { x: left + 6, align: "left", ...whole, at: yR },
      ]);
    }
    if (s.eaArrow) {
      const x = xEa - 9;
      const mid = s.catalysed ? (yTop + yCat) / 2 : (yTop + yR) / 2;
      put(ways(parts(eaLabel(s), s.unit), [Infinity, 110, 75]), [
        { x, align: "right", top: yTop, bottom: s.catalysed ? yCat : yR, at: mid },
        { x, align: "right", top: whole.top, bottom: yTop, at: yTop },
        { x, align: "right", ...whole, at: mid },
        { x: left + 6, align: "left", ...whole, at: yTop },
      ]);
    }
    if (dh) {
      const [upper, lower] = [Math.min(yR, yP), Math.max(yR, yP)];
      const mid = (yR + yP) / 2;
      put(ways(parts(dhLabel(s), s.unit), [Infinity, 100, 70]), [
        { x: xDh + 9, align: "left", top: upper, bottom: lower, at: mid },
        { x: edge, align: "right", top: upper, bottom: lower, at: mid },
        { x: edge, align: "right", top: whole.top, bottom: upper, at: upper },
        { x: edge, align: "right", top: lower, bottom: whole.bottom, at: lower },
        { x: edge, align: "right", ...whole, at: mid },
      ]);
    }
    if (s.complexLabel) {
      const x = X(SMALL_COURSE.peak);
      put(ways(["Activated", "complex"], [Infinity, 90]), [
        { x, align: "center", top: whole.top, bottom: yTop, at: yTop },
        { x: edge, align: "right", top: whole.top, bottom: yTop + 40, at: yTop },
      ]);
    }
    // Reactants and products just above their lines, or under them, or as near as there's room.
    const species = (name: string, x: number, y: number, align: Align) => {
      if (!name.trim()) return;
      put(ways(name.trim().split(" "), [Infinity, 130, 100, 70]), [
        { x, align, top: y - 2 * SMALL_ROW - 6, bottom: y, at: y },
        { x, align, top: y, bottom: y + 2 * SMALL_ROW + 6, at: y },
        { x, align, ...whole, at: y },
        { x: align === "left" ? left + 6 : edge, align, ...whole, at: y },
      ]);
    };
    species(s.reactantsLabel, X(SMALL_COURSE.start) + 2, yR, "left");
    species(s.productsLabel, edge, yP, "right");
  }

  const paint = () => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    marks.forEach((mark) => mark());
  };
  return { w, h, ok, paint };
}

function drawPhone(canvas: HTMLCanvasElement, s: EnergySettings) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { w, h, paint } = phoneLayout(ctx, s);
  let scale = (SMALL_MM * PX_PER_MM) / w;
  scale *= sizePreview(canvas, Math.round(w * scale), Math.round(h * scale));
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paint();
}
