// A graph of one quantity against time, for the phone-sensor tools: the
// motion sensor's a–t and the pitch meter's f–t. Drawn the papers' way (axes
// with arrows, labels with units) on round scales, live on screen and again at
// 300 dpi for saving.

import { Scale, niceScale } from "../scale";
import { drawAxes, frame, plot } from "./graph";
import { INK, line, richText, text, widest } from "./canvas";

export const GRAPH_W = 900;
export const GRAPH_H = 420;
/** The graph on the page on a phone. */
export const SMALL_GRAPH_W = 400;
export const SMALL_GRAPH_H = 320;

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

/** Draw the graph into a scene of GRAPH_W × GRAPH_H units (already cleared to white), or SMALL_GRAPH_W × SMALL_GRAPH_H if `small`. */
export function drawTimeGraph(ctx: CanvasRenderingContext2D, g: TimeGraph, screen = true, small = false) {
  const values = g.points
    .map((p) => p[1])
    .concat((g.marks ?? []).map((m) => m.value))
    .filter(Number.isFinite);
  let lo = values.length ? Math.min(...values) : 0;
  // Nothing to draw yet: a frequency's axis starts at 0, not below it.
  let hi = values.length ? Math.max(...values) : g.includeZero ? 0 : g.minSpan;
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
  let y = niceScale(lo, hi, g.includeZero, 6);
  // Round seconds on the time axis: a live window should start on a whole second.
  const x = niceScale(g.tFrom, Math.max(g.tTo, g.tFrom + 1), false, small ? 5 : 10);
  const at = (scale: Scale) => (small ? frame(56, SMALL_GRAPH_W - 26, 48, SMALL_GRAPH_H - 52, x, scale) : frame(92, GRAPH_W - 44, 40, GRAPH_H - 58, x, scale));
  // On a phone the lowest mark's label stands under its line, where the curve doesn't come, if there's room there above 0.
  const lowest = Math.min(...(g.marks ?? []).map((m) => m.value));
  const under = () => at(y).bottom - at(y).Y(lowest) >= 28;
  if (small && Number.isFinite(lowest)) while (!under() && y.min >= y.step) y = { ...y, min: y.min - y.step };
  const below = small && under();
  const fr = at(y);
  drawAxes(ctx, fr, { xLabel: g.xLabel, yLabel: g.yLabel, values: true, screen, xNamesBelow: small, yNameUp: small ? 14 : 0 });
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
    const y = fr.Y(m.value) + (below && m.value === lowest ? 14 : small ? -14 : -12);
    const w = richText(ctx, m.label, x, y, "right", 15, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(x - w - 5, y - 10, w + 9, 22);
    richText(ctx, m.label, x, y, "right", 15, "#3d4651");
  }
  if (!inWindow.some((p) => Number.isFinite(p[1])) && g.empty) {
    const [x, y] = [(fr.left + fr.right) / 2, fr.top + (fr.bottom - fr.top) * (small ? 0.36 : 0.5)];
    if (small || !g.includeZero) {
      // On a phone above the axis, which may stand in the middle; on a white patch, so that no grid line runs through it.
      const w = widest(ctx, [g.empty], small ? 15 : 20);
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - w / 2 - 5, y - 11, w + 10, 22);
    }
    text(ctx, g.empty, x, y, "center", small ? 15 : 20, small ? "#5f6b76" : "#8a939c");
  }
  ctx.strokeStyle = INK;
}
