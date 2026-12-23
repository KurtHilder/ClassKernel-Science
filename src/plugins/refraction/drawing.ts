// Refraction and TIR's pictures: a boundary between two media, the
// semicircular block on its protractor, an optical fibre and a prism, each
// with its graph. Drawn in scene units, so the same code paints the screen
// and the 300 dpi PNG.

import { formatFixed, formatNumber } from "../numbers";
import { INK, arrowHead, line, richText, text } from "../shared/canvas";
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

export interface Look {
  screen: boolean;
  question: boolean;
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
  ctx.roundRect(-58, -14, 58, 28, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  if (p.setup === "flat") drawFlat(ctx, p, look);
  else if (p.setup === "block") drawBlock(ctx, p, look);
  else if (p.setup === "fibre") drawFibre(ctx, p, look);
  else drawPrism(ctx, p, look);
}

// ---------- a boundary ----------

export const FLAT_O: Pt = [500, 300];

function drawFlat(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const m1 = mediumById(p.top);
  const m2 = mediumById(p.bottom);
  const O = FLAT_O;
  ctx.fillStyle = scr ? TINT[m1.id] : "#fff";
  ctx.fillRect(0, 0, APP_W, O[1]);
  ctx.fillStyle = scr ? TINT[m2.id] : "#f0f0f0";
  ctx.fillRect(0, O[1], APP_W, APP_H - O[1]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  line(ctx, 0, O[1], APP_W, O[1]);
  richText(ctx, `${m1.name}, n_1 = ${formatFixed(m1.n, 2)}`, 24, 34, "left", 18, INK, "700");
  richText(ctx, `${m2.name}, n_2 = ${formatFixed(m2.n, 2)}`, 24, APP_H - 30, "left", 18, INK, "700");

  dashed(ctx, [O[0], 50], [O[0], APP_H - 50], look);
  text(ctx, "normal", O[0] + 8, 60, "left", 14, scr ? C.dim : INK);

  const t1 = p.angle;
  const t2 = snell(m1.n, m2.n, t1);
  const c = criticalAngle(m1.n, m2.n);
  const L = 270;
  const S: Pt = [O[0] - L * Math.sin(rad(t1)), O[1] - L * Math.cos(rad(t1))];
  // The critical angle's ray, faint, so the class sees how close it is.
  if (c !== null && !q) {
    dashed(ctx, [O[0] - L * Math.sin(rad(c)), O[1] - L * Math.cos(rad(c))], O, look, C.tir);
    richText(ctx, `θ_c = ${a1(c)}`, O[0] - (L + 14) * Math.sin(rad(c)), O[1] - (L + 14) * Math.cos(rad(c)), "right", 15, scr ? C.tir : INK, "700");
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
  if (!q) {
    if (t2 === null) text(ctx, "Total internal reflection", APP_W - 24, O[1] + 40, "right", 20, scr ? C.tir : INK, "700");
    else if (c !== null && Math.abs(t1 - c) < 0.6) text(ctx, `Close to the critical angle, ${a1(c)}`, APP_W - 24, O[1] + 84, "right", 18, scr ? C.tir : INK, "700");
  }
  if (scr) text(ctx, "Drag in the top half to aim the ray", APP_W - 24, 34, "right", 13, C.dim);
}

// ---------- the semicircular block ----------

export const BLOCK_O: Pt = [500, 280];
const BLOCK_R = 200;

function drawBlock(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const O = BLOCK_O;
  const n = p.blockN;
  // The protractor, round the block's centre.
  const P = 236;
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
      text(ctx, `${fromNormal}°`, O[0] + x * (P + 16), O[1] + y * (P + 16), "center", 12, scr ? C.dim : INK);
    }
  }
  // The block: a semicircle, its flat face along the top.
  ctx.beginPath();
  ctx.moveTo(O[0] - BLOCK_R, O[1]);
  ctx.arc(O[0], O[1], BLOCK_R, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = scr ? "rgba(178, 223, 219, 0.55)" : "#f2f2f2";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  richText(ctx, `block, n = ${formatFixed(n, 2)}`, O[0] - BLOCK_R * 0.5, O[1] + 40, "center", 16, INK, "700");
  text(ctx, "air", 24, 34, "left", 18, INK, "700");
  dashed(ctx, [O[0], O[1] - P], [O[0], O[1] + P], look);

  // The ray box sits inside the protractor's ring; the rays run out to it.
  const L = 170;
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
    if (air! > 0.5) arc(ctx, O, up - rad(air!), up, 70, `θ_{air} = ${a1(air!)}`, look);
    if (glass > 0.5) arc(ctx, O, down - rad(glass), down, 70, q ? "θ_{glass} = ?" : `θ_{glass} = ${a1(glass)}`, look);
  } else {
    // In through the curved side, aimed at the centre: it meets the flat face from inside.
    // The ray box just outside the curved side.
    const S: Pt = [O[0] - (BLOCK_R + 8) * Math.sin(rad(glass)), O[1] + (BLOCK_R + 8) * Math.cos(rad(glass))];
    rayBox(ctx, S, Math.atan2(O[1] - S[1], O[0] - S[0]), look);
    ray(ctx, S, O, look);
    const R = reflectance(n, 1, glass);
    ray(ctx, O, [O[0] + OUT * Math.sin(rad(glass)), O[1] + OUT * Math.cos(rad(glass))], look, Math.max(0.18, R));
    if (air !== null) ray(ctx, O, [O[0] + OUT * Math.sin(rad(air)), O[1] - OUT * Math.cos(rad(air))], look, Math.max(0.25, 1 - R));
    if (glass > 0.5) arc(ctx, O, down, down + rad(glass), 70, `θ_{glass} = ${a1(glass)}`, look);
    if (air !== null && air > 0.5) arc(ctx, O, up, up + rad(air), 70, q ? "θ_{air} = ?" : `θ_{air} = ${a1(air)}`, look);
    if (!q) {
      const c = criticalAngle(n, 1)!;
      if (air === null) text(ctx, "Total internal reflection", APP_W - 24, 34, "right", 20, scr ? C.tir : INK, "700");
      richText(ctx, `θ_c = ${a1(c)}`, APP_W - 24, 64, "right", 16, scr ? C.tir : INK, "700");
    }
  }
  text(ctx, p.way === "flat" ? "The light enters the flat face" : "The light enters the curved side, aimed at the centre", 24, APP_H - 24, "left", 14, scr ? C.dim : INK);
}

// ---------- the optical fibre ----------

const FIBRE = { left: 130, right: 940, axis: 300, core: 52, cladding: 84 };

function drawFibre(ctx: CanvasRenderingContext2D, p: RefractionParams, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const F = FIBRE;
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
  richText(ctx, `core: n = ${formatFixed(p.core, 2)}`, F.right, F.axis + F.cladding + 24, "right", 15, INK, "700");
  richText(ctx, `cladding: n = ${formatFixed(p.cladding, 2)}`, F.right, F.axis + F.cladding + 46, "right", 15, INK);
  text(ctx, "air", 24, 34, "left", 18, INK, "700");
  dashed(ctx, [40, F.axis], [F.left - 6, F.axis], look);

  // In through the end, from below the axis, at the entry angle.
  const E: Pt = [F.left, F.axis];
  const S: Pt = [E[0] - 150 * Math.cos(rad(p.entry)), E[1] + 150 * Math.sin(rad(p.entry))];
  rayBox(ctx, S, Math.atan2(E[1] - S[1], E[0] - S[0]), look);
  ray(ctx, S, E, look);
  if (p.entry > 0.5) arc(ctx, E, -rad(p.entry) + Math.PI, Math.PI, 44, "", look, C.arc, false);
  richText(ctx, `${a1(p.entry)}`, E[0] - 70, E[1] + 22, "right", 15, scr ? C.arc : INK, "700");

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
      ray(ctx, next, [next[0] + 120 * Math.cos(b), next[1] + dy * 120 * Math.sin(b)], look, 0.25);
      if (inClad !== null) {
        const c = rad(90 - inClad);
        const outY = F.axis + dy * F.cladding;
        const t2 = Math.abs(outY - next[1]) / Math.max(1e-6, Math.sin(c));
        const o: Pt = [next[0] + t2 * Math.cos(c), outY];
        ray(ctx, next, o, look);
        const inAir = snell(p.cladding, 1, inClad);
        if (inAir !== null) ray(ctx, o, [o[0] + 140 * Math.sin(rad(inAir)), o[1] + dy * 140 * Math.cos(rad(inAir))], look);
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
    richText(ctx, `θ = ${a1(f.wall)}`, firstHit[0] + 12, up ? F.axis - F.cladding - 18 : F.axis + F.cladding + 18, "left", 16, scr ? C.arc : INK, "700");
  }
  if (!q) {
    const verdict = p.entry === 0 ? "The light goes straight along the axis and never meets the wall" : f.critical === null ? "The cladding isn't optically less dense than the core: the light leaks out" : f.trapped ? "θ > θ_c: total internal reflection, so the light stays in" : "θ < θ_c: the light refracts out of the core and is lost";
    richText(ctx, verdict, APP_W / 2, 470, "center", 19, scr ? (f.trapped || p.entry === 0 ? C.fit : C.tir) : INK, "700");
    if (f.critical !== null) richText(ctx, `θ_c = ${a1(f.critical)}; light entering at up to ${a1(f.acceptance)} is kept in`, APP_W / 2, 504, "center", 15, scr ? C.dim : INK);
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
  if (scr) {
    ctx.fillStyle = "#1c2230";
    ctx.fillRect(0, 0, APP_W, APP_H);
  }
  const fg = scr ? "#e8eaf0" : INK;
  ctx.beginPath();
  PRISM.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = scr ? "rgba(178, 223, 219, 0.22)" : "#f2f2f2";
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, "glass prism, 60°", PRISM[0][0], PRISM[2][1] + 26, "center", 15, fg, "700");

  const { start, dir, hit } = prismRay(p.incidence);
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
  arc(ctx, hit, from, from + Math.abs(gap), 56, `i = ${a1(p.incidence)}`, look, scr ? "#ffd54f" : INK, false);

  rayBox(ctx, start, Math.atan2(dir[1], dir[0]), { ...look, screen: false });
  const white = p.light === "white";
  ray(ctx, start, hit, look, 1, white ? "#ffffff" : COLOURS.find((c) => c.name === p.light)!.screen);
  // Where the colours land: a white card on the right.
  const card = { x: 930, top: 300, bottom: 590 };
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
    for (let k = 0; k + 1 < pts.length; k++) ray(ctx, pts[k], pts[k + 1], look, 0.9, c.screen, 2.4);
    if (path.out) {
      const last = pts[pts.length - 1];
      // On to the card, or off the picture.
      const tCard = path.out[0] > 1e-6 ? (card.x - last[0]) / path.out[0] : Infinity;
      const yCard = last[1] + path.out[1] * tCard;
      const reach = Number.isFinite(tCard) && yCard >= card.top && yCard <= card.bottom ? tCard : 700;
      ray(ctx, last, [last[0] + path.out[0] * reach, last[1] + path.out[1] * reach], look, 0.95, c.screen, 2.6);
      if (reach === tCard) ends.push({ name: c.name, y: yCard });
    }
  }
  if (ends.length > 1 && !q) {
    const first = ends[0];
    const lastEnd = ends[ends.length - 1];
    text(ctx, first.name, card.x - 8, first.y + (first.y < lastEnd.y ? -12 : 12), "right", 14, fg, "700");
    text(ctx, lastEnd.name, card.x - 8, lastEnd.y + (lastEnd.y > first.y ? 12 : -12), "right", 14, fg, "700");
  }
  if (p.spread) text(ctx, "The colours' spread is drawn 4 times bigger than it really is", 24, APP_H - 24, "left", 14, scr ? "#b0bec5" : INK);
  if (tirSeen && !q) text(ctx, "Some light is totally internally reflected inside the prism", 24, 34, "left", 16, scr ? "#ce93d8" : INK, "700");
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
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const p = d.p;
  const left = small ? 62 : 90;
  const right = W - (small ? 30 : 60);
  const top = small ? 34 : 46;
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
        richText(ctx, `θ_c = ${a1(c)}: beyond it, TIR`, x + 6, top + 14, "left", small ? 12 : 14, col(C.tir), "700");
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
      richText(ctx, `gradient = n = ${formatNumber(g, 2)}`, f.X(xEnd * 0.55), f.Y(g * xEnd * 0.55) - 22, "right", small ? 13 : 16, col(C.fit), "700");
    }
    for (const r of d.readings) cross(f.X(Math.sin(rad(r.glass))), f.Y(Math.sin(rad(r.air))));
    const a = blockAngles(p.way, p.blockN, p.blockAngle);
    if (a.air !== null) dot(f.X(Math.sin(rad(a.glass))), f.Y(Math.sin(rad(a.air))));
    if (!d.readings.length) text(ctx, "Record readings to plot them", (left + right) / 2, top + 24, "center", small ? 14 : 18, scr ? C.dim : INK);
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
      richText(ctx, `θ_c = ${a1(fs.critical)}: above it, kept in by TIR`, right, y - 12, "right", small ? 12 : 14, col(C.tir), "700");
      if (fs.acceptance < 80) {
        const x = f.X(fs.acceptance);
        dashed(ctx, [x, top], [x, bottom], look, C.dim);
        text(ctx, `acceptance ${a1(fs.acceptance)}`, x + 6, bottom - 14, "left", small ? 11 : 13, scr ? C.dim : INK);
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
  if (p.spread && !small) text(ctx, "drawn with the spread 4 times bigger", right, bottom + 44, "right", 13, scr ? C.dim : INK);
}

/** The angle of incidence for a pointer at scene (x, y) in the top half, about the point o. */
export function angleFrom(o: Pt, x: number, y: number): number | null {
  if (y >= o[1] - 4) return null;
  return Math.max(0, Math.min(89, Math.round((Math.atan2(Math.abs(o[0] - x), o[1] - y) * 180) / Math.PI)));
}
