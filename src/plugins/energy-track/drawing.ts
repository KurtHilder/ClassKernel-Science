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
/** The track on a phone: a narrower, taller scene, in which the same writing comes out twice as big. */
export const SMALL_APP_W = 440;
export const SMALL_APP_H = 402;

/**
 * A scene's size, where its track stands, and how big its cart is. `px` is the scene units a metre, both ways, so the
 * track's slopes are true; `lift` is how far the cart's body is off the track.
 */
const BIG = { w: APP_W, h: APP_H, px: 82, x0: 90, ground: 540, cart: { w: 64, h: 28, lift: 14, wheel: 8, axle: 19 } };
// On a phone the margins leave the cart, leaning out at either end, clear of the heights' numbers.
const SMALL = { w: SMALL_APP_W, h: SMALL_APP_H, px: 33, x0: 68, ground: 298, cart: { w: 48, h: 22, lift: 10, wheel: 6, axle: 14 } };
const sceneOf = (small?: boolean) => (small ? SMALL : BIG);
export const sx = (x: number, small?: boolean) => sceneOf(small).x0 + x * sceneOf(small).px;
export const sy = (h: number, small?: boolean) => sceneOf(small).ground - h * sceneOf(small).px;
/** Metres along and up from a scene point. */
export const fromScene = (x: number, y: number, small?: boolean) => {
  const { x0, ground, px } = sceneOf(small);
  return { x: (x - x0) / px, h: (ground - y) / px };
};

export const C = { ep: "#1e88e5", ek: "#e53935", em: "#323276", wnc: "#8d6e63", track: "#455a64", cart: "#323276", v: "#2e7d32", dim: "#5f6b76", now: "#d1ad53" };

export interface Look {
  screen: boolean;
  question: boolean;
  arrows: boolean;
  /** The points' handles, when they can be dragged. */
  handles: boolean;
  /** The handle being dragged or hovered. */
  active: number | null;
  /** On a phone: drawn in the small scene. */
  small?: boolean;
}

/** The point whose handle is at a scene position (the nearest within `reach`), or null. */
export function handleAt(heights: number[], x: number, y: number, small?: boolean, reach = 22): number | null {
  let best: number | null = null;
  let bestD = reach;
  heights.forEach((h, i) => {
    const d = Math.hypot(sx(pointX(i), small) - x, sy(h, small) - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** How far a finger may be from a point on a phone, pixels on the screen. */
const FINGER = 22;

/** The reach of a point's handle in scene units, for a small picture this many pixels wide. */
export const fingerReach = (width: number) => (FINGER * SMALL_APP_W) / width;

/**
 * What a press at a scene position takes hold of: one of the points (when they can be dragged), the cart, or nothing.
 * `width` is the picture's on the screen, pixels.
 */
export function grabAt(heights: number[], cart: { x: number; h: number }, x: number, y: number, points: boolean, small: boolean, width: number): { kind: "point"; i: number } | { kind: "cart" } | null {
  const reach = small ? fingerReach(width) : 22;
  const i = points ? handleAt(heights, x, y, small, reach) : null;
  const { lift, h } = sceneOf(small).cart;
  const toCart = Math.hypot(x - sx(cart.x, small), y - (sy(cart.h, small) - lift - h / 2 + (small ? 0 : 2)));
  const onCart = toCart < (small ? reach : 44);
  // On a phone the reaches are wide enough to overlap: the nearer one is taken.
  if (i !== null && !(small && onCart && toCart < Math.hypot(x - sx(pointX(i), small), y - sy(heights[i], small)))) return { kind: "point", i };
  return onCart ? { kind: "cart" } : null;
}

export function drawScene(ctx: CanvasRenderingContext2D, p: TrackParams, track: Track, run: Run, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const e = energiesOf(run, p, track);
  const small = look.small;
  const { w: sceneW, h: sceneH, x0, ground: GROUND, cart } = sceneOf(small);
  const X = (x: number) => sx(x, small);
  const Y = (h: number) => sy(h, small);

  if (scr) {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, "#e8f1fa");
    sky.addColorStop(1, "#ffffff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, sceneW, GROUND);
    ctx.fillStyle = "#eceee6";
    ctx.fillRect(0, GROUND, sceneW, sceneH - GROUND);
  }

  // The height scale, and the ground as the zero of Ep.
  ctx.strokeStyle = scr ? "#c9d1d9" : "#999";
  ctx.lineWidth = 1;
  for (let h = 1; h <= MAX_H; h++) {
    ctx.setLineDash([3, 6]);
    line(ctx, x0 - 10, Y(h), X(LENGTH) + 10, Y(h));
    ctx.setLineDash([]);
    if (small) text(ctx, `${h} m`, 4, Y(h), "left", 14, scr ? C.dim : INK);
    else text(ctx, `${h} m`, x0 - 18, Y(h), "right", 13, scr ? C.dim : INK);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  line(ctx, small ? 4 : 20, GROUND, sceneW - (small ? 4 : 20), GROUND);
  richText(ctx, "ground: h = 0, E_p = 0", sceneW - (small ? 10 : 24), GROUND + (small ? 54 : 44), "right", small ? 14 : 13, scr ? C.dim : INK);
  for (let x = 0; x <= LENGTH; x += 1) {
    line(ctx, X(x), GROUND, X(x), GROUND + 6);
    // Lower on a phone, under a cart that stands steeply at an end on the ground.
    if (x % 2 === 0) text(ctx, `${x} m`, X(x), GROUND + (small ? 32 : 20), "center", small ? 14 : 12, scr ? C.dim : INK);
  }

  // The track, filled underneath, with buffers at its ends.
  ctx.beginPath();
  ctx.moveTo(X(0), GROUND);
  for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) ctx.lineTo(X(x), Y(track.y(x)));
  ctx.lineTo(X(LENGTH), GROUND);
  ctx.closePath();
  ctx.fillStyle = scr ? "#dde3e9" : "#f2f2f2";
  ctx.fill();
  ctx.beginPath();
  for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) (x ? ctx.lineTo(X(x), Y(track.y(x))) : ctx.moveTo(X(x), Y(track.y(x))));
  ctx.strokeStyle = scr ? C.track : INK;
  ctx.lineWidth = scr && !small ? 6 : 4;
  ctx.lineJoin = "round";
  ctx.stroke();
  for (const x of [0, LENGTH]) {
    const y = Y(track.y(x));
    const [bw, bh] = small ? [8, 24] : [10, 34];
    ctx.fillStyle = scr ? "#78909c" : INK;
    ctx.fillRect(X(x) + (x ? 0 : -bw), y - bh, bw, bh);
  }
  const mu = frictionOf(p);
  // In the right-hand corner, or on a laptop in the left-hand one while the cart is up in the right-hand one.
  const cornered = !small && e.h > 4.6 && X(run.x) > sceneW - 300;
  text(ctx, mu > 0 ? `friction: μ = ${formatNumber(mu, 2)}` : "no friction", cornered ? 24 : sceneW - (small ? 10 : 24), small ? 18 : cornered ? 24 : 30, cornered ? "left" : "right", 15, scr ? C.dim : INK, "700");

  // Where it's let go.
  const rx = X(p.release);
  const ry = Y(track.y(p.release));
  ctx.fillStyle = scr ? C.now : INK;
  ctx.beginPath();
  ctx.moveTo(rx, ry - 4);
  ctx.lineTo(rx - 8, ry - 18);
  ctx.lineTo(rx + 8, ry - 18);
  ctx.closePath();
  ctx.fill();

  // The points, for dragging the track into shape.
  const handles = () => {
    if (!look.handles) return;
    p.heights.forEach((h, i) => {
      ctx.beginPath();
      ctx.arc(X(pointX(i)), Y(h), look.active === i ? (small ? 12 : 11) : 8, 0, Math.PI * 2);
      ctx.fillStyle = look.active === i ? C.now : "#fff";
      ctx.fill();
      ctx.strokeStyle = C.cart;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
  };
  if (!small) handles();

  // The cart, tilted with the track.
  const cx = X(run.x);
  const cy = Y(e.h);
  const ang = Math.atan(-track.slope(run.x));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  const { w: W, h: H, lift, wheel, axle } = cart;
  ctx.fillStyle = scr ? C.cart : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-W / 2, -H - lift, W, H, 6);
  ctx.fill();
  ctx.stroke();
  text(ctx, `${formatNumber(p.mass, 1)} kg`, 0, -H / 2 - lift, "center", 14, scr ? "#fff" : INK, "700");
  for (const wx of [-axle, axle]) {
    ctx.beginPath();
    ctx.arc(wx, -wheel, wheel, 0, Math.PI * 2);
    ctx.fillStyle = scr ? "#37474f" : "#fff";
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  // Over the cart on a phone, where the cart is big enough to hide a point.
  if (small) handles();

  if (look.arrows) {
    // The height, from the ground to the track under the cart.
    ctx.strokeStyle = scr ? C.ep : INK;
    ctx.fillStyle = scr ? C.ep : INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    line(ctx, cx, GROUND, cx, cy + 2);
    ctx.setLineDash([]);
    // The two numbers don't ride with the cart, where they would cross the track: they stand still, in the
    // colours of the dashed line and the arrow: in a corner on a phone, and on the ground on a laptop, where a cart 6 m
    // up would reach the corner.
    const height = `h = ${formatFixed(e.h, 2)} m`;
    if (small) text(ctx, height, 10, 18, "left", 15, scr ? C.ep : INK, "700");
    else text(ctx, height, 560, GROUND + 44, "left", 15, scr ? C.ep : INK, "700");
    const speed = `v = ${formatNumber(e.v, 2)} m·s⁻¹`;
    if (e.v > 0.05 && !q) text(ctx, speed, small ? 10 : 660, small ? 40 : GROUND + 44, "left", 15, scr ? C.v : INK, "700");
    // The velocity, along the track.
    if (e.v > 0.05) {
      const len = small ? Math.min(75, 8 + e.v * 6) : Math.min(150, 16 + e.v * 12);
      const dx = Math.cos(ang) * run.dir;
      const dy = Math.sin(ang) * run.dir;
      // Straight above the cart, on the track's open side.
      let off = small ? 42 : 58;
      const highest = cy - Math.cos(ang) * off + Math.min(0, dy * len);
      // Too high up for that on a laptop: lower, in front of the cart, or behind it where there is no room in front.
      const beside = !small && highest < 14;
      if (beside) off = 24;
      let ox = cx + Math.sin(ang) * off;
      let oy = cy - Math.cos(ang) * off;
      // An arrow that would reach the heights' numbers, the ground's or past the edge slides along the track: it
      // keeps its length, its direction and its distance from the cart.
      const ends = (from: number, step: number) => [Math.min(from, from + step), Math.max(from, from + step)];
      const [left, right] = ends(ox, dx * len);
      const low = ends(oy, dy * len)[1];
      const least = small ? 32 : 78;
      const up = low > GROUND - 4 ? (GROUND - 4 - low) / dy : 0;
      const across = right > sceneW - 6 ? (sceneW - 6 - right) / dx : left < least ? (least - left) / dx : 0;
      const along = Math.abs(up) > Math.abs(across) ? up : across;
      if (beside) {
        const start = cart.w / 2 + 10;
        const fits = (from: number) => [from, from + len].every((d) => ox + dx * d > least && ox + dx * d < sceneW - 6 && oy + dy * d > 14 && oy + dy * d < GROUND - 4);
        const from = fits(start) ? start : -start - len;
        ox += dx * from;
        oy += dy * from;
      } else {
        ox += dx * along;
        oy += dy * along;
      }
      ctx.strokeStyle = scr ? C.v : INK;
      ctx.fillStyle = scr ? C.v : INK;
      ctx.lineWidth = 3;
      arrow(ctx, ox, oy, ox + dx * len, oy + dy * len, small ? 10 : 13);
    }
  }

  const rest = !run.stopped ? null : run.t > 0 ? (mu > 0 ? "At rest: friction holds the cart" : "At rest") : mu > 0 ? "Friction is enough to hold the cart here" : "On the flat, the cart stays put";
  // On a phone it takes the speed's row: a cart at rest has no speed to write there.
  if (rest) text(ctx, rest, sceneW / 2, small ? 40 : 30, "center", small ? 15 : 17, scr ? C.wnc : INK, "700");
  if (scr && look.handles) {
    if (!small) text(ctx, "Drag a point to reshape the track, or drag the cart to where it's let go", 30, APP_H - 22, "left", 13, C.dim);
    else {
      text(ctx, "Drag a point to reshape the track, or drag", 10, GROUND + 76, "left", 14, C.dim);
      text(ctx, "the cart to where it's let go.", 10, GROUND + 94, "left", 14, C.dim);
    }
  }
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
  // On a phone the keys are bigger, so their subscripts can be read.
  const keySize = look.small ? 14 : small ? 12 : 14;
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
    // The mechanical energy it was let go with: an answer, like the hidden bars' heights.
    if (!q) {
      ctx.strokeStyle = col(C.em);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      line(ctx, left, f.Y(d.run.E0), right, f.Y(d.run.E0));
      ctx.setLineDash([]);
      ctx.setLineDash([7, 5]);
      line(ctx, right - (small ? 190 : 250), top - 22, right - (small ? 166 : 226), top - 22);
      ctx.setLineDash([]);
      richText(ctx, `E_m at the start: ${formatNumber(d.run.E0, 1)} J`, right, top - 22, "right", keySize, col(C.em));
    }
    bars.forEach(([label, v, c, hide], i) => {
      const x = f.X(i + 0.5);
      const bw = Math.min(small ? 46 : 110, ((right - left) / bars.length) * 0.55);
      if (hide) {
        richText(ctx, label, x, bottom + 18, "center", small ? 14 : 16, INK, "700");
        text(ctx, "?", x, f.Y(0) - 12, "center", small ? 13 : 15, INK, "700");
        return;
      }
      ctx.fillStyle = scr ? c : i % 2 ? "#ddd" : "#999";
      ctx.fillRect(x - bw / 2, f.Y(v), bw, f.Y(0) - f.Y(v));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x - bw / 2, f.Y(v), bw, f.Y(0) - f.Y(v));
      richText(ctx, label, x, bottom + 18, "center", small ? 14 : 16, INK, "700");
      // A number the dashed line would cross stands just above the line.
      const above = f.Y(v) - 12;
      const crossed = !q && Math.abs(above - f.Y(d.run.E0)) < (look.small ? 9 : 10);
      text(ctx, `${formatNumber(v, 1)} J`, x, crossed ? f.Y(d.run.E0) - 10 : above, "center", small ? 13 : 15, INK, "700");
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
    legend(ctx, small ? left + 4 : right - 260, top - (small ? 22 : 26), [["E_p", C.ep], ...(q ? [] : ([["E_m", C.em], ["E_k", C.ek]] as Array<[string, string]>))], scr, keySize);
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
  legend(ctx, small ? left + 4 : right - 340, top - (small ? 22 : 26), keys, scr, keySize);
}

function legend(ctx: CanvasRenderingContext2D, x: number, y: number, keys: Array<[string, string]>, scr: boolean, size: number) {
  let xx = x;
  for (const [label, c] of keys) {
    ctx.strokeStyle = scr ? c : INK;
    ctx.lineWidth = 3;
    line(ctx, xx, y, xx + 18, y);
    xx += 24;
    xx += richText(ctx, label, xx, y, "left", size, INK, "700") + (size < 14 ? 12 : 18);
  }
}
