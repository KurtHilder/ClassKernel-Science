// Refraction and TIR's pictures: a boundary between two media, the
// semicircular block on its protractor, an optical fibre and a prism, each
// with its graph. Drawn in scene units, so the same code paints the screen
// and the 300 dpi PNG.

import { formatFixed, formatNumber } from "../numbers";
import { FONT, INK, arrowHead, line, richText, subscriptRuns, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import {
  BlockReading,
  COLOURS,
  Pt,
  blockAngles,
  blockGradient,
  criticalAngle,
  deviation,
  fibreOf,
  mediumById,
  prismIndex,
  reflectance,
  snell,
  traceThrough,
} from "./optics";
import type { RefractionOptions, RefractionParams } from "./refractionStore";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 400;
export const SMALL_W = 420;
export const SMALL_H = 330;
/** On a phone each picture has a narrower, taller scene of its own, so that its writing is big enough to read. */
export const SMALL_APP_W = 450;
export const SMALL_APP_H = { flat: 570, block: 562, fibre: 700, prism: 432 } as const;
/** The graph on a phone: narrower than teacher mode's on a laptop. */
export const SMALL_GRAPH_W = 390;
export const SMALL_GRAPH_H = 320;

export interface Look {
  screen: boolean;
  question: boolean;
  /** On a phone: drawn in the small scene (the graph: in its small box). */
  small?: boolean;
}

const C = { ray: "#e53935", normal: "#78909c", dim: "#5f6b76", arc: "#8a6d1f", now: "#d1ad53", fit: "#2e7d32", point: "#323276", tir: "#6a1b9a" };
const TINT: Record<string, string> = { air: "#ffffff", water: "#d7ecfb", perspex: "#e4f3f1", glass: "#dcefe9", diamond: "#ebe5f7" };

const rad = (d: number) => (d * Math.PI) / 180;
const a1 = (x: number) => `${formatNumber(x, 1)}°`;

/** A ray from a to b, with an arrowhead halfway showing which way the light goes. */
function ray(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, look: Look, alpha = 1, colour = C.ray, width = 3.4) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = look.screen ? colour : INK;
  ctx.fillStyle = look.screen ? colour : INK;
  ctx.lineWidth = look.screen ? width : Math.max(1.6, width * 0.7);
  if (!look.screen && alpha < 0.6) ctx.setLineDash([8, 6]);
  line(ctx, a[0], a[1], b[0], b[1]);
  ctx.setLineDash([]);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L > 40) arrowHead(ctx, (a[0] + b[0]) / 2 + ((b[0] - a[0]) / L) * 8, (a[1] + b[1]) / 2 + ((b[1] - a[1]) / L) * 8, Math.atan2(b[1] - a[1], b[0] - a[0]), 13);
  ctx.restore();
}

function dashed(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, look: Look, colour = C.normal) {
  ctx.strokeStyle = look.screen ? colour : INK;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 6]);
  line(ctx, a[0], a[1], b[0], b[1]);
  ctx.setLineDash([]);
}

/** An arc at c between two directions (angles in canvas radians), labelled. */
function arc(ctx: CanvasRenderingContext2D, c: Pt, from: number, to: number, r: number, label: string, look: Look, colour = C.arc, clearRay = true) {
  ctx.strokeStyle = look.screen ? colour : INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c[0], c[1], r, Math.min(from, to), Math.max(from, to));
  ctx.stroke();
  // On a phone the angle's name goes where besideArc says, its value where it stands still.
  if (look.small) return;
  // The label beside the arc, on its side of the normal, so it never straddles the normal.
  const mid = (from + to) / 2;
  const cx = Math.cos(mid);
  const side = Math.abs(cx) < 0.05 ? "center" : cx > 0 ? "left" : "right";
  let x = c[0] + cx * (r + 12) + (side === "left" ? 6 : side === "right" ? -6 : 0);
  let y = c[1] + Math.sin(mid) * (r + 16) + 6;
  // With a vertical normal, the edge further from it is the ray: keep the label clear of it too.
  const e = Math.abs(Math.cos(from)) > Math.abs(Math.cos(to)) ? from : to;
  // A ray far from the normal has its ray box beside the arc: the label goes down by the boundary instead.
  if (clearRay && Math.abs(Math.sin(e)) < 0.8) y = c[1] + Math.sign(Math.sin(mid)) * 20 + 6;
  if (clearRay && Math.abs(Math.sin(e)) > 0.15) {
    const xr = c[0] + ((y - 6 - c[1]) * Math.cos(e)) / Math.sin(e);
    if (side === "left") x = Math.max(x, xr + 12);
    else if (side === "right") x = Math.min(x, xr - 12);
  }
  richText(ctx, label, x, y, side, 17, look.screen ? colour : INK, "700");
}

/** A ray box (a lamp with a slit) at p, pointing along angle a. */
function rayBox(ctx: CanvasRenderingContext2D, p: Pt, a: number, look: Look) {
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(a);
  ctx.fillStyle = look.screen ? "#37474f" : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const long = look.small ? 38 : 58;
  ctx.roundRect(-long, -14, long, 28, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ---------- on a phone: the angles' names move with their arcs, and nothing else does ----------

/**
 * The middle of an angle's name (w and h: half its width and height): between the normal and the ray, just outside the
 * arc of radius r at c, or further out where the two are closer together. Where that would be further than `most`, the
 * name goes beside the ray instead, `along` it from c, outside the angle. So it moves with the ray, and jumps only from
 * the one place to the other. Directions are in canvas radians; `beam` is half the width of what is on the ray: its
 * arrowhead, or a ray box.
 */
export function besideArc(c: Pt, normal: number, ray: number, r: number, w: number, h: number, most: number, { beam = 7, along = r } = {}): Pt {
  /** How far the name's middle stays from a line in this direction. */
  const off = (a: number) => w * Math.abs(Math.sin(a)) + h * Math.abs(Math.cos(a)) + 5;
  const mid = (normal + ray) / 2;
  const out = Math.max(r + 5 + w * Math.abs(Math.cos(mid)) + h * Math.abs(Math.sin(mid)), Math.max(off(normal), off(ray) + beam) / Math.sin(Math.abs(ray - normal) / 2));
  if (out <= most) return [c[0] + out * Math.cos(mid), c[1] + out * Math.sin(mid)];
  const side = Math.sign(ray - normal) * (off(ray) + beam);
  return [c[0] + along * Math.cos(ray) - side * Math.sin(ray), c[1] + along * Math.sin(ray) + side * Math.cos(ray)];
}

/** How wide richText draws these words. */
const widthOf = (ctx: CanvasRenderingContext2D, s: string, size: number, weight: string) =>
  subscriptRuns(s).reduce((w, [t, sub]) => {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    return w + ctx.measureText(t).width;
  }, 0);

/** Words wrapped to a width, one line under the other from y; returns the next line's y. */
function wrapped(ctx: CanvasRenderingContext2D, words: string, x: number, y: number, max: number, size: number, colour: string, weight = "400"): number {
  const lines: string[] = [];
  for (const word of words.split(" ")) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && widthOf(ctx, longer, size, weight) <= max) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  lines.forEach((l, k) => richText(ctx, l, x, y + k * size * 1.3, "left", size, colour, weight));
  return y + lines.length * size * 1.3;
}

export function drawScene(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  if (p.setup === "flat") drawFlat(ctx, p, look);
  else if (p.setup === "block") drawBlock(ctx, p, look);
  else if (p.setup === "fibre") drawFibre(ctx, p, look);
  else drawPrism(ctx, p, look);
}

// ---------- a boundary ----------

/** How far the critical angle's value keeps from the end of its ray where the ray box is there. */
const CLEAR = 26;
export const FLAT_O: Pt = [500, 300];
export const SMALL_FLAT_O: Pt = [225, 300];

function drawFlat(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const m1 = mediumById(p.top);
  const m2 = mediumById(p.bottom);
  const small = look.small;
  const O = small ? SMALL_FLAT_O : FLAT_O;
  const [W, H] = small ? [SMALL_APP_W, SMALL_APP_H.flat] : [APP_W, APP_H];
  ctx.fillStyle = scr ? TINT[m1.id] : "#fff";
  ctx.fillRect(0, 0, W, O[1]);
  ctx.fillStyle = scr ? TINT[m2.id] : "#f0f0f0";
  ctx.fillRect(0, O[1], W, H - O[1]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  line(ctx, 0, O[1], W, O[1]);
  const names = [`${m1.name}, n_1 = ${formatFixed(m1.n, 2)}`, `${m2.name}, n_2 = ${formatFixed(m2.n, 2)}`];
  if (small) names.forEach((s, k) => richText(ctx, s, 12, k ? H - 18 : 24, "left", 17, INK, "700"));
  else names.forEach((s, k) => richText(ctx, s, 24, k ? APP_H - 30 : 34, "left", 18, INK, "700"));

  dashed(ctx, [O[0], small ? 76 : 50], [O[0], small ? O[1] + 185 : APP_H - 50], look);
  // Beside the ray box where that stands on the normal.
  text(ctx, "normal", O[0] + (!small && p.angle < 6 ? 22 : 8), small ? 84 : 60, "left", 14, scr ? C.dim : INK);

  const t1 = p.angle;
  const t2 = snell(m1.n, m2.n, t1);
  const c = criticalAngle(m1.n, m2.n);
  const L = small ? 150 : 270;
  // On a laptop the ray box comes nearer as it is turned upright, so that all of it stays in the picture.
  const box = small ? L : Math.min(L, (O[1] - 6 - 14 * Math.sin(rad(t1))) / Math.max(0.01, Math.cos(rad(t1))) - 58);
  const S: Pt = [O[0] - box * Math.sin(rad(t1)), O[1] - box * Math.cos(rad(t1))];
  // The critical angle's ray, faint, so the class sees how close it is.
  if (c !== null && !q) {
    // On a phone it runs on past the ray box, to its name.
    const out = small ? L + 42 : L;
    dashed(ctx, [O[0] - out * Math.sin(rad(c)), O[1] - out * Math.cos(rad(c))], O, look, C.tir);
    if (small) richText(ctx, "θ_c", O[0] - (out + 18) * Math.sin(rad(c)), O[1] - (out + 18) * Math.cos(rad(c)), "center", 16, C.tir, "700");
    else {
      // At the end of its ray; where the ray box would hide it, further round, on the side the box isn't.
      const [x, y] = [O[0] - (L + 14) * Math.sin(rad(c)), O[1] - (L + 14) * Math.cos(rad(c))];
      const hidden = Math.abs(t1 - c) < 24;
      const past = hidden && t1 >= c;
      richText(ctx, `θ_c = ${a1(c)}`, x + (past ? 1 : -1) * (hidden ? CLEAR : 0), y, past ? "left" : "right", 15, scr ? C.tir : INK, "700");
    }
  }
  rayBox(ctx, S, Math.atan2(O[1] - S[1], O[0] - S[0]), look);
  ray(ctx, S, O, look);
  const R = reflectance(m1.n, m2.n, t1);
  // Nothing reflects where the two media are the same (R is 0 but for the computer's error).
  const reflects = R > 1e-12;
  if (reflects) ray(ctx, O, [O[0] + L * Math.sin(rad(t1)), O[1] - L * Math.cos(rad(t1))], look, Math.max(0.18, R));
  if (t2 !== null) ray(ctx, O, [O[0] + L * Math.sin(rad(t2)), O[1] + L * Math.cos(rad(t2))], look, Math.max(0.25, 1 - R));

  const up = -Math.PI / 2;
  const down = Math.PI / 2;
  if (t1 > 0.5) arc(ctx, O, up - rad(t1), up, 64, `θ_1 = ${a1(t1)}`, look);
  if (t1 > 0.5 && reflects) arc(ctx, O, up, up + rad(t1), 50, "θ_r", look, C.dim);
  if (t2 !== null && t2 > 0.5) arc(ctx, O, down - rad(t2), down, 64, q ? "θ_2 = ?" : `θ_2 = ${a1(t2)}`, look);
  if (small) {
    // The values stand still, each in the row of its medium; the names move with their arcs.
    richText(ctx, `θ_1 = ${a1(t1)}`, 344, 24, "left", 17, C.arc, "700");
    if (t2 !== null) richText(ctx, q ? "θ_2 = ?" : `θ_2 = ${a1(t2)}`, 344, H - 18, "left", 17, C.arc, "700");
    if (t1 > 0.5) {
      const [x, y] = besideArc(O, up, up - rad(t1), 64, 9, 8, 125);
      // On the medium's own colour, so that the critical angle's line stops short of it.
      ctx.fillStyle = TINT[m1.id];
      ctx.fillRect(x - 13, y - 12, 26, 24);
      richText(ctx, "θ_1", x, y, "center", 16, C.arc, "700");
      if (reflects) richText(ctx, "θ_r", ...besideArc(O, up, up + rad(t1), 50, 9, 8, 125), "center", 16, C.dim, "700");
    }
    if (t2 !== null && t2 > 0.5) richText(ctx, "θ_2", ...besideArc(O, down, down - rad(t2), 64, 9, 8, 125), "center", 16, C.arc, "700");
    text(ctx, "Drag the ray box to aim the ray", 12, 50, "left", 14, C.dim);
    if (q) return;
    if (c !== null) richText(ctx, `θ_c = ${a1(c)}`, 344, 50, "left", 17, C.tir, "700");
    if (t2 === null) text(ctx, "Total internal reflection", W / 2, H - 54, "center", 18, C.tir, "700");
    else if (c !== null && Math.abs(t1 - c) < 0.6) text(ctx, `Close to the critical angle, ${a1(c)}`, W / 2, H - 54, "center", 17, C.tir, "700");
    return;
  }
  if (!q) {
    if (t2 === null) text(ctx, "Total internal reflection", APP_W - 24, O[1] + 40, "right", 20, scr ? C.tir : INK, "700");
    else if (c !== null && Math.abs(t1 - c) < 0.6) text(ctx, `Close to the critical angle, ${a1(c)}`, APP_W - 24, O[1] + 84, "right", 18, scr ? C.tir : INK, "700");
  }
  if (scr) text(ctx, "Drag in the top half to aim the ray", APP_W - 24, 34, "right", 13, C.dim);
}

// ---------- the semicircular block ----------

export const BLOCK_O: Pt = [500, 280];
const BLOCK_R = 200;
export const SMALL_BLOCK_O: Pt = [225, 250];

function drawBlock(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const small = look.small;
  const O = small ? SMALL_BLOCK_O : BLOCK_O;
  const R0 = small ? 130 : BLOCK_R;
  const n = p.blockN;
  // The protractor, round the block's centre.
  const P = small ? 180 : 236;
  ctx.strokeStyle = scr ? "#b0bec5" : "#888";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(O[0], O[1], P, 0, Math.PI * 2);
  ctx.stroke();
  for (let a = 0; a < 360; a += 5) {
    const r1 = a % 10 === 0 ? P - 12 : P - 6;
    const x = Math.sin(rad(a));
    const y = -Math.cos(rad(a));
    line(ctx, O[0] + x * r1, O[1] + y * r1, O[0] + x * P, O[1] + y * P);
    if (a % 30 === 0) {
      const fromNormal = a <= 90 ? a : a <= 270 ? Math.abs(180 - a) : 360 - a;
      text(ctx, `${fromNormal}°`, O[0] + x * (P + (small ? 19 : 16)), O[1] + y * (P + (small ? 19 : 16)), "center", small ? 14 : 12, scr ? C.dim : INK);
    }
  }
  // The block: a semicircle, its flat face along the top.
  ctx.beginPath();
  ctx.moveTo(O[0] - R0, O[1]);
  ctx.arc(O[0], O[1], R0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = scr ? "rgba(178, 223, 219, 0.55)" : "#f2f2f2";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (small) {
    text(ctx, "air", 12, 24, "left", 17, INK, "700");
    text(ctx, `block, n = ${formatFixed(n, 2)}`, 12, 486, "left", 17, INK, "700");
  } else {
    richText(ctx, `block, n = ${formatFixed(n, 2)}`, O[0] - BLOCK_R * 0.5, O[1] + 40, "center", 16, INK, "700");
    text(ctx, "air", 24, 34, "left", 18, INK, "700");
  }
  dashed(ctx, [O[0], O[1] - P], [O[0], O[1] + P], look);

  // The ray box sits inside the protractor's ring; the rays run out to it.
  const L = small ? 120 : 170;
  const RA = small ? 56 : 70;
  const OUT = P - 14;
  const up = -Math.PI / 2;
  const down = Math.PI / 2;
  const ang = blockAngles(p.way, n, p.blockAngle);
  const air = ang.air;
  const glass = ang.glass;
  if (p.way === "flat") {
    // From the air into the flat face; out through the curved side along a radius.
    const S: Pt = [O[0] - L * Math.sin(rad(air!)), O[1] - L * Math.cos(rad(air!))];
    rayBox(ctx, S, Math.atan2(O[1] - S[1], O[0] - S[0]), look);
    ray(ctx, S, O, look);
    ray(ctx, O, [O[0] + OUT * Math.sin(rad(air!)), O[1] - OUT * Math.cos(rad(air!))], look, Math.max(0.18, reflectance(1, n, air!)));
    ray(ctx, O, [O[0] + OUT * Math.sin(rad(glass)), O[1] + OUT * Math.cos(rad(glass))], look);
    if (air! > 0.5) arc(ctx, O, up - rad(air!), up, RA, `θ_{air} = ${a1(air!)}`, look);
    if (glass > 0.5) arc(ctx, O, down - rad(glass), down, RA, q ? "θ_{glass} = ?" : `θ_{glass} = ${a1(glass)}`, look);
  } else {
    // In through the curved side, aimed at the centre: it meets the flat face from inside.
    // The ray box just outside the curved side.
    const S: Pt = [O[0] - (R0 + (small ? 4 : 8)) * Math.sin(rad(glass)), O[1] + (R0 + (small ? 4 : 8)) * Math.cos(rad(glass))];
    rayBox(ctx, S, Math.atan2(O[1] - S[1], O[0] - S[0]), look);
    ray(ctx, S, O, look);
    const R = reflectance(n, 1, glass);
    ray(ctx, O, [O[0] + OUT * Math.sin(rad(glass)), O[1] + OUT * Math.cos(rad(glass))], look, Math.max(0.18, R));
    if (air !== null) ray(ctx, O, [O[0] + OUT * Math.sin(rad(air)), O[1] - OUT * Math.cos(rad(air))], look, Math.max(0.25, 1 - R));
    if (glass > 0.5) arc(ctx, O, down, down + rad(glass), RA, `θ_{glass} = ${a1(glass)}`, look);
    if (air !== null && air > 0.5) arc(ctx, O, up, up + rad(air), RA, q ? "θ_{air} = ?" : `θ_{air} = ${a1(air)}`, look);
    if (!q && !small) {
      const c = criticalAngle(n, 1)!;
      if (air === null) text(ctx, "Total internal reflection", APP_W - 24, 34, "right", 20, scr ? C.tir : INK, "700");
      richText(ctx, `θ_c = ${a1(c)}`, APP_W - 24, 64, "right", 16, scr ? C.tir : INK, "700");
    }
  }
  const way = p.way === "flat" ? "The light enters the flat face" : "The light enters the curved side, aimed at the centre";
  if (!small) return text(ctx, way, 24, APP_H - 24, "left", 14, scr ? C.dim : INK);
  // The values stand still, each in the row of what it is an angle in; the names move with their arcs.
  const turn = p.way === "flat" ? -1 : 1;
  if (air !== null) richText(ctx, q && p.way === "curved" ? "θ_{air} = ?" : `θ_{air} = ${a1(air)}`, 330, 24, "left", 17, C.arc, "700");
  richText(ctx, q && p.way === "flat" ? "θ_{glass} = ?" : `θ_{glass} = ${a1(glass)}`, 330, 486, "left", 17, C.arc, "700");
  if (air !== null && air > 0.5) richText(ctx, "θ_{air}", ...besideArc(O, up, up + turn * rad(air), RA, 12, 8, 100), "center", 16, C.arc, "700");
  if (glass > 0.5) richText(ctx, "θ_{glass}", ...besideArc(O, down, down + turn * rad(glass), RA, 20, 8, 104), "center", 16, C.arc, "700");
  if (!q && p.way === "curved") {
    richText(ctx, `θ_c = ${a1(criticalAngle(n, 1)!)}`, 330, 512, "left", 17, C.tir, "700");
    if (air === null) text(ctx, "Total internal reflection", 12, 512, "left", 17, C.tir, "700");
  }
  text(ctx, way, 12, 542, "left", 15, C.dim);
}

// ---------- the optical fibre ----------

const FIBRE = { left: 130, right: 940, axis: 300, core: 52, cladding: 84 };
/** On a phone the fibre stands upright, light going up it: the laptop's, shrunk to 480 long, so the light bounces as there. */
const SMALL_FIBRE = { left: 0, right: 480, axis: 0, core: 30.8, cladding: 49.8 };
/** Where its entry is in the small scene. */
export const SMALL_ENTRY: Pt = [225, 540];

function drawFibre(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const small = look.small;
  const F = small ? SMALL_FIBRE : FIBRE;
  // On a phone the fibre is drawn as if lying down, then stood up; its writing comes after.
  if (small) {
    ctx.save();
    ctx.translate(...SMALL_ENTRY);
    ctx.rotate(-Math.PI / 2);
  }
  const f = fibreOf(p.entry, p.core, p.cladding);
  ctx.fillStyle = scr ? "#e0f2f1" : "#f6f6f6";
  ctx.fillRect(F.left, F.axis - F.cladding, F.right - F.left, F.cladding * 2);
  ctx.fillStyle = scr ? "#b2dfdb" : "#e6e6e6";
  ctx.fillRect(F.left, F.axis - F.core, F.right - F.left, F.core * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(F.left, F.axis - F.cladding, F.right - F.left, F.cladding * 2);
  ctx.strokeRect(F.left, F.axis - F.core, F.right - F.left, F.core * 2);
  // The labels outside the fibre, clear of the zigzag.
  const names = [`core: n = ${formatFixed(p.core, 2)}`, `cladding: n = ${formatFixed(p.cladding, 2)}`];
  if (!small) {
    richText(ctx, names[0], F.right, F.axis + F.cladding + 24, "right", 15, INK, "700");
    richText(ctx, names[1], F.right, F.axis + F.cladding + 46, "right", 15, INK);
    text(ctx, "air", 24, 34, "left", 18, INK, "700");
  }
  dashed(ctx, [small ? -110 : 40, F.axis], [F.left - 6, F.axis], look);

  // In through the end, from below the axis, at the entry angle.
  const E: Pt = [F.left, F.axis];
  const reach = small ? 70 : 150;
  const S: Pt = [E[0] - reach * Math.cos(rad(p.entry)), E[1] + reach * Math.sin(rad(p.entry))];
  rayBox(ctx, S, Math.atan2(E[1] - S[1], E[0] - S[0]), look);
  ray(ctx, S, E, look);
  if (p.entry > 0.5) arc(ctx, E, -rad(p.entry) + Math.PI, Math.PI, 44, "", look, C.arc, false);
  if (!small) richText(ctx, `${a1(p.entry)}`, E[0] - 70, E[1] + 22, "right", 15, scr ? C.arc : INK, "700");

  // Inside: a zigzag between the walls, or out through the first wall.
  const b = rad(f.inside);
  let pos: Pt = E;
  let dy = -1;
  let firstHit: Pt | null = null;
  for (let k = 0; k < 40; k++) {
    if (b < 1e-6) {
      ray(ctx, pos, [F.right, pos[1]], look);
      pos = [F.right, pos[1]];
      break;
    }
    const wallY = F.axis + dy * F.core;
    const t = Math.abs(wallY - pos[1]) / Math.sin(b);
    let next: Pt = [pos[0] + t * Math.cos(b), wallY];
    if (next[0] >= F.right) {
      const tt = (F.right - pos[0]) / Math.cos(b);
      next = [F.right, pos[1] + dy * tt * Math.sin(b)];
      ray(ctx, pos, next, look);
      pos = next;
      break;
    }
    ray(ctx, pos, next, look);
    if (!firstHit) firstHit = next;
    if (!f.trapped) {
      // Out into the cladding, and on through it into the air.
      const inClad = snell(p.core, p.cladding, f.wall);
      // A little is reflected back into the core.
      const weak = Math.min(120, (2 * F.core) / Math.sin(b));
      ray(ctx, next, [next[0] + weak * Math.cos(b), next[1] - dy * weak * Math.sin(b)], look, 0.25);
      if (inClad !== null) {
        const c = rad(90 - inClad);
        const outY = F.axis + dy * F.cladding;
        const t2 = Math.abs(outY - next[1]) / Math.max(1e-6, Math.sin(c));
        const o: Pt = [next[0] + t2 * Math.cos(c), outY];
        ray(ctx, next, o, look);
        const inAir = snell(p.cladding, 1, inClad);
        if (inAir !== null) ray(ctx, o, [o[0] + 140 * Math.sin(rad(inAir)), o[1] + dy * 140 * Math.cos(rad(inAir))], look);
        // Or totally internally reflected at the cladding's outer edge, back towards the core.
        else ray(ctx, o, [o[0] + t2 * Math.cos(c), next[1]], look, 0.6);
      }
      pos = next;
      break;
    }
    pos = next;
    dy = -dy;
  }
  // Out of the far end, bending back to the entry angle.
  if (f.trapped && pos[0] >= F.right - 1e-6) {
    const out = rad(p.entry) * (dy === -1 ? 1 : -1);
    ray(ctx, pos, [pos[0] + 50 * Math.cos(out), pos[1] - 50 * Math.sin(out)], look);
  }
  // The angle at the first wall.
  if (firstHit) {
    const up = firstHit[1] < F.axis;
    dashed(ctx, [firstHit[0], firstHit[1] - 40], [firstHit[0], firstHit[1] + 40], look);
    const nrm = up ? Math.PI / 2 : -Math.PI / 2;
    const back = up ? Math.PI - b : b - Math.PI;
    arc(ctx, firstHit, Math.min(nrm, back), Math.max(nrm, back), 30, "", look, C.arc, false);
    if (!small) richText(ctx, `θ = ${a1(f.wall)}`, firstHit[0] + 12, up ? F.axis - F.cladding - 18 : F.axis + F.cladding + 18, "left", 16, scr ? C.arc : INK, "700");
  }
  if (small) {
    ctx.restore();
    const right = SMALL_ENTRY[0] + F.cladding + 12;
    richText(ctx, names[0], right, 96, "left", 15, INK, "700");
    richText(ctx, names[1], right, 118, "left", 15, INK);
    text(ctx, "air", SMALL_APP_W - 12, SMALL_APP_H.fibre - 24, "right", 17, INK, "700");
    // At the end of the normal where the light first meets the wall (always the left-hand one).
    if (firstHit) richText(ctx, `θ = ${a1(f.wall)}`, SMALL_ENTRY[0] - F.core - 46, SMALL_ENTRY[1] - firstHit[0], "right", 16, C.arc, "700");
    // The entry angle: beside the ray box, and from about 45° between the normal and the ray.
    const [x, y] = besideArc(SMALL_ENTRY, Math.PI / 2, Math.PI / 2 - rad(Math.max(0.01, p.entry)), 44, 15, 8, 90, { beam: 12, along: 70 });
    text(ctx, a1(p.entry), x, y, "center", 16, C.arc, "700");
  }
  if (!q) {
    const verdict = p.entry === 0 ? "The light goes straight along the axis and never meets the wall" : f.critical === null ? "The cladding isn't optically less dense than the core: the light leaks out" : f.trapped ? "θ > θ_c: total internal reflection, so the light stays in" : "θ < θ_c: the light refracts out of the core and is lost";
    const colour = scr ? (f.trapped || p.entry === 0 ? C.fit : C.tir) : INK;
    const kept = f.critical === null ? "" : `θ_c = ${a1(f.critical)}; light entering at up to ${a1(f.acceptance)} is kept in`;
    if (small) {
      // Beside the ray box, which only ever leans to the right.
      const y = wrapped(ctx, verdict, 12, 574, 190, 15, colour, "700");
      if (kept) wrapped(ctx, kept, 12, y + 6, 190, 15, C.dim);
    } else {
      richText(ctx, verdict, APP_W / 2, 470, "center", 19, colour, "700");
      if (kept) richText(ctx, kept, APP_W / 2, 504, "center", 15, scr ? C.dim : INK);
    }
  }
}

// ---------- the prism ----------

export const PRISM: Pt[] = [
  [430, 120],
  [610, 432],
  [250, 432],
];

/** The ray's direction for an angle of incidence on the prism's left face. */
export function prismRay(i: number): { start: Pt; dir: Pt; hit: Pt } {
  const hit: Pt = [(PRISM[0][0] + PRISM[2][0]) / 2, (PRISM[0][1] + PRISM[2][1]) / 2];
  const inward: Pt = [Math.cos(rad(30)), Math.sin(rad(30))];
  const dir: Pt = [inward[0] * Math.cos(rad(i)) + inward[1] * Math.sin(rad(i)), -inward[0] * Math.sin(rad(i)) + inward[1] * Math.cos(rad(i))];
  return { start: [hit[0] - dir[0] * 290, hit[1] - dir[1] * 290], dir, hit };
}

/** The small scene's prism: the laptop's, shrunk to this much, with this point of it at the small scene's (0, 70). */
const SMALL_PRISM = { scale: 0.63, x: 150, y: 40, down: 70, card: 750 };
const shrunk = ([x, y]: Pt): Pt => [(x - SMALL_PRISM.x) * SMALL_PRISM.scale, (y - SMALL_PRISM.y) * SMALL_PRISM.scale + SMALL_PRISM.down];

export function prismColours(p: RefractionParams) {
  return p.light === "white" ? COLOURS : COLOURS.filter((c) => c.name === p.light);
}

/** A true 60° prism for the numbers: the drawn one's corners are whole units, which makes it 59,97°. */
const TRUE_PRISM: Pt[] = [PRISM[0], [PRISM[0][0] + 180, PRISM[0][1] + 180 * Math.sqrt(3)], [PRISM[0][0] - 180, PRISM[0][1] + 180 * Math.sqrt(3)]];

/** Each colour in real glass, however big the spread is drawn: its deviation, and whether it was totally internally reflected. */
export function prismDeviations(p: RefractionParams): Array<{ name: string; dev: number | null; tir: boolean }> {
  const { start, dir } = prismRay(p.incidence);
  return prismColours(p).map((c) => {
    const path = traceThrough(TRUE_PRISM, prismIndex(c.nm), start, dir);
    return { name: c.name, dev: deviation(dir, path.out), tir: path.tir };
  });
}

/** How many of the colours as they are drawn are totally internally reflected. */
export function prismDrawnTir(p: RefractionParams): number {
  const { start, dir } = prismRay(p.incidence);
  return prismColours(p).filter((c) => traceThrough(PRISM, prismIndex(c.nm, p.spread ? 4 : 1), start, dir).tir).length;
}

function drawPrism(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const small = look.small;
  if (scr) {
    ctx.fillStyle = "#1c2230";
    ctx.fillRect(0, 0, small ? SMALL_APP_W : APP_W, small ? SMALL_APP_H.prism : APP_H);
  }
  // On a phone the same picture, the same angles, shrunk, with the card nearer and the writing added after.
  const k = small ? SMALL_PRISM.scale : 1;
  if (small) {
    ctx.save();
    ctx.translate(-SMALL_PRISM.x * k, SMALL_PRISM.down - SMALL_PRISM.y * k);
    ctx.scale(k, k);
  }
  const fg = scr ? "#e8eaf0" : INK;
  ctx.beginPath();
  PRISM.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = scr ? "rgba(178, 223, 219, 0.22)" : "#f2f2f2";
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2 / k;
  ctx.stroke();
  if (!small) text(ctx, "glass prism, 60°", PRISM[0][0], PRISM[2][1] + 26, "center", 15, fg, "700");

  const prism = prismRay(p.incidence);
  const { dir, hit } = prism;
  const start: Pt = small ? [hit[0] - dir[0] * 140, hit[1] - dir[1] * 140] : prism.start;
  // The normal at the left face, and the angle of incidence.
  const nOut: Pt = [-Math.cos(rad(30)), -Math.sin(rad(30))];
  dashed(ctx, [hit[0] + nOut[0] * 110, hit[1] + nOut[1] * 110], [hit[0] - nOut[0] * 80, hit[1] - nOut[1] * 80], look, scr ? "#90a4ae" : INK);
  const back = Math.atan2(-dir[1], -dir[0]);
  const na = Math.atan2(nOut[1], nOut[0]);
  // The short way round from the normal to the ray, whichever side of ±180° they fall.
  let gap = back - na;
  while (gap > Math.PI) gap -= 2 * Math.PI;
  while (gap <= -Math.PI) gap += 2 * Math.PI;
  const from = gap > 0 ? na : na + gap;
  const iColour = scr ? "#ffd54f" : INK;
  arc(ctx, hit, from, from + Math.abs(gap), 56, `i = ${a1(p.incidence)}`, look, iColour, false);

  rayBox(ctx, start, Math.atan2(dir[1], dir[0]), { ...look, screen: false });
  const white = p.light === "white";
  ray(ctx, start, hit, look, 1, white ? "#ffffff" : COLOURS.find((c) => c.name === p.light)!.screen, 3.4 / k);
  // Where the colours land: a white card on the right.
  const card = { x: small ? SMALL_PRISM.card : 930, top: small ? 150 : 300, bottom: 590 };
  ctx.fillStyle = scr ? "#f5f5f5" : "#fff";
  ctx.fillRect(card.x, card.top, 14, card.bottom - card.top);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(card.x, card.top, 14, card.bottom - card.top);
  let tirSeen = false;
  const ends: Array<{ name: string; y: number }> = [];
  for (const c of prismColours(p)) {
    const path = traceThrough(PRISM, prismIndex(c.nm, p.spread ? 4 : 1), start, dir);
    tirSeen ||= path.tir;
    const pts = path.points.slice(1);
    for (let k = 0; k + 1 < pts.length; k++) ray(ctx, pts[k], pts[k + 1], look, 0.9, c.screen, small ? 3 : 2.4);
    if (path.out) {
      const last = pts[pts.length - 1];
      // On to the card, or off the picture.
      const tCard = path.out[0] > 1e-6 ? (card.x - last[0]) / path.out[0] : Infinity;
      const yCard = last[1] + path.out[1] * tCard;
      const reach = Number.isFinite(tCard) && yCard >= card.top && yCard <= card.bottom ? tCard : 700;
      ray(ctx, last, [last[0] + path.out[0] * reach, last[1] + path.out[1] * reach], look, 0.95, c.screen, small ? 3.2 : 2.6);
      if (reach === tCard) ends.push({ name: c.name, y: yCard });
    }
  }
  const spreadNote = "The colours' spread is drawn 4 times bigger than it really is";
  const tirNote = "Some light is totally internally reflected inside the prism";
  if (small) {
    ctx.restore();
    if (p.spread) wrapped(ctx, spreadNote, 12, 18, SMALL_APP_W - 24, 14, "#b0bec5");
    if (tirSeen && !q) wrapped(ctx, tirNote, 12, 44, SMALL_APP_W - 24, 15, "#ce93d8", "700");
    // Over the corner it is the angle of: no light goes there.
    const [apexX, apexY] = shrunk(PRISM[0]);
    text(ctx, "glass prism, 60°", apexX, apexY - 20, "center", 15, fg, "700");
    text(ctx, `i = ${a1(p.incidence)}`, ...besideArc(shrunk(hit), na, na - rad(p.incidence), 56 * k, 26, 8, 85, { along: 52 }), "center", 16, iColour, "700");
    if (ends.length > 1 && !q) {
      // Right of the card, where no ray goes; pushed apart when the colours land close together.
      const [first, last] = [ends[0], ends[ends.length - 1]];
      const [x, y1] = shrunk([card.x + 20, first.y]);
      const y2 = shrunk([card.x, last.y])[1];
      const apart = Math.max(0, 18 - Math.abs(y2 - y1)) / 2;
      const up = y1 <= y2 ? 1 : -1;
      text(ctx, first.name, x, y1 - up * apart, "left", 15, fg, "700");
      text(ctx, last.name, x, y2 + up * apart, "left", 15, fg, "700");
    }
    return;
  }
  if (ends.length > 1 && !q) {
    const first = ends[0];
    const lastEnd = ends[ends.length - 1];
    text(ctx, first.name, card.x - 8, first.y + (first.y < lastEnd.y ? -12 : 12), "right", 14, fg, "700");
    text(ctx, lastEnd.name, card.x - 8, lastEnd.y + (lastEnd.y > first.y ? 12 : -12), "right", 14, fg, "700");
  }
  if (p.spread) text(ctx, spreadNote, 24, APP_H - 24, "left", 14, scr ? "#b0bec5" : INK);
  if (tirSeen && !q) text(ctx, tirNote, 24, 34, "left", 16, scr ? "#ce93d8" : INK, "700");
}

// ---------- the graphs ----------

export interface GraphData {
  p: RefractionParams;
  o: RefractionOptions;
  readings: BlockReading[];
}

export function graphTitle(d: { p: RefractionParams; o: RefractionOptions }): string {
  if (d.p.setup === "flat") return d.o.flatGraph === "angles" ? "θ₂ against θ₁" : "sin θ₂ against sin θ₁";
  if (d.p.setup === "block") return "sin θ(air) against sin θ(glass)";
  if (d.p.setup === "fibre") return "The angle at the wall against the entry angle";
  return "Refractive index against wavelength";
}

export function drawGraph(ctx: CanvasRenderingContext2D, d: GraphData, look: Look & { values: boolean }, small = false) {
  const phone = !!look.small;
  const [W, H] = phone ? [SMALL_GRAPH_W, SMALL_GRAPH_H] : small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const p = d.p;
  const left = small ? 62 : 90;
  const right = W - (small ? 30 : 60);
  // On a phone a note about the graph stands above its axes' names.
  const top = phone ? 48 : small ? 34 : 46;
  const bottom = H - (small ? 50 : 62);
  const col = (c: string) => (scr ? c : INK);
  const dot = (x: number, y: number) => {
    ctx.fillStyle = scr ? C.now : INK;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };
  /** A note on a phone's graph: its own white ground, clear of the grid. */
  const note = (words: string, x: number, y: number, size: number, colour: string, weight = "400") => {
    const w = widthOf(ctx, words, size, weight);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - w - 3, y - size * 0.7, w + 6, size * 1.45);
    richText(ctx, words, x, y, "right", size, colour, weight);
  };
  const cross = (x: number, y: number) => {
    ctx.strokeStyle = col(C.point);
    ctx.lineWidth = 2;
    line(ctx, x - 6, y - 6, x + 6, y + 6);
    line(ctx, x - 6, y + 6, x + 6, y - 6);
  };

  if (p.setup === "flat") {
    const n1 = mediumById(p.top).n;
    const n2 = mediumById(p.bottom).n;
    const c = criticalAngle(n1, n2);
    const sines = d.o.flatGraph === "sines";
    const f = sines
      ? frame(left, right, top, bottom, { min: 0, max: 1, step: small ? 0.25 : 0.1 }, { min: 0, max: 1, step: small ? 0.25 : 0.1 })
      : frame(left, right, top, bottom, { min: 0, max: 90, step: small ? 30 : 10 }, { min: 0, max: 90, step: small ? 30 : 10 });
    drawAxes(ctx, f, { xLabel: sines ? "sin θ_1" : "θ_1 (°)", yLabel: sines ? "sin θ_2" : "θ_2 (°)", values: look.values, screen: scr, xTick: sines ? (v) => formatNumber(v, 2) : undefined, yTick: sines ? (v) => formatNumber(v, 2) : undefined });
    // No bending at all, for comparison.
    plot(ctx, f, [[0, 0], [sines ? 1 : 90, sines ? 1 : 90]], scr ? "#cfd8dc" : "#aaa", 1.6, [5, 5]);
    const curve: Array<[number, number]> = [];
    for (let t = 0; t <= 90; t += 0.25) {
      const t2 = snell(n1, n2, t);
      if (t2 === null) break;
      curve.push(sines ? [Math.sin(rad(t)), Math.sin(rad(t2))] : [t, t2]);
    }
    if (!q) plot(ctx, f, curve, col(C.ray), 2.6);
    if (c !== null) {
      const x = f.X(sines ? Math.sin(rad(c)) : c);
      ctx.fillStyle = scr ? "rgba(106, 27, 154, 0.08)" : "rgba(0,0,0,0.06)";
      ctx.fillRect(x, top, right - x, bottom - top);
      if (!q) {
        dashed(ctx, [x, top], [x, bottom], look, C.tir);
        const words = `θ_c = ${a1(c)}: beyond it, TIR`;
        if (phone) note(words, W - 6, 15, 13, col(C.tir), "700");
        else richText(ctx, words, x + 6, top + 14, "left", small ? 12 : 14, col(C.tir), "700");
      }
    }
    const t2 = snell(n1, n2, p.angle);
    if (t2 !== null && !q) dot(f.X(sines ? Math.sin(rad(p.angle)) : p.angle), f.Y(sines ? Math.sin(rad(t2)) : t2));
    if (!small && !q) richText(ctx, sines ? `A straight line through the origin, gradient n_1/n_2 = ${formatNumber(n1 / n2, 3)}` : "n_1 sin θ_1 = n_2 sin θ_2", left + 10, bottom + 44, "left", 14, scr ? C.dim : INK);
    return;
  }

  if (p.setup === "block") {
    const f = frame(left, right, top, bottom, { min: 0, max: 0.8, step: small ? 0.2 : 0.1 }, { min: 0, max: 1, step: small ? 0.25 : 0.1 });
    drawAxes(ctx, f, { xLabel: "sin θ_{glass}", yLabel: "sin θ_{air}", values: look.values, screen: scr, xTick: (v) => formatNumber(v, 1), yTick: (v) => formatNumber(v, 2) });
    const g = blockGradient(d.readings);
    if (g !== null && !q) {
      const xEnd = Math.min(0.8, 1 / g);
      plot(ctx, f, [[0, 0], [xEnd, g * xEnd]], col(C.fit), 2.4);
      const words = `gradient = n = ${formatNumber(g, 2)}`;
      // On a phone under the line, where neither it nor the readings go.
      if (phone) note(words, right - 4, bottom - 30, 14, col(C.fit), "700");
      else richText(ctx, words, f.X(xEnd * 0.55), f.Y(g * xEnd * 0.55) - 22, "right", small ? 13 : 16, col(C.fit), "700");
    }
    for (const r of d.readings) cross(f.X(Math.sin(rad(r.glass))), f.Y(Math.sin(rad(r.air))));
    const a = blockAngles(p.way, p.blockN, p.blockAngle);
    if (a.air !== null) dot(f.X(Math.sin(rad(a.glass))), f.Y(Math.sin(rad(a.air))));
    if (!d.readings.length && phone) note("Record readings to plot them", right - 4, bottom - 30, 14, scr ? C.dim : INK);
    else if (!d.readings.length) text(ctx, "Record readings to plot them", (left + right) / 2, top + 24, "center", small ? 14 : 18, scr ? C.dim : INK);
    return;
  }

  if (p.setup === "fibre") {
    const f = frame(left, right, top, bottom, { min: 0, max: 80, step: small ? 20 : 10 }, { min: 0, max: 90, step: small ? 30 : 10 });
    drawAxes(ctx, f, { xLabel: "entry angle (°)", yLabel: "θ at the wall (°)", values: look.values, screen: scr });
    const fs = fibreOf(p.entry, p.core, p.cladding);
    if (fs.critical !== null && !q) {
      const y = f.Y(fs.critical);
      ctx.fillStyle = scr ? "rgba(46, 125, 50, 0.08)" : "rgba(0,0,0,0.05)";
      ctx.fillRect(left, top, right - left, y - top);
      dashed(ctx, [left, y], [right, y], look, C.tir);
      const words = `θ_c = ${a1(fs.critical)}: above it, kept in by TIR`;
      if (phone) note(words, W - 6, 15, 13, col(C.tir), "700");
      else richText(ctx, words, right, y - 12, "right", small ? 12 : 14, col(C.tir), "700");
      if (fs.acceptance < 80) {
        const x = f.X(fs.acceptance);
        dashed(ctx, [x, top], [x, bottom], look, C.dim);
        const words = `acceptance ${a1(fs.acceptance)}`;
        const w = phone ? widthOf(ctx, words, 13, "400") : 0;
        // Right of its line, or left of it where there is no room on the right.
        if (phone) note(words, x + 8 + w < right ? x + 8 + w : x - 8, bottom - 16, 13, scr ? C.dim : INK);
        else text(ctx, words, x + 6, bottom - 14, "left", small ? 11 : 13, scr ? C.dim : INK);
      }
    }
    const curve: Array<[number, number]> = [];
    for (let e = 0; e <= 80; e += 0.5) curve.push([e, fibreOf(e, p.core, p.cladding).wall]);
    plot(ctx, f, curve, col(C.ray), 2.6);
    dot(f.X(p.entry), f.Y(fs.wall));
    return;
  }

  // The prism: n against wavelength.
  const spread = p.spread ? 4 : 1;
  const ns = COLOURS.map((c) => prismIndex(c.nm, spread));
  const lo = Math.floor(Math.min(...ns) * 100 - 1) / 100;
  const hi = Math.ceil(Math.max(...ns) * 100 + 1) / 100;
  const f = frame(left, right, top, bottom, { min: 400, max: 700, step: small ? 100 : 50 }, { min: lo, max: hi, step: (hi - lo) / (small ? 4 : 6) });
  drawAxes(ctx, f, { xLabel: "wavelength (nm)", yLabel: "n", values: look.values, screen: scr, xAxisAtBottom: true, yTick: (v) => formatNumber(v, 3) });
  const curve: Array<[number, number]> = [];
  for (let nm = 400; nm <= 700; nm += 5) curve.push([nm, prismIndex(nm, spread)]);
  plot(ctx, f, curve, scr ? "#546e7a" : INK, 2.2);
  COLOURS.forEach((c, k) => {
    ctx.fillStyle = scr ? c.screen : INK;
    ctx.beginPath();
    ctx.arc(f.X(c.nm), f.Y(ns[k]), prismColours(p).includes(c) ? 8 : 5, 0, Math.PI * 2);
    ctx.fill();
  });
  if (p.spread && !small) text(ctx, "drawn with the spread 4 times bigger", left, bottom + 44, "left", 13, scr ? C.dim : INK);
}

/** The angle of incidence for a pointer at scene (x, y) in the top half, about the point o. */
export function angleFrom(o: Pt, x: number, y: number): number | null {
  if (y >= o[1] - 4) return null;
  return Math.max(0, Math.min(89, Math.round((Math.atan2(Math.abs(o[0] - x), o[1] - y) * 180) / Math.PI)));
}

/**
 * The angle a finger or the mouse asks for at (fx, fy), shares of the width and
 * height of the picture on the screen: the laptop's scene, or the phone's.
 */
export function aimAt(p: { setup: "flat" | "block"; way: RefractionParams["way"] }, small: boolean, fx: number, fy: number): number | null {
  const x = fx * (small ? SMALL_APP_W : APP_W);
  const y = fy * (small ? SMALL_APP_H[p.setup] : APP_H);
  if (p.setup === "flat") return angleFrom(small ? SMALL_FLAT_O : FLAT_O, x, y);
  // The ray box is above the block (flat face first) or below it (curved side first).
  const o = small ? SMALL_BLOCK_O : BLOCK_O;
  return angleFrom(o, x, p.way === "flat" ? y : 2 * o[1] - y);
}

/**
 * On a phone, whether a finger that comes down at (fx, fy) takes hold of the ray: within a fingertip of it or its box.
 * Anywhere else on the picture, which is most of the screen there, it scrolls the page; close to where the ray hits as
 * well, where the smallest move would swing it right round.
 */
export function onRay(p: Pick<RefractionParams, "setup" | "way" | "angle" | "blockAngle">, fx: number, fy: number): boolean {
  if (p.setup !== "flat" && p.setup !== "block") return false;
  const [o, a] = p.setup === "flat" ? [SMALL_FLAT_O, rad(p.angle)] : [SMALL_BLOCK_O, rad(p.blockAngle)];
  const left = o[0] - fx * SMALL_APP_W;
  const off = (o[1] - fy * SMALL_APP_H[p.setup]) * (p.setup === "block" && p.way !== "flat" ? -1 : 1);
  return left * Math.sin(a) + off * Math.cos(a) > 70 && Math.abs(left * Math.cos(a) - off * Math.sin(a)) < 44;
}
