// The graph on the page on a phone: narrower than the sheet that is saved, with writing that can be read. A long title,
// the axes' names and the gradient's line are wrapped. The saved picture never uses this: plot.ts draws it.

import { line, text, widest } from "../shared/canvas";
import { mm } from "../png";
import { formatTick } from "../scale";
import { PlotLayout, PlotSettings, Reading, axisCaption, computePlotLayout, fitParts, fitSegment, project } from "./plot";

/** The picture's width in its own units; the lettering is 14 to 17 of them high. */
export const SMALL_PLOT_W = 450;
/** It has this many millimetres' pixels, whatever width is set for the file. */
const PHONE_MM = 95;
const NAME = 15;
const TICK = 14;
const TITLE = 17;
/** From one line of text to the next. */
const ROW = 19;
const INK = "#1b2733";

/** The pieces joined by `between` into lines no wider than `max`; a piece that is too wide itself is broken at its spaces, or cut. */
export function wrap(ctx: CanvasRenderingContext2D, pieces: string[], between: string, max: number, size: number): string[] {
  const fits = (s: string) => widest(ctx, [s], size) <= max;
  const lines: string[] = [];
  for (const piece of pieces) {
    const joined = lines.length ? `${lines[lines.length - 1]}${between}${piece}` : piece;
    if (lines.length && fits(joined)) lines[lines.length - 1] = joined;
    else if (fits(piece)) lines.push(piece);
    else if (piece.includes(" ")) lines.push(...wrap(ctx, piece.split(" "), " ", max, size));
    else {
      let rest = piece;
      while (!fits(rest) && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && !fits(rest.slice(0, n))) n--;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      lines.push(rest);
    }
  }
  return lines;
}

/** Which ticks get a number, where there isn't room for all: every so many, 0 among them. */
export function numbered(ticks: number[], every: number): number[] {
  const zero = Math.max(0, ticks.indexOf(0));
  return ticks.filter((_, i) => (i - zero) % every === 0);
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

export function phonePlot(ctx: CanvasRenderingContext2D, readings: Reading[], v: PlotSettings) {
  const w = SMALL_PLOT_W;
  const sheet = computePlotLayout(readings, v);
  const { xScale, yScale, xTicks, yTicks, fit } = sheet;
  const xText = (t: number) => formatTick(t, xScale.step);
  const yText = (t: number) => formatTick(t, yScale.step);
  const widestX = widest(ctx, xTicks.map(xText), TICK);

  // The turned name can take as many lines as it needs; how high the graph is depends on their number, and that on the height.
  const shape = Math.min(1.4, Math.max(0.8, v.heightMm / v.widthMm));
  const right = Math.max(16, widestX / 2 + 5);
  const yWords = words(axisCaption(v.yLabel, v.yUnit));
  const place = (rows: number) => {
    const left = 6 + rows * ROW + widest(ctx, yTicks.map(yText), TICK) + 16;
    return { left, plotW: w - right - left, plotH: Math.round(shape * (w - right - left)) };
  };
  let yLines: string[] = [];
  let at = place(yWords.length ? 1 : 0);
  if (yWords.length)
    for (let rows = 1; ; rows++) {
      at = place(rows);
      yLines = wrap(ctx, yWords, " ", at.plotH, NAME);
      if (yLines.length <= rows || rows === 6) break;
    }

  // Bold letters are a little wider than plain ones.
  const titleLines = wrap(ctx, words(v.title), " ", (w - 20) / 1.1, TITLE);
  const top = titleLines.length ? 12 + titleLines.length * 22 : 16;
  const layout: PlotLayout = { ...sheet, ...at, top, width: w };
  const { left, plotW, plotH } = layout;
  const bottom = top + plotH;
  const xLines = wrap(ctx, words(axisCaption(v.xLabel, v.xUnit)), " ", w - 20, NAME);
  // The gradient and the intercept, and under them R² and n, if they don't fit on one line.
  const parts = v.showStats && fit ? fitParts(fit, v) : [];
  const wrapped = (some: string[]) => wrap(ctx, some, "   ·   ", w - 20, TICK);
  const statsLines = wrapped(parts).length > 1 ? [...wrapped(parts.slice(0, 2)), ...wrapped(parts.slice(2))] : wrapped(parts);
  const xNameAt = bottom + 40;
  const statsAt = xNameAt + xLines.length * ROW + (statsLines.length ? 6 : 0);
  layout.height = statsAt + statsLines.length * ROW - 2;

  const every = Math.max(1, Math.ceil(((widestX + 9) * (xTicks.length - 1)) / plotW));
  const X = (x: number) => project(layout, { x, y: yScale.min }).x;
  const Y = (y: number) => project(layout, { x: xScale.min, y }).y;

  const paint = () => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, layout.height);
    ctx.setLineDash([]);
    if (v.showGrid) {
      ctx.strokeStyle = "#d7dee6";
      ctx.lineWidth = 1;
      for (const t of xTicks) line(ctx, X(t), top, X(t), bottom);
      for (const t of yTicks) line(ctx, left, Y(t), left + plotW, Y(t));
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    line(ctx, left, top, left, bottom);
    line(ctx, left, bottom, left + plotW, bottom);
    ctx.lineWidth = 1;
    if (xScale.min < 0 && xScale.max > 0) line(ctx, X(0), top, X(0), bottom);
    if (yScale.min < 0 && yScale.max > 0) line(ctx, left, Y(0), left + plotW, Y(0));
    ctx.lineWidth = 1.4;
    for (const t of xTicks) line(ctx, X(t), bottom, X(t), bottom + 5);
    for (const t of yTicks) line(ctx, left - 5, Y(t), left, Y(t));

    for (const t of numbered(xTicks, every)) text(ctx, xText(t), X(t), bottom + 17, "center", TICK, INK);
    for (const t of yTicks) text(ctx, yText(t), left - 10, Y(t), "right", TICK, INK);
    titleLines.forEach((s, i) => text(ctx, s, w / 2, 16 + i * 22, "center", TITLE, INK, "600"));
    // Under the middle of the graph, but never past the picture's edges.
    const half = widest(ctx, xLines, NAME) / 2;
    const middle = Math.min(w - 8 - half, Math.max(8 + half, left + plotW / 2));
    xLines.forEach((s, i) => text(ctx, s, middle, xNameAt + i * ROW, "center", NAME, INK));
    yLines.forEach((s, i) => {
      ctx.save();
      ctx.translate(14 + i * ROW, top + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      text(ctx, s, 0, 0, "center", NAME, INK);
      ctx.restore();
    });

    const segment = fit && fitSegment(layout, fit);
    if (segment) {
      const [a, b] = segment.map((p) => project(layout, p));
      ctx.strokeStyle = v.lineColor;
      ctx.lineWidth = 1.8;
      line(ctx, a.x, a.y, b.x, b.y);
    }
    // The readings as crosses, on top of the line.
    ctx.strokeStyle = v.pointColor;
    ctx.lineWidth = 1.8;
    for (const p of readings) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const { x, y } = project(layout, p);
      line(ctx, x - 5, y - 5, x + 5, y + 5);
      line(ctx, x - 5, y + 5, x + 5, y - 5);
    }
    statsLines.forEach((s, i) => text(ctx, s, w / 2, statsAt + i * ROW, "center", TICK, INK));
  };
  return { layout, paint };
}

/** Size the page's canvas on a phone and draw the graph for it. */
export function drawPhonePlot(canvas: HTMLCanvasElement, readings: Reading[], v: PlotSettings) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { layout, paint } = phonePlot(ctx, readings, v);
  const scale = mm(PHONE_MM) / layout.width;
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paint();
}
