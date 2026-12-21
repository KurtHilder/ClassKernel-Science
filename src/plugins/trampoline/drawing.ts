// Drawing the trampoline and its graphs.
//
// The scene is a side view: a trampoline on its legs, the mat dipping under
// whoever is on it, the child (feet at their height above the mat) holding
// the teddy out in front — above the head or at the chest — and a ruler of
// heights above the mat on the left. Velocity arrows beside each, to scale.
//
// The graphs are position, velocity and acceleration against time for both,
// on one time axis: the child's time on the mat shaded, the moment of letting
// go dashed. Before the teddy is let go the window scrolls with the run;
// afterwards it shows the last bounce before and everything after.

import { niceScale, tickValues } from "../scale";
import { formatFixed } from "../numbers";
import { FONT, INK, arrow, arrowHead, line, text } from "../shared/canvas";
import { Frame, drawAxes, frame, plot } from "../shared/graph";
import {
  G,
  Plan,
  SceneState,
  TEDDY_HEIGHT,
  TRAMPOLINE_HEIGHT,
  TrampParams,
  breakpoints,
  childContacts,
  highestTeddy,
  stateAt,
} from "./trampoline";
import { n2 } from "./memo";

export const SCENE_W = 400;
export const SCENE_H = 720;
export const GRAPH_W = 600;
export const GRAPH_H = 720;

const COL = { child: "#1e88e5", teddy: "#ef6c00", mat: "#37474f", band: "rgba(84,110,122,0.12)", release: "#6a1b9a" };
const GREY = "#455a64";
const SHIRT = "#d1ad53";
const SHORTS = "#323276";
const SKIN = "#f2c9a0";
const FUR = "#a1724e";
const BELLY = "#d9b38c";

export interface SceneLook {
  screen: boolean;
  /** Hide the numbers that answer the question once the teddy is let go. */
  question: boolean;
  /** +1 if up is positive, −1 if down. */
  sign: number;
}

/** Metres to the picture: the scale and where the mat and the ground are. */
function layout(p: TrampParams, pl: Plan) {
  const below = Math.max(TRAMPOLINE_HEIGHT, pl.cycle.maxSqueeze + 0.08);
  const above = highestTeddy(p) + TEDDY_HEIGHT + 0.15;
  const groundY = SCENE_H - 24;
  const k = Math.min(165, (groundY - 64) / (above + below));
  const matY = groundY - below * k;
  const childX = 168;
  const teddyX = childX + (p.hold === "head" ? 0.4 : 0.3) * k;
  return { k, matY, groundY, below, childX, teddyX, Y: (m: number) => matY - m * k };
}

/** The mat's surface at x: dipping in a V to each body pressing on it, from the springs at its edges. */
function matProfile(x: number, left: number, right: number, dips: Array<{ x: number; depth: number; half: number }>) {
  let y = 0;
  for (const d of dips) {
    if (d.depth <= 0) continue;
    const dist = Math.abs(x - d.x);
    if (dist <= d.half) y = Math.max(y, d.depth);
    else {
      const edge = x < d.x ? d.x - left : right - d.x;
      y = Math.max(y, d.depth * Math.max(0, 1 - (dist - d.half) / Math.max(1, edge - d.half)));
    }
  }
  return y;
}

function zigzag(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, coils: number, amp: number) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  const n = coils * 2;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const s = i % 2 ? amp : -amp;
    ctx.lineTo(x1 + (x2 - x1) * f + nx * s, y1 + (y2 - y1) * f + ny * s);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function teddy(ctx: CanvasRenderingContext2D, x: number, base: number, k: number, look: SceneLook) {
  const m = (v: number) => v * k;
  const fill = (c: string) => (ctx.fillStyle = look.screen ? c : "#fff");
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  const blob = (cx: number, cy: number, rx: number, ry: number, colour: string) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    fill(colour);
    ctx.fill();
    ctx.stroke();
  };
  // Legs, arms, body, belly, ears, head, muzzle.
  blob(x - m(0.05), base - m(0.035), m(0.04), m(0.035), FUR);
  blob(x + m(0.05), base - m(0.035), m(0.04), m(0.035), FUR);
  blob(x - m(0.095), base - m(0.15), m(0.03), m(0.055), FUR);
  blob(x + m(0.095), base - m(0.15), m(0.03), m(0.055), FUR);
  blob(x, base - m(0.13), m(0.085), m(0.105), FUR);
  blob(x, base - m(0.12), m(0.05), m(0.06), BELLY);
  blob(x - m(0.055), base - m(0.325), m(0.028), m(0.028), FUR);
  blob(x + m(0.055), base - m(0.325), m(0.028), m(0.028), FUR);
  blob(x, base - m(0.27), m(0.075), m(0.068), FUR);
  blob(x + m(0.015), base - m(0.25), m(0.033), m(0.025), BELLY);
  ctx.fillStyle = INK;
  for (const ex of [-0.028, 0.035]) {
    ctx.beginPath();
    ctx.arc(x + m(ex), base - m(0.29), Math.max(1.2, m(0.009)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x + m(0.022), base - m(0.255), Math.max(1.2, m(0.011)), 0, Math.PI * 2);
  ctx.fill();
}

/** The child facing right, feet at (x, feet); the arms reach to `hands` (null: hanging down). */
function child(ctx: CanvasRenderingContext2D, x: number, feet: number, k: number, hands: [number, number], look: SceneLook) {
  const m = (v: number) => v * k;
  const Y = (h: number) => feet - m(h);
  const fill = (c: string) => (ctx.fillStyle = look.screen ? c : "#fff");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Legs.
  for (const dx of [-0.045, 0.045]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = m(0.075) + 2;
    line(ctx, x + m(dx), Y(0.03), x + m(dx * 0.6), Y(0.5));
    ctx.strokeStyle = look.screen ? SKIN : "#fff";
    ctx.lineWidth = m(0.075);
    line(ctx, x + m(dx), Y(0.03), x + m(dx * 0.6), Y(0.5));
    // Shoes.
    ctx.beginPath();
    ctx.ellipse(x + m(dx) + m(0.03), Y(0.02), m(0.06), m(0.028), 0, 0, Math.PI * 2);
    fill("#263238");
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Shorts and shirt.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x - m(0.12), Y(0.66), m(0.24), m(0.2), m(0.03));
  fill(SHORTS);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x - m(0.13), Y(1.06), m(0.26), m(0.46), m(0.06));
  fill(SHIRT);
  ctx.fill();
  ctx.stroke();
  // Head, hair, eye.
  ctx.beginPath();
  ctx.arc(x + m(0.01), Y(1.18), m(0.11), 0, Math.PI * 2);
  fill(SKIN);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + m(0.01), Y(1.18), m(0.11), Math.PI * 0.95, Math.PI * 1.85);
  ctx.lineWidth = m(0.035);
  ctx.strokeStyle = look.screen ? "#5d4037" : INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x + m(0.07), Y(1.19), Math.max(1.3, m(0.012)), 0, Math.PI * 2);
  ctx.fill();
  // The near arm: shoulder, elbow, hand.
  const sx = x + m(0.03);
  const sy = Y(1.0);
  const [hx, hy] = hands;
  const ex = (sx + hx) / 2 + m(0.03);
  const ey = (sy + hy) / 2 + m(0.06);
  for (const [w, c] of [
    [m(0.06) + 2, INK],
    [m(0.06), look.screen ? SKIN : "#fff"],
  ] as Array<[number, string]>) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.lineTo(hx, hy);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

/** A vertical velocity arrow to scale, with its speed. */
function velocity(ctx: CanvasRenderingContext2D, x: number, y: number, v: number, vmax: number, colour: string, label: string, side: "left" | "right", look: SceneLook) {
  const len = (Math.abs(v) / vmax) * 120;
  ctx.strokeStyle = look.screen ? colour : INK;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 3;
  if (len > 3) arrow(ctx, x, y, x, y - Math.sign(v) * len, 12);
  else {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  haloText(ctx, label, x + (side === "left" ? -4 : 4), velocityLabelY(y, v, vmax), side === "left" ? "right" : "left", 14, look.screen ? colour : INK);
}

/** Bold words with a thin white edge, so a dashed line behind them doesn't run through them. */
function haloText(ctx: CanvasRenderingContext2D, words: string, x: number, y: number, align: CanvasTextAlign, size: number, colour: string) {
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.setLineDash([]);
  ctx.strokeText(words, x, y);
  ctx.restore();
  text(ctx, words, x, y, align, size, colour, "700");
}

/** Where a velocity arrow's label goes: past the arrow's tip, or just above its dot when at rest. */
function velocityLabelY(y: number, v: number, vmax: number): number {
  const len = (Math.abs(v) / vmax) * 120;
  const ly = len > 3 ? y - Math.sign(v) * (len + 14) : y - 14;
  return Math.max(56, Math.min(SCENE_H - 40, ly));
}

interface LabelBox { x0: number; x1: number; y: number }

/**
 * Where the label of a dashed line at `lineY` goes: just above the line, or
 * just under it when that keeps it clear of the labels already there (a
 * label is about 14 high); if neither is clear, just clear of the label in
 * the way, on the side nearer the line.
 */
function lineLabelY(lineY: number, x0: number, x1: number, taken: LabelBox[]): number {
  const near = taken.filter((b) => x0 < b.x1 && b.x0 < x1);
  const clear = (y: number) => near.every((b) => Math.abs(y - b.y) >= 15);
  for (const y of [lineY - 10, lineY + 12]) if (clear(y)) return y;
  const nudged = near
    .flatMap((b) => [b.y - 15, b.y + 15])
    .filter((y) => clear(y) && Math.abs(y - lineY) <= 24)
    .sort((a, b) => Math.abs(a - lineY) - Math.abs(b - lineY));
  return nudged[0] ?? lineY - 10;
}

/** The trampoline, the child and the teddy at this moment, with the heights and the velocities. */
export function drawScene(ctx: CanvasRenderingContext2D, p: TrampParams, pl: Plan, s: SceneState, look: SceneLook) {
  const L = layout(p, pl);
  const { k, matY, groundY, Y, childX, teddyX } = L;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";

  // Ground.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  line(ctx, 8, groundY, SCENE_W - 8, groundY);
  ctx.lineWidth = 1;
  for (let x = 14; x <= SCENE_W - 8; x += 16) line(ctx, x, groundY, x - 10, groundY + 12);

  // Ruler: heights above the mat.
  const rx = 34;
  ctx.strokeStyle = look.screen ? GREY : INK;
  ctx.lineWidth = 1.2;
  const top = (s.teddy.held ? highestTeddy(p) : Math.max(highestTeddy(p), s.teddy.y)) + 0.1;
  line(ctx, rx, Y(-L.below + 0.05), rx, Y(top));
  const step = top + L.below > 3.2 ? 0.5 : 0.25;
  for (let h = Math.ceil((-L.below + 0.05) / step) * step; h <= top + 1e-9; h += step) {
    const major = Math.abs(h / 0.5 - Math.round(h / 0.5)) < 1e-6;
    line(ctx, rx - (major ? 7 : 4), Y(h), rx, Y(h));
    if (major) text(ctx, formatFixed(h, 1).replace(/^-/, "−"), rx - 10, Y(h), "right", 12, look.screen ? GREY : INK);
  }
  text(ctx, "height above", rx - 22, 34, "left", 11, look.screen ? GREY : INK, "700");
  text(ctx, "the mat (m)", rx - 22, 47, "left", 11, look.screen ? GREY : INK, "700");
  ctx.setLineDash([3, 4]);
  line(ctx, rx, matY, 56, matY);
  ctx.setLineDash([]);

  // The frame: legs and rails.
  const railL = 62;
  const railR = SCENE_W - 34;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.fillStyle = look.screen ? "#90a4ae" : "#fff";
  for (const lx of [railL + 22, railR - 22]) {
    ctx.beginPath();
    ctx.rect(lx - 4, matY + 4, 8, groundY - matY - 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.rect(railL, matY - 3, 12, 9);
  ctx.rect(railR - 12, matY - 3, 12, 9);
  ctx.fill();
  ctx.stroke();

  // The mat, dipping under the child and the teddy, held to the rails by springs.
  const matL = railL + 34;
  const matR = railR - 34;
  const dips = [
    { x: childX, depth: s.child.squash * k, half: 0.09 * k },
    { x: teddyX, depth: (s.teddy.held ? 0 : s.teddy.squash) * k, half: 0.07 * k },
  ];
  ctx.strokeStyle = look.screen ? GREY : INK;
  ctx.lineWidth = 1.5;
  zigzag(ctx, railL + 12, matY + 1, matL, matY + matProfile(matL, matL, matR, dips) * 0.05, 4, 4);
  zigzag(ctx, railR - 12, matY + 1, matR, matY + matProfile(matR, matL, matR, dips) * 0.05, 4, 4);
  ctx.strokeStyle = look.screen ? COL.mat : INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = matL; x <= matR; x += 2) {
    const y = matY + matProfile(x, matL, matR, dips);
    if (x === matL) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // The child's feet and the teddy's base in the picture; the velocity labels' words.
  const feet = Y(s.child.y);
  const ty = Y(s.teddy.y);
  const r = pl.release;
  const released = !s.teddy.held && r;
  const vmax = velocityScale(p, pl);
  const hide = look.question && !!released;
  const label = (v: number) => (hide ? "v = ?" : Math.abs(v) < 0.005 ? "at rest" : `${n2(Math.abs(v))} m·s⁻¹`);
  const teddyArrow = { x: teddyX + 0.22 * k, y: ty - 0.17 * k };

  // Where it was let go, and its highest point since: each label above its line,
  // or under it when the teddy's velocity is written there.
  if (released) {
    ctx.font = `700 14px ${FONT}`;
    const tx = teddyArrow.x + 4;
    const taken: LabelBox[] = [{ x0: tx, x1: tx + ctx.measureText(label(s.teddy.v)).width, y: velocityLabelY(teddyArrow.y, s.teddy.v, vmax) }];
    const lineLabel = (words: string, lineY: number, colour: string) => {
      ctx.font = `700 12px ${FONT}`;
      const x1 = SCENE_W - 10;
      const x0 = x1 - ctx.measureText(words).width;
      const y = lineLabelY(lineY, x0, x1, taken);
      taken.push({ x0, x1, y });
      haloText(ctx, words, x1, y, "right", 12, colour);
    };
    ctx.strokeStyle = look.screen ? COL.release : INK;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 5]);
    line(ctx, teddyX - 30, Y(r.y), SCENE_W - 8, Y(r.y));
    ctx.setLineDash([]);
    lineLabel("let go", Y(r.y), look.screen ? COL.release : INK);
    const peak = pl.teddy?.peaks[0];
    if (peak && s.t >= peak.t && (peak.y - r.y) * k > 16) {
      ctx.strokeStyle = look.screen ? COL.teddy : INK;
      ctx.setLineDash([2, 4]);
      line(ctx, teddyX - 30, Y(peak.y), SCENE_W - 8, Y(peak.y));
      ctx.setLineDash([]);
      lineLabel(look.question ? "highest" : `highest: ${n2(peak.y)} m`, Y(peak.y), look.screen ? COL.teddy : INK);
    }
  }

  // The child, then the teddy in front.
  // Hands: on the teddy while it is held. Once it is let go the arm swings down to the child's side, over a
  // fifth of a second, so the class sees the hands are empty.
  const handsAt = (base: number): [number, number] => [teddyX - 0.075 * k, base - 0.16 * k];
  const atSide: [number, number] = [childX + 0.19 * k, feet - 0.6 * k];
  const letGo = (): [number, number] => {
    const from = handsAt(feet - pl.hold * k);
    const u = r ? Math.min(1, Math.max(0, (s.t - r.t) / 0.2)) : 1;
    const e = u * u * (3 - 2 * u);
    return [from[0] + (atSide[0] - from[0]) * e, from[1] + (atSide[1] - from[1]) * e];
  };
  const hands: [number, number] = s.teddy.held ? handsAt(ty) : letGo();
  child(ctx, childX, feet, k, hands, look);
  teddy(ctx, teddyX, ty, k, look);
  // The near hand on top, so the teddy is held, not floating.
  if (s.teddy.held) {
    ctx.fillStyle = look.screen ? SKIN : "#fff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(hands[0], hands[1], 0.035 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Velocity arrows, to the same scale for both.
  velocity(ctx, childX - 0.32 * k, feet - 0.75 * k, s.child.v, vmax, COL.child, label(s.child.v), "left", look);
  velocity(ctx, teddyArrow.x, teddyArrow.y, s.teddy.v, vmax, COL.teddy, label(s.teddy.v), "right", look);

  // The time, what is happening, and the sign convention.
  const what = s.teddy.held
    ? "Holding the teddy"
    : s.teddy.atRest
      ? "The teddy lies still"
      : s.teddy.onMat
        ? "The teddy lands on the mat"
        : r && s.t - r.t < 0.25
          ? "Let go!"
          : "The teddy in free fall";
  // To the millisecond, so a step of 1 ms shows.
  text(ctx, `t = ${formatFixed(s.t, 3)} s`, 14, 14, "left", 15, look.screen ? GREY : INK, "700");
  text(ctx, what, SCENE_W / 2 + 10, 14, "center", 15, look.screen ? (s.teddy.held ? GREY : COL.release) : INK, "700");
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  const ax = SCENE_W - 20;
  if (look.sign > 0) arrow(ctx, ax, 52, ax, 8, 9);
  else arrow(ctx, ax, 8, ax, 52, 9);
  text(ctx, "+", ax - 12, 30, "center", 18, INK, "700");
}

/** The fastest anything moves, m·s⁻¹: the teddy let go from its highest, or the child in the middle of the mat. */
export function velocityScale(p: TrampParams, pl: Plan): number {
  const c = pl.cycle;
  return Math.max(c.v0, c.amp * c.omega, Math.sqrt(2 * G * highestTeddy(p)));
}

// ---------- the graphs ----------

export interface GraphLook {
  screen: boolean;
  values: boolean;
  sign: number;
  show: { x: boolean; v: boolean; a: boolean };
}

/** The graphs' size in drawing units: GRAPH_W × GRAPH_H when saved; on screen, the shape of their box. */
export interface GraphSize {
  w: number;
  h: number;
}

/**
 * The stretch of time the graphs show. Waiting for the button, it scrolls
 * with the run; once the teddy is let go, it starts a bounce before and runs
 * to when the teddy lies still.
 */
export function graphWindow(pl: Plan, now: number): [number, number] {
  const T = pl.cycle.period;
  const span = Math.max(4, 2.5 * T);
  if (!pl.release) return now <= 0.7 * span ? [0, span] : [now - 0.7 * span, now + 0.3 * span];
  const r = pl.release.t;
  const lead = Math.min(r, Math.max(1.2 * T, 1.5));
  const w0 = r - lead;
  return [w0, w0 + Math.max(span, pl.tEnd - w0)];
}

/** Draw a line on a graph, clipped to its frame (the teddy's push from the mat can go off the scale). */
function plotClipped(ctx: CanvasRenderingContext2D, f: Frame, pts: Array<[number, number]>, colour: string, width: number, dash: number[] = []) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.left, f.top - 1, f.right - f.left, f.bottom - f.top + 2);
  ctx.clip();
  plot(ctx, f, pts, colour, width, dash);
  ctx.restore();
}

export function drawGraphs(ctx: CanvasRenderingContext2D, p: TrampParams, pl: Plan, now: number, look: GraphLook, size: GraphSize = { w: GRAPH_W, h: GRAPH_H }) {
  const { w: W, h: H } = size;
  const sg = look.sign;
  const [w0, w1] = graphWindow(pl, now);
  const xs = niceScale(w0, w1, w0 <= 0, 7);
  const c = pl.cycle;
  const colour = (k: "child" | "teddy") => (look.screen ? COL[k] : k === "child" ? "#999" : INK);

  // Samples: evenly through the window, and either side of every landing, take-off and letting go.
  const from = Math.max(0, xs.min);
  const until = Math.min(now, xs.max);
  const ts: number[] = [];
  for (let i = 0; i <= 600; i++) ts.push(from + ((until - from) * i) / 600);
  for (const b of breakpoints(pl, from, until)) ts.push(b - 1e-7, b + 1e-7);
  const times = ts.filter((t) => t >= from && t <= until).sort((a, b) => a - b);
  const states = times.map((t) => stateAt(p, pl, t));

  const panels: Array<{ key: "x" | "v" | "a"; label: string }> = [];
  if (look.show.x) panels.push({ key: "x", label: "position (m)" });
  if (look.show.v) panels.push({ key: "v", label: "v (m·s⁻¹)" });
  if (look.show.a) panels.push({ key: "a", label: "a (m·s⁻²)" });
  if (!panels.length) {
    text(ctx, "Tick a graph under Display to draw it here.", W / 2, H / 2, "center", 16, look.screen ? GREY : INK);
    return;
  }

  // The key, along the top: onto a second row when the graphs are narrow (a phone).
  ctx.font = `400 13px ${FONT}`;
  const items: Array<{ width: number; draw: (x: number, y: number) => void }> = [];
  const keyLine = (k: "child" | "teddy", label: string) =>
    items.push({
      width: 32 + ctx.measureText(label).width,
      draw: (x, y) => {
        ctx.strokeStyle = colour(k);
        ctx.lineWidth = k === "child" ? 5 : 2.4;
        line(ctx, x, y, x + 26, y);
        text(ctx, label, x + 32, y, "left", 13, INK);
      },
    });
  keyLine("child", "child");
  keyLine("teddy", "teddy");
  if (p.mat === "springy")
    items.push({
      width: 28 + ctx.measureText("child on the mat").width,
      draw: (x, y) => {
        ctx.fillStyle = look.screen ? COL.band : "rgba(0,0,0,0.08)";
        ctx.fillRect(x, y - 7, 22, 14);
        text(ctx, "child on the mat", x + 28, y, "left", 13, INK);
      },
    });
  if (pl.release)
    items.push({
      width: 11 + ctx.measureText("let go").width,
      draw: (x, y) => {
        ctx.strokeStyle = look.screen ? COL.release : INK;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        line(ctx, x + 4, y - 7, x + 4, y + 7);
        ctx.setLineDash([]);
        text(ctx, "let go", x + 11, y, "left", 13, INK);
      },
    });
  const keyLeft = W >= 520 ? 70 : 14;
  let kx = keyLeft;
  let ky = 16;
  for (const item of items) {
    if (kx > keyLeft && kx + item.width > W - 10) {
      kx = keyLeft;
      ky += 22;
    }
    item.draw(kx, ky);
    kx += item.width + 22;
  }

  const vm = velocityScale(p, pl) * 1.08;
  const ranges: Record<"x" | "v" | "a", [number, number]> = {
    x: [-Math.max(c.maxSqueeze, 0.3), highestTeddy(p)],
    v: [-vm, vm],
    a: p.mat === "springy" ? [-G * 1.15, c.maxAccel * 1.08] : [-G * 1.4, G * 1.4],
  };
  const topY = ky + 18;
  const panelH = (H - topY) / panels.length;
  const contacts = childContacts(c, from, until);
  let offScale = 0;

  panels.forEach((panel, i) => {
    const [lo, hi] = ranges[panel.key];
    const ys = niceScale(Math.min(sg * lo, sg * hi), Math.max(sg * lo, sg * hi), true, panels.length === 3 ? 4 : 6);
    const f = frame(70, W - 40, topY + i * panelH + 30, topY + (i + 1) * panelH - 34, xs, ys);
    // The child on the mat, shaded.
    if (p.mat === "springy") {
      ctx.fillStyle = look.screen ? COL.band : "rgba(0,0,0,0.08)";
      for (const [a, b] of contacts) {
        const x0 = f.X(Math.max(a, xs.min));
        const x1 = f.X(Math.min(b, until));
        if (x1 > x0) ctx.fillRect(x0, f.top, x1 - x0, f.bottom - f.top);
      }
    }
    drawAxes(ctx, f, { xLabel: "t (s)", yLabel: panel.label, values: look.values, screen: look.screen });
    if (pl.release && pl.release.t >= xs.min && pl.release.t <= until) {
      ctx.strokeStyle = look.screen ? COL.release : INK;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      line(ctx, f.X(pl.release.t), f.top, f.X(pl.release.t), f.bottom);
      ctx.setLineDash([]);
    }
    const pick = (st: SceneState["child"]) => sg * (panel.key === "x" ? st.y : panel.key === "v" ? st.v : st.a);
    plotClipped(ctx, f, times.map((t, j) => [t, pick(states[j].child)]), colour("child"), 5);
    plotClipped(ctx, f, times.map((t, j) => [t, pick(states[j].teddy)]), colour("teddy"), 2.4);
    // On screen, where each line has got to: the moment shown in the picture.
    if (look.screen && states.length && now >= xs.min && now <= xs.max) {
      const last = states[states.length - 1];
      for (const k of ["child", "teddy"] as const) {
        const y = pick(last[k]);
        if (y < f.y.min || y > f.y.max) continue;
        ctx.fillStyle = colour(k);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(f.X(until), f.Y(y), k === "child" ? 5 : 4, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (panel.key === "a") {
      // Off the scale: the teddy's short, hard push from the mat.
      for (const st of states) offScale = Math.max(offScale, Math.abs(st.teddy.a) > Math.max(Math.abs(lo), Math.abs(hi)) ? Math.abs(st.teddy.a) : 0);
      if (offScale > 0) {
        const how = look.values ? ` (up to ${formatFixed(offScale, 0)} m·s⁻²)` : "";
        // Shorter where the graphs are narrow, clear of the axis's label.
        ctx.font = `700 12px ${FONT}`;
        const room = f.right - f.left - 80;
        const long = `the teddy's push from the mat goes off the scale${how}`;
        const note = ctx.measureText(long).width <= room ? long : `the teddy's push: off the scale${how}`;
        text(ctx, note, f.right, f.top - 12, "right", 12, look.screen ? COL.teddy : INK, "700");
      }
      // On the instant mat a bounce is an infinite acceleration for no time: an arrow.
      if (p.mat === "instant") {
        const spike = (t: number, k: "child" | "teddy") => {
          if (t < xs.min || t > until) return;
          ctx.strokeStyle = colour(k);
          ctx.fillStyle = colour(k);
          ctx.lineWidth = k === "child" ? 3 : 2;
          const y0 = f.Y(-sg * G);
          const yEnd = sg > 0 ? f.top + 2 : f.bottom - 2;
          line(ctx, f.X(t), y0, f.X(t), yEnd + (sg > 0 ? 8 : -8));
          arrowHead(ctx, f.X(t), yEnd, sg > 0 ? -Math.PI / 2 : Math.PI / 2, 9);
        };
        for (const [a] of contacts) spike(a, "child");
        if (pl.teddy) for (const l of pl.teddy.landings) if (l.speedOut > 0) spike(l.t, "teddy");
        text(ctx, "arrows: the instant bounces", f.right, f.top - 12, "right", 12, look.screen ? GREY : INK);
      }
      // g, where the lines are flat (in the air, whichever way they move): like a tick label, left of
      // the axis, in place of a number on the axis too close to it to read (on a short graph).
      if (look.values) {
        const zx = f.x.min <= 0 && f.x.max >= 0 ? f.X(0) : f.left;
        const gy = f.Y(-sg * G);
        ctx.fillStyle = "#fff";
        for (const v of tickValues(f.y)) if (v !== 0 && Math.abs(f.Y(v) - gy) < 14) ctx.fillRect(zx - 44, f.Y(v) - 8, 40, 16);
        ctx.fillRect(zx - 40, gy - 7, 36, 14);
        text(ctx, `${sg > 0 ? "−" : ""}9,8`, zx - 8, gy, "right", 13, look.screen ? COL.release : INK, "700");
      }
    }
  });
  ctx.font = `400 12px ${FONT}`;
}
