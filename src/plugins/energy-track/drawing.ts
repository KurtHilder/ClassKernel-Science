// Energy on a Track's pictures: the track (its seven points draggable), the
// cart with its height and velocity, and the energy graphs — bars, energy
// against position (the cart's energy "well") and energy against time.
// Drawn in scene units, so the same code paints the screen and the 300 dpi PNG.

import { formatFixed, formatNumber } from "../numbers";
import { niceScale } from "../scale";
import { INK, arrow, line, richText, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import { G, LENGTH, MAX_H, Run, Track, TrackParams, energiesOf, frictionOf, pointX } from "./trackModel";
import type { GraphKind } from "./trackStore";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 400;
export const SMALL_W = 420;
export const SMALL_H = 330;

/** Scene units a metre, both ways, so the track's slopes are true. */
const PX = 82;
const X0 = 90;
const GROUND = 540;
export const sx = (x: number) => X0 + x * PX;
export const sy = (h: number) => GROUND - h * PX;
/** Metres along and up from a scene point. */
export const fromScene = (x: number, y: number) => ({ x: (x - X0) / PX, h: (GROUND - y) / PX });

export const C = { ep: "#1e88e5", ek: "#e53935", em: "#323276", wnc: "#8d6e63", track: "#455a64", cart: "#323276", v: "#2e7d32", dim: "#5f6b76", now: "#d1ad53" };

export interface Look {
  screen: boolean;
  question: boolean;
  arrows: boolean;
  /** The points' handles, when they can be dragged. */
  handles: boolean;
  /** The handle being dragged or hovered. */
  active: number | null;
}

/** The point whose handle is at a scene position, or null. */
export function handleAt(heights: number[], x: number, y: number): number | null {
  let best: number | null = null;
  let bestD = 22;
  heights.forEach((h, i) => {
    const d = Math.hypot(sx(pointX(i)) - x, sy(h) - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

export function drawScene(ctx: CanvasRenderingContext2D, p: TrackParams, track: Track, run: Run, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const e = energiesOf(run, p, track);

  if (scr) {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, "#e8f1fa");
    sky.addColorStop(1, "#ffffff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, APP_W, GROUND);
    ctx.fillStyle = "#eceee6";
    ctx.fillRect(0, GROUND, APP_W, APP_H - GROUND);
  }

  // The height scale, and the ground as the zero of Ep.
  ctx.strokeStyle = scr ? "#c9d1d9" : "#999";
  ctx.lineWidth = 1;
  for (let h = 1; h <= MAX_H; h++) {
    ctx.setLineDash([3, 6]);
    line(ctx, X0 - 10, sy(h), sx(LENGTH) + 10, sy(h));
    ctx.setLineDash([]);
    text(ctx, `${h} m`, X0 - 18, sy(h), "right", 13, scr ? C.dim : INK);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  line(ctx, 20, GROUND, APP_W - 20, GROUND);
  richText(ctx, "ground: h = 0, E_p = 0", APP_W - 24, GROUND + 44, "right", 13, scr ? C.dim : INK);
  for (let x = 0; x <= LENGTH; x += 1) {
    line(ctx, sx(x), GROUND, sx(x), GROUND + 6);
    if (x % 2 === 0) text(ctx, `${x} m`, sx(x), GROUND + 20, "center", 12, scr ? C.dim : INK);
  }

  // The track, filled underneath, with buffers at its ends.
  ctx.beginPath();
  ctx.moveTo(sx(0), GROUND);
  for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) ctx.lineTo(sx(x), sy(track.y(x)));
  ctx.lineTo(sx(LENGTH), GROUND);
  ctx.closePath();
  ctx.fillStyle = scr ? "#dde3e9" : "#f2f2f2";
  ctx.fill();
  ctx.beginPath();
  for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) (x ? ctx.lineTo(sx(x), sy(track.y(x))) : ctx.moveTo(sx(x), sy(track.y(x))));
  ctx.strokeStyle = scr ? C.track : INK;
  ctx.lineWidth = scr ? 6 : 4;
  ctx.lineJoin = "round";
  ctx.stroke();
  for (const x of [0, LENGTH]) {
    const y = sy(track.y(x));
    ctx.fillStyle = scr ? "#78909c" : INK;
    ctx.fillRect(sx(x) + (x ? 0 : -10), y - 34, 10, 34);
  }
  const mu = frictionOf(p);
  text(ctx, mu > 0 ? `friction: μ = ${formatNumber(mu, 2)}` : "no friction", APP_W - 24, 30, "right", 15, scr ? C.dim : INK, "700");

  // Where it's let go.
  const rx = sx(p.release);
  const ry = sy(track.y(p.release));
  ctx.fillStyle = scr ? C.now : INK;
  ctx.beginPath();
  ctx.moveTo(rx, ry - 4);
  ctx.lineTo(rx - 8, ry - 18);
  ctx.lineTo(rx + 8, ry - 18);
  ctx.closePath();
  ctx.fill();

  // The points, for dragging the track into shape.
  if (look.handles) {
    p.heights.forEach((h, i) => {
      ctx.beginPath();
      ctx.arc(sx(pointX(i)), sy(h), look.active === i ? 11 : 8, 0, Math.PI * 2);
      ctx.fillStyle = look.active === i ? C.now : "#fff";
      ctx.fill();
      ctx.strokeStyle = C.cart;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
  }

  // The cart, tilted with the track.
  const cx = sx(run.x);
  const cy = sy(e.h);
  const ang = Math.atan(-track.slope(run.x));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  const W = 64;
  const H = 28;
  ctx.fillStyle = scr ? C.cart : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-W / 2, -H - 14, W, H, 6);
  ctx.fill();
  ctx.stroke();
  text(ctx, `${formatNumber(p.mass, 1)} kg`, 0, -H / 2 - 14, "center", 14, scr ? "#fff" : INK, "700");
  for (const wx of [-W / 2 + 13, W / 2 - 13]) {
    ctx.beginPath();
    ctx.arc(wx, -8, 8, 0, Math.PI * 2);
    ctx.fillStyle = scr ? "#37474f" : "#fff";
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  if (look.arrows) {
    // The height, from the ground to the track under the cart.
    ctx.strokeStyle = scr ? C.ep : INK;
    ctx.fillStyle = scr ? C.ep : INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    line(ctx, cx, GROUND, cx, cy + 2);
    ctx.setLineDash([]);
    const labelLeft = run.x > LENGTH * 0.8;
    text(ctx, `h = ${formatFixed(e.h, 2)} m`, cx + (labelLeft ? -8 : 8), (GROUND + cy) / 2, labelLeft ? "right" : "left", 15, scr ? C.ep : INK, "700");
    // The velocity, along the track.
    if (e.v > 0.05) {
      const len = Math.min(150, 16 + e.v * 12);
      const dx = Math.cos(ang) * run.dir;
      const dy = Math.sin(ang) * run.dir;
      const ox = cx - Math.sin(ang) * 58;
      const oy = cy - Math.cos(ang) * 58;
      ctx.strokeStyle = scr ? C.v : INK;
      ctx.fillStyle = scr ? C.v : INK;
      ctx.lineWidth = 3;
      arrow(ctx, ox, oy, ox + dx * len, oy + dy * len, 13);
      if (!q) text(ctx, `v = ${formatNumber(e.v, 2)} m·s⁻¹`, ox, oy - 26, "center", 15, scr ? C.v : INK, "700");
    }
  }

  if (run.stopped && run.t > 0) text(ctx, mu > 0 ? "At rest: friction holds the cart" : "At rest", APP_W / 2, 30, "center", 17, scr ? C.wnc : INK, "700");
  else if (run.stopped) text(ctx, mu > 0 ? "Friction is enough to hold the cart here" : "On the flat, the cart stays put", APP_W / 2, 30, "center", 17, scr ? C.wnc : INK, "700");
  if (scr && look.handles) text(ctx, "Drag a point to reshape the track, or drag the cart to where it's let go", 30, APP_H - 22, "left", 13, C.dim);
}

// ---------- the energy graphs ----------

export interface GraphData {
  kind: GraphKind;
  p: TrackParams;
  track: Track;
  run: Run;
}

const nameOf = (kind: GraphKind) => (kind === "bars" ? "Energy bars" : kind === "position" ? "Energy–position" : "Energy–time");
export { nameOf as graphName };

export function drawGraph(ctx: CanvasRenderingContext2D, d: GraphData, look: Look & { values: boolean }, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const g12 = d.p.grade === "g12";
  const e = energiesOf(d.run, d.p, d.track);
  const top0 = Math.max(d.run.E0, d.p.mass * G * Math.max(...d.p.heights), 1);
  const yScale = niceScale(0, top0 * 1.08, true, small ? 4 : 6);
  const left = small ? 60 : 90;
  const right = W - (small ? 30 : 50);
  const top = small ? 34 : 46;
  const bottom = H - (small ? 48 : 60);
  const col = (c: string) => (scr ? c : INK);
  const jTick = (v: number) => formatNumber(v, 0);

  if (d.kind === "bars") {
    const bars: Array<[string, number, string, boolean]> = [
      ["E_p", e.ep, C.ep, false],
      ["E_k", e.ek, C.ek, q],
      ["E_m", e.em, C.em, q],
    ];
    if (g12) bars.push(["|W_{nc}|", -e.wnc, C.wnc, q]);
    const f = frame(left, right, top, bottom, { min: 0, max: bars.length, step: 1 }, yScale);
    drawAxes(ctx, f, { xLabel: "", yLabel: "Energy (J)", values: look.values, screen: scr, xTick: () => "", yTick: jTick });
    // The mechanical energy it was let go with.
    ctx.strokeStyle = col(C.em);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 5]);
    line(ctx, left, f.Y(d.run.E0), right, f.Y(d.run.E0));
    ctx.setLineDash([]);
    ctx.setLineDash([7, 5]);
    line(ctx, right - (small ? 190 : 250), top - 22, right - (small ? 166 : 226), top - 22);
    ctx.setLineDash([]);
    richText(ctx, `E_m at the start: ${formatNumber(d.run.E0, 1)} J`, right, top - 22, "right", small ? 12 : 14, col(C.em));
    bars.forEach(([label, v, c, hide], i) => {
      const x = f.X(i + 0.5);
      const bw = Math.min(small ? 46 : 110, ((right - left) / bars.length) * 0.55);
      ctx.fillStyle = scr ? c : i % 2 ? "#ddd" : "#999";
      ctx.fillRect(x - bw / 2, f.Y(v), bw, f.Y(0) - f.Y(v));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x - bw / 2, f.Y(v), bw, f.Y(0) - f.Y(v));
      richText(ctx, label, x, bottom + 18, "center", small ? 14 : 16, INK, "700");
      text(ctx, hide ? "?" : `${formatNumber(v, 1)} J`, x, f.Y(v) - 12, "center", small ? 13 : 15, INK, "700");
    });
    if (g12 && !small) richText(ctx, "E_p + E_k + |W_{nc}| = E_m at the start", left + 10, bottom + 42, "left", 13, scr ? C.dim : INK);
    return;
  }

  if (d.kind === "position") {
    const f = frame(left, right, top, bottom, niceScale(0, LENGTH, true, small ? 5 : 10), yScale);
    drawAxes(ctx, f, { xLabel: "Position, x (m)", yLabel: "Energy (J)", values: look.values, screen: scr, yTick: jTick });
    // Ep along the whole track: the shape of the track, scaled by mg.
    const ep: Array<[number, number]> = [];
    for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) ep.push([x, d.p.mass * G * d.track.y(x)]);
    plot(ctx, f, ep, col(C.ep), 2.4);
    // Em: level with no friction; with friction, falling as the cart goes.
    if (!q) {
      if (frictionOf(d.p) === 0) plot(ctx, f, [[0, d.run.E0], [LENGTH, d.run.E0]], col(C.em), 2.2, [8, 5]);
      else plot(ctx, f, d.run.history.map((s) => [s.x, s.ep + s.ek] as [number, number]), col(C.em), 2.2);
    }
    // At the cart: Ep up to the track's curve, Ek the gap to Em.
    const X = f.X(d.run.x);
    ctx.lineWidth = 6;
    ctx.strokeStyle = col(C.ep);
    line(ctx, X, f.Y(0), X, f.Y(e.ep));
    if (!q) {
      ctx.strokeStyle = col(C.ek);
      line(ctx, X, f.Y(e.ep), X, f.Y(e.em));
      richText(ctx, "E_k", X + 8, (f.Y(e.ep) + f.Y(e.em)) / 2, "left", 15, col(C.ek), "700");
    }
    ctx.fillStyle = scr ? C.now : INK;
    ctx.beginPath();
    ctx.arc(X, f.Y(e.ep), 6, 0, Math.PI * 2);
    ctx.fill();
    legend(ctx, small ? left + 4 : right - 260, top - (small ? 22 : 26), [["E_p", C.ep], ...(q ? [] : ([["E_m", C.em], ["E_k", C.ek]] as Array<[string, string]>))], scr, small);
    return;
  }

  // Against time, from the run's history.
  const h = d.run.history;
  const tMax = Math.max(small ? 5 : 10, Math.ceil(h[h.length - 1].t));
  const f = frame(left, right, top, bottom, niceScale(0, tMax, true, small ? 5 : 10), yScale);
  drawAxes(ctx, f, { xLabel: "Time, t (s)", yLabel: "Energy (J)", values: look.values, screen: scr, yTick: jTick });
  plot(ctx, f, h.map((s) => [s.t, s.ep] as [number, number]), col(C.ep), 2.2);
  if (!q) {
    plot(ctx, f, h.map((s) => [s.t, s.ek] as [number, number]), col(C.ek), 2.2, scr ? [] : [6, 4]);
    plot(ctx, f, h.map((s) => [s.t, s.ep + s.ek] as [number, number]), col(C.em), 2.4, scr ? [] : [2, 3]);
    if (g12) plot(ctx, f, h.map((s) => [s.t, s.lost] as [number, number]), col(C.wnc), 2, [8, 5]);
  }
  const keys: Array<[string, string]> = q ? [["E_p", C.ep]] : [["E_p", C.ep], ["E_k", C.ek], ["E_m", C.em], ...(g12 ? ([["|W_{nc}|", C.wnc]] as Array<[string, string]>) : [])];
  legend(ctx, small ? left + 4 : right - 340, top - (small ? 22 : 26), keys, scr, small);
}

function legend(ctx: CanvasRenderingContext2D, x: number, y: number, keys: Array<[string, string]>, scr: boolean, small: boolean) {
  let xx = x;
  for (const [label, c] of keys) {
    ctx.strokeStyle = scr ? c : INK;
    ctx.lineWidth = 3;
    line(ctx, xx, y, xx + 18, y);
    xx += 24;
    xx += richText(ctx, label, xx, y, "left", small ? 12 : 14, INK, "700") + (small ? 12 : 18);
  }
}
