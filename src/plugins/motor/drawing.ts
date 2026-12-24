// Drawing the DC motor and its graphs.
//
// The motor is drawn the way the AC Generator draws its coil, and the way the
// papers draw a motor: N and S poles, a rectangular coil between them on a
// dashed axis, a split-ring commutator with its two brushes, and the brushes
// wired through a switch and an ammeter to a battery. Beside it, the view along the axis: the
// coil as a line between the poles, its sides marked ⊙ or ⊗ with the current,
// the force on each side, and which way the coil turns; below that, if asked
// for, a hand rule for side P.

import { FONT, arrow, arrowHead, line, text, widest } from "../shared/canvas";
import { formatTick, niceScale, tickValues } from "../scale";
import { formatNumber } from "../numbers";
import {
  MotorParams,
  Sample,
  current,
  fieldSign,
  forceOnP,
  sideCurrent,
  sideForce,
  thetaAt,
  torqueCurve,
  turnedDeg,
  turnsClockwise,
} from "./motor";
import { HandRule } from "./motorStore";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 460;
/** The graph in teacher mode's narrow panel. */
export const SMALL_W = 420;
export const SMALL_H = 330;
/** On a phone: a narrower scene, so that the writing is big enough to read, with the view along the axis under the motor. */
export const SMALL_APP_W = 480;
const SMALL_APP_H = 936;
/** Taller by the hand rule under the key, when it is shown. */
const SMALL_APP_HAND_H = 1231;
export const smallHeight = (look: { hand: boolean; question: boolean }) => (look.hand && !look.question ? SMALL_APP_HAND_H : SMALL_APP_H);
/** In the small scene the view along the axis is this much bigger, with its axis here. */
const SMALL_VIEW = 1.3;
const SMALL_END = { cx: SMALL_APP_W / 2, cy: 720 };

const INK = "#000";
const COLOURS = { current: "#d84315", force: "#1565c0", torque: "#323276", slip: "#90a4ae", now: "#d1ad53", speed: "#2e7d32", amps: "#d84315" };

export interface Look {
  screen: boolean;
  current: boolean;
  forces: boolean;
  hand: boolean;
  rule: HandRule;
  question: boolean;
  /** The time scale: how many times slower than the motor the picture runs. */
  slow: number;
  paused: boolean;
  /** The current the ammeter shows, A: as the readouts show it (they refresh a few times a second). */
  meter: number;
  /** On a phone: drawn in the small scene. */
  small?: boolean;
}

// ---------- the 3D view ----------

const R = 1.15;
const HALF_L = 1.45;
const S3 = 60;
const O3 = { x: 335, y: 196 };
const RING_Z = 2.35;
const RING_LEN = 0.5;
const RING_R = 0.42;

/** Oblique projection: z (towards the viewer, along the axis) runs down and to the left. */
function P3(x: number, y: number, z: number) {
  return { x: O3.x + S3 * (x - 0.55 * z), y: O3.y - S3 * (y - 0.3 * z) };
}

function poly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>, fill: string | null, stroke = true) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) ctx.stroke();
}

/** A label with a white edge round its letters, so that no line of the picture runs into them. */
function halo(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: CanvasTextAlign, size: number) {
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 5;
  ctx.strokeText(s, x, y);
  ctx.restore();
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The box round these points, this much bigger all round. */
function around(pts: Array<{ x: number; y: number }>, gap: number): Box {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { x0: Math.min(...xs) - gap, x1: Math.max(...xs) + gap, y0: Math.min(...ys) - gap, y1: Math.max(...ys) + gap };
}

/** How far a point is from the upright arrow at x, between its two ends. */
const fromArrow = (q: { x: number; y: number }, x: number, a: number, b: number) => Math.hypot(q.x - x, q.y - Math.max(Math.min(a, b), Math.min(Math.max(a, b), q.y)));

/** A magnet pole: a box seen from the front, the top and the right. */
function block(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, look: Look, tint: string) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  const shade = (k: number) => (look.screen ? shadeOf(tint, k) : "#fff");
  poly(ctx, [P3(x1, y0, z1), P3(x1, y0, z0), P3(x1, y1, z0), P3(x1, y1, z1)], shade(0.78));
  poly(ctx, [P3(x0, y1, z1), P3(x1, y1, z1), P3(x1, y1, z0), P3(x0, y1, z0)], shade(1.08));
  poly(ctx, [P3(x0, y0, z1), P3(x1, y0, z1), P3(x1, y1, z1), P3(x0, y1, z1)], shade(0.92));
}

/** A colour lightened (k > 1) or darkened (k < 1). */
function shadeOf(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(k > 1 ? v + (255 - v) * (k - 1) * 2 : v * k))));
  return `rgb(${c.join(",")})`;
}

/** The commutator's two halves round the axis, each beside its own coil side, with gaps between. */
function commutator(ctx: CanvasRenderingContext2D, theta: number, look: Look) {
  const pt = (phi: number, z: number) => P3(RING_R * Math.cos(phi), RING_R * Math.sin(phi), z);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  const gap = 0.24;
  const centre = theta + Math.PI / 2; // the direction of side P from the axis
  const tints = ["#c9a26b", "#e3cfa8"];
  for (const [k, c] of [
    [0, centre],
    [1, centre + Math.PI],
  ] as const) {
    const from = c - Math.PI / 2 + gap / 2;
    const to = c + Math.PI / 2 - gap / 2;
    const arc = (z: number) => Array.from({ length: 25 }, (_, i) => pt(from + ((to - from) * i) / 24, z));
    const front = arc(RING_Z + RING_LEN);
    const back = arc(RING_Z);
    poly(ctx, [...back, ...[...front].reverse()], look.screen ? tints[k] : "#fff");
    ctx.beginPath();
    front.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
}

/** A cell, drawn big: the long line is the positive terminal. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, positiveRight: boolean) {
  const long = positiveRight ? x + 11 : x - 11;
  const short = positiveRight ? x - 11 : x + 11;
  ctx.fillStyle = "#fff";
  ctx.fillRect(x - 18, y - 40, 36, 80);
  ctx.lineWidth = 4;
  line(ctx, long, y - 38, long, y + 38);
  ctx.lineWidth = 9;
  ctx.lineCap = "butt";
  line(ctx, short, y - 19, short, y + 19);
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  text(ctx, "+", long + (positiveRight ? 16 : -16), y - 32, "center", 22, INK, "700");
  text(ctx, "−", short + (positiveRight ? -16 : 16), y - 32, "center", 22, INK, "700");
}

/** The smallest of these, A, that the current can't go past: the ammeter's full scale. */
const RANGES = [1, 2, 5, 10, 20, 30];

/**
 * A centre-zero ammeter on a wire running up and down: the circuit symbol (a
 * circle with A), with a needle that swings over with the current, so the
 * class sees whether one flows, how big it is and which way: to the right for
 * a current up through the meter, to the left for one down through it (the
 * battery reversed).
 */
function ammeter(ctx: CanvasRenderingContext2D, x: number, y: number, up: number, most: number, look: Look) {
  const r = 30;
  const full = RANGES.find((v) => v >= most - 1e-9) ?? RANGES[RANGES.length - 1];
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.stroke();
  // The scale: an arc over the top, with 0 in the middle and full scale either way.
  const pivot = { x, y: y + 10 };
  const a0 = (-150 * Math.PI) / 180;
  const a1 = (-30 * Math.PI) / 180;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, 24, a0, a1);
  ctx.stroke();
  for (let k = 0; k <= 4; k++) {
    const a = a0 + ((a1 - a0) * k) / 4;
    const inner = k === 2 ? 15 : k % 2 ? 20 : 18;
    line(ctx, pivot.x + inner * Math.cos(a), pivot.y + inner * Math.sin(a), pivot.x + 24 * Math.cos(a), pivot.y + 24 * Math.sin(a));
  }
  const a = (a0 + a1) / 2 + ((a1 - a0) / 2) * Math.max(-1, Math.min(1, up / full));
  ctx.strokeStyle = look.screen ? COLOURS.current : INK;
  ctx.lineWidth = 2.2;
  line(ctx, pivot.x, pivot.y, pivot.x + 23 * Math.cos(a), pivot.y + 23 * Math.sin(a));
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, "A", x, y + 20, "center", look.small ? 15 : 13, INK, "700");
}

/** The motor, its circuit and the view along the axis. */
export function drawMotor(ctx: CanvasRenderingContext2D, p: MotorParams, theta: number, omega: number, on: boolean, look: Look) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const i = current(p, theta, omega, on);
  const d = { x: -Math.sin(theta), y: Math.cos(theta) };
  const fs = fieldSign(p);
  const left = fs > 0 ? "N" : "S";
  const right = fs > 0 ? "S" : "N";
  const small = look.small;
  // In the small scene the motor and its circuit stand further left: their labels are inside the circuit, not beside it.
  ctx.save();
  if (small) ctx.translate(-95, 0);

  // The poles, then the axis.
  block(ctx, -2.85, -1.6, -1.3, 1.3, -1.8, 1.8, look, left === "N" ? "#c96a6a" : "#7f9cc9");
  block(ctx, 1.6, 2.85, -1.3, 1.3, -1.8, 1.8, look, right === "N" ? "#c96a6a" : "#7f9cc9");
  // Nearer the outer corners: clear of the arrows of the forces, and under the names of the coil's sides. On a laptop
  // the left-hand one stays higher, clear of the thin lines to the labels.
  const nFace = P3(small ? -2.52 : -2.22, small ? -0.75 : 0, 1.8);
  const sFace = small ? P3(2.52, -0.75, 1.8) : P3(2.6, -1, 1.8);
  text(ctx, left, nFace.x, nFace.y, "center", 30, INK, "700");
  text(ctx, right, sFace.x, sFace.y, "center", 30, INK, "700");
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([7, 6]);
  const a0 = P3(0, 0, -2.8);
  const a1 = P3(0, 0, 3.6);
  line(ctx, a0.x, a0.y, a1.x, a1.y);
  ctx.setLineDash([]);

  // The coil: two sides along the axis, the far end, and the near ends led to the commutator.
  const A = (z: number) => P3(R * d.x, R * d.y, z);
  const B = (z: number) => P3(-R * d.x, -R * d.y, z);
  ctx.strokeStyle = look.screen ? "#3e2723" : INK;
  ctx.lineWidth = 5;
  const lead = 0.16;
  const aLead = P3(lead * d.x, lead * d.y, HALF_L);
  const bLead = P3(-lead * d.x, -lead * d.y, HALF_L);
  ctx.beginPath();
  ctx.moveTo(aLead.x, aLead.y);
  [A(HALF_L), A(-HALF_L), B(-HALF_L), B(HALF_L), bLead].forEach((q) => ctx.lineTo(q.x, q.y));
  ctx.stroke();
  ctx.lineWidth = 2.5;
  const aRing = P3(lead * d.x, lead * d.y, RING_Z + 0.1);
  const bRing = P3(-lead * d.x, -lead * d.y, RING_Z + 0.1);
  line(ctx, aLead.x, aLead.y, aRing.x, aRing.y);
  line(ctx, bLead.x, bLead.y, bRing.x, bRing.y);
  // Side names, beside the far end of each side.
  const pName = P3(R * d.x * 1.25, R * d.y * 1.25, -HALF_L - 0.25);
  const qName = P3(-R * d.x * 1.25, -R * d.y * 1.25, -HALF_L - 0.25);
  const sideNames = () => {
    for (const [name, at] of [["P", pName], ["Q", qName]] as const) {
      if (small) halo(ctx, name, at.x, at.y, "center", 18);
      text(ctx, name, at.x, at.y, "center", small ? 18 : 17, look.screen ? "#3e2723" : INK, "700");
    }
  };
  // In the small scene they are written last, over the wires and arrows.
  if (!small) sideNames();

  // The current along the sides: towards the commutator (+z) on P when sideCurrent is +1.
  const sc = sideCurrent(p, theta, i);
  /** The corners of the current's arrowheads on the coil: no letter's white edge may cover one. */
  const currentHeads: Array<Array<{ x: number; y: number }>> = [];
  if (look.current && sc !== 0) {
    ctx.fillStyle = look.screen ? COLOURS.current : INK;
    for (const [side, forward] of [
      [A, sc > 0],
      [B, sc < 0],
    ] as const) {
      const from = side(forward ? -0.2 : 0.2);
      const to = side(forward ? 0.2 : -0.2);
      const a = Math.atan2(to.y - from.y, to.x - from.x);
      arrowHead(ctx, to.x, to.y, a, 16);
      currentHeads.push([to, ...[0.45, -0.45].map((k) => ({ x: to.x - 16 * (Math.cos(a) + k * Math.sin(a)), y: to.y - 16 * (Math.sin(a) - k * Math.cos(a)) }))]);
    }
  }
  // The forces: straight up or down from the middle of each side.
  const forceNames: Array<{ x: number; y: number; len: number }> = [];
  const fP = forceOnP(p, theta, i);
  if (look.forces && fP !== 0) {
    const len = forceLength(sideForce(p, i));
    ctx.strokeStyle = look.screen ? COLOURS.force : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 3;
    for (const [side, up] of [
      [A, fP > 0],
      [B, fP < 0],
    ] as const) {
      const m = side(0);
      arrow(ctx, m.x, m.y, m.x, m.y + (up ? -len : len), 13);
      // In the small scene they are written last, where they have room.
      if (small) forceNames.push({ x: m.x, y: m.y, len: up ? -len : len });
      else {
        // Beside a downward arrow in front of the right-hand pole: on the left, away from that pole's letter.
        const inside = !up && m.x + 28 > P3(1.6, 0, 1.8).x;
        text(ctx, "F", m.x + (inside ? -14 : 14), m.y + (up ? -len : len) * 0.75, inside ? "right" : "left", 17, ctx.fillStyle as string, "700");
      }
    }
  }

  commutator(ctx, theta, look);

  // The brushes either side of the commutator, wired through the switch to the battery.
  const zc = RING_Z + 0.25;
  const bx = P3(RING_R + 0.12, 0, zc);
  const by = P3(-RING_R - 0.12, 0, zc);
  const wireY = small ? 455 : 420;
  // The switch and the battery along the bottom wire, between the two brushes' leads; the ammeter up the right-hand side.
  const rightX = bx.x + (small ? 130 : 100);
  const leftX = by.x - 70;
  const switchX = leftX + 66;
  const batteryX = rightX - (small ? 56 : 70);
  const meterY = bx.y + (small ? 142 : 112);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx.x, bx.y);
  if (small) {
    // Down from the brush first: clear of the current's arrowheads on the coil, and of the name of a side that stands upright.
    ctx.lineTo(bx.x, bx.y + 28);
    ctx.lineTo(rightX, bx.y + 28);
  } else ctx.lineTo(rightX, bx.y);
  ctx.lineTo(rightX, wireY);
  ctx.lineTo(batteryX + 11, wireY);
  ctx.moveTo(batteryX - 11, wireY);
  ctx.lineTo(switchX + 26, wireY);
  ctx.moveTo(switchX - 26, wireY);
  ctx.lineTo(leftX, wireY);
  ctx.lineTo(leftX, by.y);
  ctx.lineTo(by.x, by.y);
  ctx.stroke();
  for (const c of [bx, by]) {
    ctx.fillStyle = look.screen ? "#455a64" : "#fff";
    ctx.fillRect(c.x - 9, c.y - 9, 18, 18);
    ctx.strokeRect(c.x - 9, c.y - 9, 18, 18);
  }
  // The brush's wire passes behind the head of a current's arrow, not through it.
  if (!small) {
    ctx.fillStyle = look.screen ? COLOURS.current : INK;
    for (const head of currentHeads) {
      const [xs, ys] = [head.map((c) => c.x), head.map((c) => c.y)];
      const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      if (left < bx.x + 10 || left > rightX + 2 || low < bx.y - 2 || (top > bx.y + 2 && right < rightX - 2)) continue;
      ctx.beginPath();
      head.forEach((c, k) => (k ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
      ctx.closePath();
      ctx.fill();
    }
  }
  cell(ctx, batteryX, wireY, !p.reversed);
  // The meter's needle goes right for a current up the right-hand wire, as the battery first drives it.
  ammeter(ctx, rightX, meterY, look.meter * (p.reversed ? -1 : 1), p.voltage / p.resistance, look);
  // The switch: a blade from one contact to the other, open or closed.
  for (const x of [switchX - 26, switchX + 26]) {
    ctx.beginPath();
    ctx.arc(x, wireY, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  if (on) line(ctx, switchX - 22, wireY, switchX + 22, wireY);
  else line(ctx, switchX - 22, wireY, switchX + 18, wireY - 26);
  ctx.lineWidth = 2;
  // Conventional current round the circuit, out of the battery's positive terminal.
  if (look.current && i !== 0) {
    const flow = Math.sign(i) * (p.reversed ? -1 : 1); // +1: out of the right-hand terminal, up to brush X's side
    ctx.fillStyle = look.screen ? COLOURS.current : INK;
    const arrowY = (meterY + 30 + wireY) / 2;
    arrowHead(ctx, rightX, arrowY + (flow > 0 ? -7 : 7), flow > 0 ? -Math.PI / 2 : Math.PI / 2, 13);
    arrowHead(ctx, leftX, (by.y + wireY) / 2 + (flow > 0 ? 10 : -10), flow > 0 ? Math.PI / 2 : -Math.PI / 2, 13);
    text(ctx, "I", rightX + 14, arrowY, "left", 18, look.screen ? COLOURS.current : INK, "700");
  }

  // Labels, each with a thin leader to its part.
  const grey = look.screen ? "#455a64" : INK;
  const size = small ? 16 : 15;
  const leader = (label: string[], from: { x: number; y: number }, at: { x: number; y: number }, align: CanvasTextAlign = "right", to = { x: at.x + (align === "right" ? 4 : -4), y: at.y }) => {
    ctx.strokeStyle = grey;
    ctx.lineWidth = 1;
    line(ctx, to.x, to.y, from.x, from.y);
    label.forEach((l, k) => text(ctx, l, at.x, at.y + (k - (label.length - 1) / 2) * (small ? 19 : 17), align, size, grey));
  };
  const ringFront = P3(-RING_R * 0.7, RING_R * 0.7, RING_Z + RING_LEN);
  if (small) {
    // Inside the circuit, under the arrows of the forces. The places are in the big scene's units.
    const ringUnder = P3(0, -RING_R, RING_Z + RING_LEN);
    leader(["split-ring", "commutator"], ringUnder, { x: 262, y: 404 }, "center", { x: 250, y: 383 });
    leader(["brush"], { x: by.x - 4, y: by.y + 9 }, { x: 191, y: 375 }, "center", { x: 191, y: 363 });
    leader(["brush"], { x: bx.x + 8, y: bx.y + 5 }, { x: 335, y: 375 }, "center", { x: 325, y: 363 });
  } else {
    leader(["split-ring", "commutator"], ringFront, { x: 104, y: ringFront.y + 70 });
    leader(["brush"], { x: by.x - 9, y: by.y + 6 }, { x: 104, y: by.y + 128 });
    // The right-hand brush's label just under it, clear of the pole and the ammeter.
    ctx.strokeStyle = grey;
    ctx.lineWidth = 1;
    line(ctx, bx.x + 6, bx.y + 10, bx.x + 18, bx.y + 48);
    text(ctx, "brush", bx.x + 22, bx.y + 60, "center", 15, grey);
  }
  const under = wireY + (small ? 50 : 60);
  text(ctx, "battery", batteryX, under, "center", size, grey);
  text(ctx, on ? "switch closed" : "switch open", switchX, under, "center", size, grey);
  // The ammeter's reading beside it, unless the class is to say.
  text(ctx, "ammeter", rightX + 40, meterY - (small ? 11 : 9), "left", size, grey);
  text(ctx, look.question ? "? A" : `${formatNumber(Math.abs(look.meter) < 0.005 ? 0 : Math.abs(look.meter), 2)} A`, rightX + 40, meterY + 11, "left", small ? 18 : 17, look.screen ? COLOURS.current : INK, "700");
  ctx.strokeStyle = grey;
  ctx.lineWidth = 1;
  if (small) {
    // Above the coil, with its leader to the upper side near the commutator: there it stays clear of P, Q and F.
    // With the coil nearly flat, the right-hand side: the left one is down by the commutator.
    const up = Math.sign(Math.abs(d.y) > 0.3 ? d.y : d.x) || 1;
    const upper = P3(up * R * d.x, up * R * d.y, 0.9);
    text(ctx, "coil", 270, 46, "center", size, grey);
    line(ctx, 270, 58, upper.x, upper.y);
    sideNames();
    // Each F on the outer side of its arrow, so that it can't be read as the other arrow's, and clear of both arrows,
    // the current's arrowheads, the names, the poles' letters, the commutator and its wire.
    const taken: Box[] = [
      ...[pName, qName].map((q) => around([q], 9)),
      ...[nFace, sFace].map((q) => ({ x0: q.x - 18, x1: q.x + 18, y0: q.y - 17, y1: q.y + 17 })),
      ...currentHeads.map((head) => around(head, 3)),
      ...forceNames.flatMap((f) => {
        const tip = f.y + f.len;
        const neck = tip - Math.sign(f.len) * 13;
        return [around([{ x: f.x - 5.85, y: tip }, { x: f.x + 5.85, y: neck }], 3), around([{ x: f.x, y: f.y }, { x: f.x, y: tip }], 4.5)];
      }),
      { x0: by.x - 9, x1: bx.x + 9, y0: bx.y - 30, y1: bx.y + 36 },
      { x0: bx.x, x1: rightX, y0: bx.y + 26, y1: bx.y + 30 },
    ];
    forceNames.forEach((f, k) => {
      const other = forceNames[1 - k];
      // With one arrow straight above the other, the first's F is on the left and the second's on the right.
      const outer = f.x < other.x - 0.5 || (Math.abs(f.x - other.x) <= 0.5 && k === 0) ? -1 : 1;
      const places = [outer, -outer].flatMap((side) =>
        [9, 15, 22, 30].flatMap((gap) =>
          [0.7, 0.55, 0.85, 0.4, 1, 0.25, 1.15, 0.1, 1.3, -0.05, 1.45, -0.2].map((share) => ({ x: side < 0 ? f.x - gap - 12 : f.x + gap, y: f.y + f.len * share })),
        ),
      );
      const free = places.find(({ x, y }) => {
        const middle = { x: x + 6, y };
        const plain = fromArrow(middle, f.x, f.y, f.y + f.len) + 8 <= fromArrow(middle, other.x, other.y, other.y + other.len);
        return plain && !taken.some((t) => x < t.x1 && x + 12 > t.x0 && y - 7 < t.y1 && y + 7 > t.y0);
      }) ?? places[0];
      taken.push({ x0: free.x - 3, x1: free.x + 15, y0: free.y - 10, y1: free.y + 10 });
      halo(ctx, "F", free.x, free.y, "left", 18);
      text(ctx, "F", free.x, free.y, "left", 18, look.screen ? COLOURS.force : INK, "700");
    });
  } else {
    const coilAt = P3(2.85, 1.3, -1.8);
    text(ctx, "coil", coilAt.x + 6, coilAt.y + 4, "left", 15, grey);
    const coilCorner = P3(R * d.x, R * d.y, -HALF_L);
    line(ctx, coilAt.x + 2, coilAt.y + 6, coilCorner.x, coilCorner.y);
  }
  ctx.restore();
  if (look.screen) {
    const slowed = look.paused ? `Slowed down ${look.slow} times: paused` : `Slowed down ${look.slow} times`;
    if (small) text(ctx, slowed, SMALL_APP_W - 10, 20, "right", 15, grey);
    else text(ctx, slowed, 16, APP_H - 14, "left", 14, grey);
  }

  ctx.save();
  if (small) {
    ctx.translate(SMALL_END.cx, SMALL_END.cy);
    ctx.scale(SMALL_VIEW, SMALL_VIEW);
    ctx.translate(-END.cx, -END.cy);
  }
  drawEndView(ctx, p, theta, omega, i, on, look);
  ctx.restore();
}

/** A force arrow's length in the picture, growing with the force but kept within reason. */
function forceLength(f: number): number {
  return Math.max(24, Math.min(80, 24 + 36 * Math.sqrt(f / 1.5)));
}

const END = { cx: 812, cy: 205, r: 66 };

/** The coil seen along its axis from the commutator end, with the forces and which way it turns. */
function drawEndView(ctx: CanvasRenderingContext2D, p: MotorParams, theta: number, omega: number, i: number, on: boolean, look: Look) {
  const { cx, cy, r } = END;
  const grey = look.screen ? "#455a64" : INK;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#cfd6dd";
  ctx.lineWidth = 1;
  if (look.small) {
    ctx.strokeRect(cx - 182, cy - 154, 364, smallHeight(look) === SMALL_APP_HAND_H ? 540 : 316);
    text(ctx, "Seen along the axis, from the commutator", cx, cy - 137, "center", 15, grey);
  } else {
    ctx.strokeRect(cx - 178, 30, 356, 548);
    text(ctx, "Seen along the axis,", cx, 50, "center", 15, grey);
    text(ctx, "from the commutator", cx, 69, "center", 15, grey);
  }
  const fs = fieldSign(p);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  const pole = (side: -1 | 1) => {
    const inner = cx + side * 118;
    const outer = cx + side * 170;
    ctx.beginPath();
    ctx.moveTo(outer, cy - 92);
    ctx.lineTo(inner + side * 22, cy - 92);
    ctx.quadraticCurveTo(inner - side * 8, cy, inner + side * 22, cy + 92);
    ctx.lineTo(outer, cy + 92);
    ctx.closePath();
    const isN = (side < 0) === fs > 0;
    ctx.fillStyle = look.screen ? (isN ? "#d9a0a0" : "#a9bedd") : "#fff";
    ctx.fill();
    ctx.stroke();
    text(ctx, isN ? "N" : "S", (inner + outer) / 2 + side * 6, cy, "center", 28, INK, "700");
  };
  pole(-1);
  pole(1);
  // The field, from N to S.
  ctx.strokeStyle = look.screen ? "#90a4ae" : "#666";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 1.2;
  for (const dy of [-80, -40, 40, 80]) {
    ctx.setLineDash([6, 6]);
    line(ctx, cx - 104, cy + dy, cx + 104, cy + dy);
    ctx.setLineDash([]);
    arrowHead(ctx, cx + fs * 108, cy + dy, fs > 0 ? 0 : Math.PI, 9);
  }

  // The coil: a line through the axis; side P at d, side Q opposite.
  const d = { x: -Math.sin(theta), y: Math.cos(theta) };
  const a = { x: cx + d.x * r, y: cy - d.y * r };
  const b = { x: cx - d.x * r, y: cy + d.y * r };
  ctx.strokeStyle = look.screen ? "#3e2723" : INK;
  ctx.lineWidth = 5;
  line(ctx, a.x, a.y, b.x, b.y);

  // Which way it turns: a curved arrow round the axis, while it is driven.
  if (on && i !== 0 && Math.abs(Math.sin(theta)) > 1e-6) {
    const cw = turnsClockwise(p, omega, i);
    ctx.strokeStyle = look.screen ? "#6d4c41" : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    const rr = 26;
    const a0 = -Math.PI * 0.85;
    const a1 = -Math.PI * 0.15;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, a0, a1);
    ctx.stroke();
    const end = cw ? a1 : a0;
    const tip = { x: cx + Math.cos(end) * rr, y: cy + Math.sin(end) * rr };
    arrowHead(ctx, tip.x, tip.y, end + (cw ? Math.PI / 2 : -Math.PI / 2), 10);
  }

  const sc = sideCurrent(p, theta, i);
  const fP = forceOnP(p, theta, i);
  const mark = (c: { x: number; y: number }, out: number, name: string, up: number) => {
    if (look.forces && up !== 0) {
      // Shorter than in the 3D view, so the arrows stay clear of the title above and the key below.
      const len = 16 + (24 * (forceLength(sideForce(p, i)) - 24)) / 56;
      ctx.strokeStyle = look.screen ? COLOURS.force : INK;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 3;
      const y2 = c.y + (up > 0 ? -len - 14 : len + 14);
      arrow(ctx, c.x, c.y + (up > 0 ? -14 : 14), c.x, y2, 12);
      const colour = ctx.fillStyle as string;
      // In the small scene nearer the arrow's start: two arrows that point at each other leave the turning arrow clear.
      const fy = look.small ? c.y - Math.sign(up) * (18 + len * 0.35) : (c.y + y2) / 2;
      // And on the arrow's outer side, as the side's name is: clear of the turning arrow's head.
      const out = look.small && c.x < cx;
      if (look.small) halo(ctx, "F", c.x + (out ? -12 : 12), fy, out ? "right" : "left", 16);
      text(ctx, "F", c.x + (out ? -12 : 12), fy, out ? "right" : "left", 16, colour, "700");
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 13, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.stroke();
    if (look.current && out > 0) {
      ctx.fillStyle = look.screen ? COLOURS.current : INK;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (look.current && out < 0) {
      ctx.strokeStyle = look.screen ? COLOURS.current : INK;
      line(ctx, c.x - 7, c.y - 7, c.x + 7, c.y + 7);
      line(ctx, c.x - 7, c.y + 7, c.x + 7, c.y - 7);
    }
    const off = c.x < cx ? -24 : 24;
    if (look.small) halo(ctx, name, c.x + off, c.y + 2, "center", 16);
    text(ctx, name, c.x + off, c.y + 2, "center", 16, look.screen ? "#3e2723" : INK, "700");
  };
  mark(a, sc, "P", fP);
  mark(b, -sc, "Q", -fP);

  // The key, under the view: the current's marks, then the forces and the field lines.
  const ky = cy + 132;
  let row = ky;
  if (look.current) {
    text(ctx, "⊙ current out of the page   ⊗ into it", cx, row, "center", 13, grey);
    row += 19;
  }
  ctx.font = `400 13px ${FONT}`;
  const forceKey = look.forces ? "F: force on the side      " : "";
  const fieldKey = "magnetic field";
  const sample = 30;
  const w = ctx.measureText(forceKey).width + sample + 6 + ctx.measureText(fieldKey).width;
  let x = cx - w / 2;
  if (forceKey) {
    text(ctx, forceKey, x, row, "left", 13, grey);
    x += ctx.measureText(forceKey).width;
  }
  ctx.strokeStyle = look.screen ? "#90a4ae" : "#666";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 4]);
  line(ctx, x, row, x + sample - 6, row);
  ctx.setLineDash([]);
  arrowHead(ctx, x + sample, row, 0, 8);
  ctx.font = `400 13px ${FONT}`;
  text(ctx, fieldKey, x + sample + 6, row, "left", 13, grey);
  if (look.hand && !look.question) drawHand(ctx, p, sc, fP, { ...look, on }, { x: cx, y: look.small ? cy + 278 : 470 });
}

/**
 * A hand rule for side P, drawn as three labelled arrows from one point: the
 * field along x, the current out of or into the page (drawn sloping, as the
 * 3D view draws the axis), and the force up or down. Fleming's left-hand rule
 * names the fingers; the right-hand (flat hand) rule has the fingers along the
 * field, the thumb along the current and the palm pushing with the force.
 */
function drawHand(ctx: CanvasRenderingContext2D, p: MotorParams, sc: number, fP: number, look: Look & { on: boolean }, o: { x: number; y: number }) {
  const grey = look.screen ? "#455a64" : INK;
  const fs = fieldSign(p);
  const title = look.rule === "fleming" ? "Fleming's left-hand rule (side P)" : "Right-hand rule (side P)";
  text(ctx, title, o.x, o.y - 96, "center", 15, look.screen ? "#263238" : INK, "700");
  if (sc === 0 || p.field === 0) {
    const why = p.field === 0 ? "No magnetic field, so no force." : look.on && p.voltage === 0 ? "The battery gives 0 V: no current, no force." : look.on ? "No current now, so no force." : "Switch on: no current, no force.";
    text(ctx, why, o.x, o.y, "center", 14, grey);
    return;
  }
  // With the field to the left its label ends further from the frame.
  const ox = o.x - (fs > 0 ? 20 : 8);
  const oy = o.y + 10;
  const field = { x: fs * 78, y: 0 };
  const cur = sc > 0 ? { x: -44, y: 36 } : { x: 44, y: -36 };
  // The hand, behind the arrows: a flat hand (fingers along the field, thumb
  // along the current) for the right-hand rule; a fist for Fleming's.
  ctx.save();
  ctx.fillStyle = look.screen ? "#ffe0b2" : "#fff";
  ctx.strokeStyle = look.screen ? "#bf8f5f" : INK;
  ctx.lineWidth = 1.5;
  const blob = (draw: () => void) => {
    ctx.beginPath();
    draw();
    ctx.fill();
    ctx.stroke();
  };
  if (look.rule === "right") {
    const thumbA = Math.atan2(cur.y, cur.x);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(thumbA);
    blob(() => ctx.roundRect(8, -6, 38, 12, 6));
    ctx.restore();
    [36, 42, 40, 32].forEach((len, k) => {
      const y = oy - 17 + k * 11.3;
      const x0 = ox + fs * 16;
      blob(() => ctx.roundRect(Math.min(x0, x0 + fs * len), y - 4.5, len, 9, 4.5));
    });
    blob(() => ctx.roundRect(ox - 22, oy - 22, 44, 44, 12));
  } else {
    blob(() => ctx.ellipse(ox, oy, 24, 21, 0, 0, Math.PI * 2));
  }
  ctx.restore();
  const force = { x: 0, y: fP > 0 ? -70 : 70 };
  const draw = (v: { x: number; y: number }, colour: string, label: string[], lx: number, ly: number, align: CanvasTextAlign) => {
    ctx.strokeStyle = look.screen ? colour : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 4;
    arrow(ctx, ox, oy, ox + v.x, oy + v.y, 13);
    label.forEach((l, k) => text(ctx, l, ox + v.x + lx, oy + v.y + ly + k * 16, align, 13, look.screen ? colour : INK, k === 0 ? "700" : "400"));
  };
  const fieldAlign: CanvasTextAlign = fs > 0 ? "left" : "right";
  const fdx = fs > 0 ? 8 : -8;
  if (look.rule === "fleming") {
    draw(field, "#607d8b", ["First finger:", "field"], fdx, -4, fieldAlign);
    draw(cur, COLOURS.current, ["Second finger:", sc > 0 ? "current (out)" : "current (in)"], cur.x < 0 ? -6 : 6, cur.y < 0 ? -16 : 8, cur.x < 0 ? "right" : "left");
    // On a phone, on the arrow's other side where the current's label stands up to the right.
    const aside = look.small && fP > 0 && cur.y < 0;
    draw(force, COLOURS.force, ["Thumb: force", "(motion)"], aside ? -8 : 8, fP > 0 ? -4 : 0, aside ? "right" : "left");
  } else {
    draw(field, "#607d8b", ["Fingers:", "field"], fdx, -4, fieldAlign);
    draw(cur, COLOURS.current, ["Thumb:", sc > 0 ? "current (out)" : "current (in)"], cur.x < 0 ? -6 : 6, cur.y < 0 ? -16 : 8, cur.x < 0 ? "right" : "left");
    draw(force, COLOURS.force, ["Palm pushes:", "force"], 8, fP > 0 ? -4 : 0, "left");
  }
}

// ---------- the graphs ----------

export interface GraphData {
  kind: "torque" | "speed" | "current";
  params: MotorParams;
  theta: number;
  omega: number;
  on: boolean;
  samples: Sample[];
  /** Real time now, s. */
  t: number;
}

/** How much real time the time graphs show, s. */
export const WINDOW = 0.2;

export function drawGraph(ctx: CanvasRenderingContext2D, g: GraphData, look: Look & { values: boolean }, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  let left = small ? 64 : 96;
  const right = W - (small ? 16 : 30);
  const top = small ? 26 : 40;
  // The torque graph has a key under its axis label.
  const bottom = H - (g.kind === "torque" ? (small ? 74 : 84) : small ? 56 : 64);
  const ink = look.screen ? "#263238" : INK;
  const fsz = small ? 15 : 15;

  let xs: { min: number; max: number; step: number };
  let ys: { min: number; max: number; step: number };
  let xLabel: string;
  let yLabel: string;
  const series: Array<{ pts: Array<[number, number]>; colour: string; dash: boolean; label: string }> = [];
  let dot: [number, number] | null = null;
  let note = "";

  if (g.kind === "torque") {
    xs = { min: 0, max: 360, step: small ? 90 : 45 };
    xLabel = "angle turned (°)";
    yLabel = "torque (N·m)";
    const split: Array<[number, number]> = [];
    const slip: Array<[number, number]> = [];
    for (let a = 0; a <= 360; a += 2) {
      const i = current(g.params, thetaAt(a), g.omega, g.on);
      const c = torqueCurve(g.params, a, i);
      split.push([a, c.split]);
      slip.push([a, c.slip]);
    }
    // At least ±0,01 N·m, so a motor switched off (no torque) still has a sensible axis.
    const most = Math.max(0.01, ...split.map((p) => Math.abs(p[1])), ...slip.map((p) => Math.abs(p[1])));
    ys = niceScale(-most, most, true, small ? 4 : 6);
    series.push({ pts: slip, colour: COLOURS.slip, dash: true, label: "with slip rings" });
    series.push({ pts: split, colour: COLOURS.torque, dash: false, label: "with the split ring" });
    const a = turnedDeg(g.theta);
    const i = current(g.params, g.theta, g.omega, g.on);
    dot = [a, torqueCurve(g.params, a, i).split];
    if (!g.on) note = "Close the switch: no current, no torque.";
  } else {
    const t0 = Math.max(0, g.t - WINDOW);
    xs = niceScale(t0, t0 + WINDOW, false, small ? 4 : 8);
    xs = { ...xs, min: t0, max: t0 + WINDOW };
    xLabel = "time (s)";
    const pts: Array<[number, number]> = g.samples.filter((s) => s.t >= t0).map((s) => [s.t, g.kind === "speed" ? s.rpm : s.current]);
    yLabel = g.kind === "speed" ? "speed (rpm)" : "current (A)";
    const vals = pts.map((p) => p[1]);
    const lo = Math.min(0, ...vals);
    const hi = Math.max(g.kind === "speed" ? 100 : 0.5, ...vals);
    ys = niceScale(lo, hi, true, small ? 4 : 6);
    series.push({ pts, colour: g.kind === "speed" ? COLOURS.speed : COLOURS.amps, dash: false, label: "" });
    if (pts.length) dot = pts[pts.length - 1];
    if (!pts.length) note = "Close the switch to start the motor.";
  }

  // On the small graph, long numbers (3 000 rpm) need more room beside the axis title.
  if (small && look.values) left = Math.max(left, 36 + widest(ctx, tickValues(ys).map((v) => formatTick(v, ys.step)), 13));

  const X = (v: number) => left + ((v - xs.min) / (xs.max - xs.min)) * (right - left);
  const Y = (v: number) => bottom - ((v - ys.min) / (ys.max - ys.min)) * (bottom - top);

  // Grid, axes and numbers.
  ctx.lineWidth = 1;
  for (const v of tickValues(ys)) {
    ctx.strokeStyle = look.screen ? "#e7e8ed" : "#ccc";
    line(ctx, left, Y(v), right, Y(v));
    if (look.values) text(ctx, formatTick(v, ys.step), left - 8, Y(v), "right", small ? 13 : 14, ink);
  }
  const xTicks = g.kind === "torque" ? [0, 90, 180, 270, 360].concat(small ? [] : [45, 135, 225, 315]) : tickValues(niceScale(xs.min, xs.max, false, small ? 4 : 8)).filter((v) => v >= xs.min - 1e-9 && v <= xs.max + 1e-9);
  for (const v of xTicks) {
    ctx.strokeStyle = look.screen ? "#eef0f3" : "#ddd";
    line(ctx, X(v), top, X(v), bottom);
    if (look.values) text(ctx, g.kind === "torque" ? `${v}` : formatTick(v, niceScale(xs.min, xs.max, false, small ? 4 : 8).step), X(v), bottom + 16, "center", small ? 13 : 14, ink);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  line(ctx, left, top - 6, left, bottom);
  line(ctx, left, Y(Math.max(ys.min, Math.min(ys.max, 0))), right, Y(Math.max(ys.min, Math.min(ys.max, 0))));
  text(ctx, xLabel, (left + right) / 2, bottom + (small ? 36 : 40), "center", fsz, ink);
  ctx.save();
  ctx.translate(small ? 16 : 26, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, yLabel, 0, 0, "center", fsz, ink);
  ctx.restore();

  // Where the coil's plane is perpendicular to the field: no torque there, and the split ring swaps over.
  if (g.kind === "torque" && !look.question) {
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = look.screen ? "#b0bec5" : "#888";
    ctx.lineWidth = 1.4;
    for (const v of [90, 270]) line(ctx, X(v), top, X(v), bottom);
    ctx.restore();
    if (!small) {
      text(ctx, "plane ⊥ field", X(90), top - 12, "center", 13, look.screen ? "#607d8b" : INK);
      text(ctx, "plane ⊥ field", X(270), top - 12, "center", 13, look.screen ? "#607d8b" : INK);
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top - 2, right - left, bottom - top + 4);
  ctx.clip();
  for (const s of series) {
    if (s.pts.length < 2) continue;
    ctx.strokeStyle = look.screen ? s.colour : s.dash ? "#777" : INK;
    ctx.lineWidth = s.dash ? 2 : 3;
    ctx.setLineDash(s.dash ? [8, 6] : []);
    ctx.beginPath();
    s.pts.forEach(([x, y], k) => (k ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (dot && look.screen) {
    ctx.fillStyle = COLOURS.now;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(X(dot[0]), Y(dot[1]), small ? 7 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // A key for the torque graph's two lines.
  if (g.kind === "torque") {
    const ky = H - (small ? 10 : 14);
    const kx = small ? left : (left + right) / 2 - 190;
    const items = series.map((s) => s).reverse();
    let x = kx;
    for (const s of items) {
      ctx.strokeStyle = look.screen ? s.colour : s.dash ? "#777" : INK;
      ctx.lineWidth = s.dash ? 2 : 3;
      ctx.setLineDash(s.dash ? [8, 6] : []);
      line(ctx, x, ky, x + 26, ky);
      ctx.setLineDash([]);
      text(ctx, s.label, x + 32, ky, "left", small ? 13 : 14, ink);
      x += small ? 170 : 210;
    }
  }
  if (note) text(ctx, note, (left + right) / 2, (top + bottom) / 2 - 20, "center", small ? 14 : 16, look.screen ? "#607d8b" : INK);
}
