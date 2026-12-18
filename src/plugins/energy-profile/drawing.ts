// Painting the energy profile: the axes and their labels, the energies
// marked on the vertical axis with dashed lines across to them, the curve
// (and the catalysed path, dashed), the arrows for Ea and ΔH, and the labels
// for the reactants, the products and the activated complex.
//
// Everything is in scene units with y down; drawEnergy sizes the canvas for
// the page at 300 dpi and sets the transform.

import { PX_PER_MM } from "../png";
import { FONT, INK, subscriptRuns } from "../shared/canvas";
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
function vArrow(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, colour: string) {
  const dir = Math.sign(y2 - y1) || 1;
  const size = Math.min(14, Math.abs(y2 - y1) * 0.5);
  line(ctx, x, y1, x, y2 - dir * size * 0.8, colour, 2.6);
  head(ctx, x, y2, dir > 0 ? Math.PI / 2 : -Math.PI / 2, size, colour);
}

/**
 * A label of one or two lines (split at " = " when it's too wide), right of
 * or left of a point; a little smaller if even that won't fit `maxW`.
 * Returns its box.
 */
function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: "left" | "right" | "center", maxW: number): Rect {
  const fit = (lines: string[]) => Math.max(15, Math.min(LABEL, Math.floor((LABEL * maxW) / Math.max(...lines.map((l) => textWidth(ctx, l, LABEL))))));
  if (textWidth(ctx, s, LABEL) <= maxW || !s.includes(" = ")) return text(ctx, s, x, y, align, fit([s]));
  const lines = [s.slice(0, s.indexOf(" = ")), s.slice(s.indexOf(" = ") + 1)];
  const size = fit(lines);
  const a = text(ctx, lines[0], x, y - size * 0.62, align, size);
  const b = text(ctx, lines[1], x, y + size * 0.62, align, size);
  return { x0: Math.min(a.x0, b.x0), y0: a.y0, x1: Math.max(a.x1, b.x1), y1: b.y1 };
}

/** The height a label takes: one line, or two when it's split. */
const labelHeight = (ctx: CanvasRenderingContext2D, s: string, maxW: number) => (textWidth(ctx, s, LABEL) <= maxW || !s.includes(" = ") ? LABEL * 1.25 : LABEL * 2.5);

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
    for (const e of axisLevels(s)) {
      const y = Y(e);
      line(ctx, left - 7, y, left, y, INK, 2);
      line(ctx, left, y, reach.get(e) ?? X(COURSE.peak), y, GUIDE, 1.4, [6, 6]);
      placed.push(text(ctx, axisValue(e), left - 12, y, "right"));
    }
  }

  // The curves: the catalysed hump dashed, under the solid one.
  const plot = (pts: Array<{ x: number; e: number }>) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.e)) : ctx.moveTo(X(p.x), Y(p.e))));
    ctx.stroke();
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

  // Ea: from the reactants up to the activated complex (and to the catalysed one).
  if (s.eaArrow) {
    const xEa = X(EA_AT);
    const xCat = X(EA_CAT_AT);
    if (!s.axisValues) {
      line(ctx, xEa - 8, yTop, X(COURSE.peak), yTop, GUIDE, 1.4, [6, 6]);
      if (s.catalysed) line(ctx, xCat - 8, yCat, X(COURSE.peak), yCat, GUIDE, 1.4, [6, 6]);
    }
    vArrow(ctx, xEa, yR, yTop, INK);
    const eaText = eaLabel(s);
    if (s.catalysed) {
      vArrow(ctx, xCat, yR, yCat, INK);
      const catText = eaCatalysedLabel(s);
      const catRoom = xCat - left - 16;
      placed.push(label(ctx, catText, xCat - 8, (yR + yCat) / 2, "right", catRoom));
      // The uncatalysed label above the catalysed arrow's top, so it crosses nothing.
      const room = xEa - left - 16;
      const hEa = labelHeight(ctx, eaText, room);
      const gap = yCat - yTop;
      const y = gap > hEa + 10 ? (yTop + yCat) / 2 : yTop - hEa / 2 - 6;
      placed.push(label(ctx, eaText, xEa - 8, y, "right", room));
    } else {
      placed.push(label(ctx, eaText, xEa - 8, (yR + yTop) / 2, "right", xEa - left - 16));
    }
  }

  // ΔH: from the reactants' level across to the products'.
  if (s.dhArrow && s.products !== s.reactants) {
    const xDh = X(DH_AT);
    line(ctx, X(COURSE.climb), yR, xDh + 26, yR, GUIDE, 1.4, [6, 6]);
    vArrow(ctx, xDh, yR, yP, INK);
    placed.push(label(ctx, dhLabel(s), xDh + 10, (yR + yP) / 2, "left", right - xDh - 14));
  }

  // The activated complex above the hump.
  if (s.complexLabel) placed.push(text(ctx, "Activated complex", X(COURSE.peak), yTop - 22, "center"));

  // Reactants and products just above their lines, or under them if a label is already there.
  const species = (s1: string, x: number, y: number, align: "left" | "right") => {
    if (!s1.trim()) return;
    const wdt = textWidth(ctx, s1, LABEL);
    const x0 = align === "left" ? x : x - wdt;
    const above = { x0, y0: y - 32, x1: x0 + wdt, y1: y - 6 };
    const below = { x0, y0: y + 6, x1: x0 + wdt, y1: y + 32 };
    const r = placed.some((p) => overlaps(p, above)) ? below : above;
    placed.push(text(ctx, s1.trim(), x, (r.y0 + r.y1) / 2, align));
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

export function drawEnergy(canvas: HTMLCanvasElement, s: EnergySettings) {
  const { width, height, scale } = pixelSize(s);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paintEnergy(ctx, s);
}
