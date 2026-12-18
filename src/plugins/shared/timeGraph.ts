// A graph of one quantity against time, for the phone-sensor tools: the
// motion sensor's a–t and the pitch meter's f–t. Drawn the papers' way (axes
// with arrows, labels with units) on round scales, live on screen and again at
// 300 dpi for saving.

import { niceScale } from "../scale";
import { drawAxes, frame, plot } from "./graph";
import { INK, line, richText, text } from "./canvas";

export const GRAPH_W = 900;
export const GRAPH_H = 420;

export interface TimeGraph {
  /** [t, value]; a value of NaN is a gap (a silence), where the line breaks. */
  points: Array<[number, number]>;
  xLabel: string;
  yLabel: string;
  /** The time axis: from, to (s). */
  tFrom: number;
  tTo: number;
  /** The value axis at least spans this (so a still phone's jitter doesn't fill the graph). */
  minSpan: number;
  /** Keep 0 on the value axis (accelerations); a frequency sits where it is. */
  includeZero: boolean;
  colour: string;
  /** Dashed horizontal lines, labelled at the right: the highest and lowest pitch. */
  marks?: Array<{ value: number; label: string }>;
  /** Grey text in the middle, when there's nothing to draw yet. */
  empty?: string;
}

/** Draw the graph into a scene of GRAPH_W × GRAPH_H units (already cleared to white). */
export function drawTimeGraph(ctx: CanvasRenderingContext2D, g: TimeGraph, screen = true) {
  const values = g.points
    .map((p) => p[1])
    .concat((g.marks ?? []).map((m) => m.value))
    .filter(Number.isFinite);
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 0;
  if (g.includeZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (hi - lo < g.minSpan) {
    const mid = g.includeZero && lo >= 0 ? g.minSpan / 2 : (hi + lo) / 2;
    const half = g.minSpan / 2;
    lo = g.includeZero ? Math.min(lo, mid - half) : mid - half;
    hi = g.includeZero ? Math.max(hi, mid + half) : mid + half;
    if (g.includeZero && lo > 0) lo = 0;
  }
  const y = niceScale(lo, hi, g.includeZero, 6);
  // Round seconds on the time axis: a live window should start on a whole second.
  const x = niceScale(g.tFrom, Math.max(g.tTo, g.tFrom + 1), false, 10);
  const fr = frame(92, GRAPH_W - 44, 40, GRAPH_H - 58, x, y);
  drawAxes(ctx, fr, { xLabel: g.xLabel, yLabel: g.yLabel, values: true, screen });
  for (const m of g.marks ?? []) {
    ctx.strokeStyle = "#6b7480";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 6]);
    line(ctx, fr.left, fr.Y(m.value), fr.right, fr.Y(m.value));
    ctx.setLineDash([]);
  }
  const inWindow = g.points.filter(([t]) => t >= fr.x.min - 1e-9 && t <= fr.x.max + 1e-9);
  // One line for each unbroken stretch; a lone reading between gaps is a dot.
  let run: Array<[number, number]> = [];
  const flush = () => {
    if (run.length === 1) {
      ctx.fillStyle = g.colour;
      ctx.beginPath();
      ctx.arc(fr.X(run[0][0]), fr.Y(run[0][1]), 2.2, 0, 2 * Math.PI);
      ctx.fill();
    } else plot(ctx, fr, run, g.colour, 2.4);
    run = [];
  };
  for (const p of inWindow) {
    if (Number.isFinite(p[1])) run.push(p);
    else flush();
  }
  flush();
  // The marks' labels go on top of the line, each on a white patch so the curve can't cross it.
  for (const m of g.marks ?? []) {
    const x = fr.right - 4;
    const y = fr.Y(m.value) - 12;
    const w = richText(ctx, m.label, x, y, "right", 15, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(x - w - 5, y - 10, w + 9, 22);
    richText(ctx, m.label, x, y, "right", 15, "#3d4651");
  }
  if (!inWindow.some((p) => Number.isFinite(p[1])) && g.empty) text(ctx, g.empty, (fr.left + fr.right) / 2, (fr.top + fr.bottom) / 2, "center", 20, "#8a939c");
  ctx.strokeStyle = INK;
}
