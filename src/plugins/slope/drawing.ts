// Drawing the slope, the free-body diagrams and the v–t graph.
//
// The sketch is drawn the way a paper draws it: the slope as a triangle on a
// bench with its angle marked, the block with its mass in it, the applied
// force as a labelled arrow, a pulley at the top with the hanging mass. The
// free-body diagrams follow the SAG: the object as a dot, every force an arrow
// pointing away from it, drawn to scale so their relative sizes are right,
// labelled with the data-sheet symbols (Fg, FN, Ff) or in words; the resolved
// diagram adds the weight's components as dashed arrows, as the IEB requires
// when they appear beside Fg.
//
// Everything is in scene units with y down; the caller sets the transform.

import { formatFixed } from "../numbers";
import { Scale, formatTick, niceScale, tickValues } from "../scale";
import { BLOCK_LENGTH, FLOOR, Forces, HANG_BOX, MAX_ANGLE, Motion, SlopeParams, hangDepth, hangStart } from "./slope";

export const SKETCH_W = 1000;
export const SKETCH_H = 560;
/** The sketch on a phone: a smaller scene, in which the same writing comes out nearly twice as big. */
export const SMALL_SKETCH_W = 560;
export const SMALL_SKETCH_H = 400;
/** One free-body diagram's box, in scene units; the diagrams sit side by side, or on a phone one above the other. */
export const FBD_PANEL_W = 500;
export const FBD_PANEL_H = 420;
/** The same box in a column: no higher than it has to be, as the settings are further down the page. */
const FBD_COLUMN_H = 340;
export type Arrangement = "row" | "column";

/** The scene size for the block's diagrams (two, or three with a hanging mass). */
export function fbdScene(p: SlopeParams, arrangement: Arrangement): { w: number; h: number } {
  const panels = p.setup === "pulley" ? 3 : 2;
  return arrangement === "row" ? { w: FBD_PANEL_W * panels, h: FBD_PANEL_H } : { w: FBD_PANEL_W, h: FBD_COLUMN_H * panels };
}
export const GRAPH_W = 1000;
export const GRAPH_H = 300;
/** The v–t graph in teacher mode's sheet: squarer, with bigger writing. */
export const SMALL_GRAPH_W = 560;
export const SMALL_GRAPH_H = 420;

const INK = "#000";
const FONT = "Arial, Helvetica, sans-serif";

/** Force colours on screen; on paper everything is black. */
const COLOURS = {
  weight: "#1565c0",
  normal: "#2e7d32",
  friction: "#c62828",
  applied: "#6a1b9a",
  tension: "#e65100",
  net: "#455a64",
};

export type LabelStyle = "symbols" | "words";

export interface SketchLook {
  /** On screen (colour, motion aids) or the plain picture for a paper. */
  screen: boolean;
  /** Write the angle's value (30°) or just θ. */
  angleValue: boolean;
  /** Draw the forces on the block in the picture too. */
  forces: boolean;
  /** An arrow showing the block's velocity. */
  velocity: boolean;
  labels: LabelStyle;
  /** Hide every number the class should work out. */
  question: boolean;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const n2 = (v: number) => formatFixed(v, 2);
const trim = (v: number, dp = 2) => formatFixed(v, dp).replace(/,?0+$/, "");

// ---------- text with subscripts ----------

/** "F_g", "F_{g∥}", "μ_s": a letter, then an underscore and the subscript (one character, or braced). */
function runs(text: string): Array<[string, boolean]> {
  const out: Array<[string, boolean]> = [];
  let i = 0;
  let plain = "";
  while (i < text.length) {
    if (text[i] === "_" && i + 1 < text.length) {
      if (plain) out.push([plain, false]);
      plain = "";
      if (text[i + 1] === "{") {
        const end = text.indexOf("}", i + 2);
        out.push([text.slice(i + 2, end < 0 ? undefined : end), true]);
        i = end < 0 ? text.length : end + 1;
      } else {
        out.push([text[i + 1], true]);
        i += 2;
      }
    } else plain += text[i++];
  }
  if (plain) out.push([plain, false]);
  return out;
}

function textWidth(ctx: CanvasRenderingContext2D, text: string, size: number, weight = "400"): number {
  let w = 0;
  for (const [t, sub] of runs(text)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    w += ctx.measureText(t).width;
  }
  return w;
}

/** Draw text with subscripts, its box's left/centre/right at x and its middle at y. */
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: "left" | "center" | "right", size = 18, colour = INK, weight = "400") {
  const w = textWidth(ctx, s, size, weight);
  let left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  ctx.fillStyle = colour;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const [t, sub] of runs(s)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    ctx.fillText(t, left, sub ? y + size * 0.3 : y);
    left += ctx.measureText(t).width;
  }
}

/** Where a label's middle goes, given where it would go and its width. */
type Clear = (x: number, y: number, width: number) => number;

/** A label placed just beyond a point in a direction (dx, dy), clear of it whichever way it points. Returns the room it takes. */
function labelAt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, dx: number, dy: number, size: number, colour: string, clear: Clear, scene: Layout): Rect {
  const w = textWidth(ctx, s, size);
  const gap = 10;
  let cx = x + dx * (gap + w / 2);
  let cy = y + dy * (gap + size * 0.6);
  cx = clear(cx, cy, w);
  // Where the picture's edge pushes it back towards the point, it gives way sideways: over or under it, or beside it.
  const [px, py] = keepIn(scene, cx, cy, w, size);
  const over = size * 0.6 + 8;
  const beside = w / 2 + gap;
  if (px !== cx) cy += (dy > 0 ? 1 : -1) * Math.min(Math.abs(px - cx), Math.max(0, over - Math.abs(cy - y)));
  if (py !== cy) cx += (dx > 0 ? 1 : -1) * Math.min(Math.abs(py - cy) * 5, Math.max(0, beside - Math.abs(cx - x)));
  [cx, cy] = keepIn(scene, cx, cy, w, size);
  text(ctx, s, cx, cy, "center", size, colour);
  return { x0: cx - w / 2, y0: cy - size * 0.6, x1: cx + w / 2, y1: cy + size * 0.6 };
}

/** The middle of a label `w` wide, moved if it has to be so that the whole label is in the picture. */
function keepIn(scene: Layout, x: number, y: number, w: number, size: number): [number, number] {
  const across = w / 2 + 6;
  const up = size * 0.6 + 3;
  return [Math.min(scene.w - across, Math.max(across, x)), Math.min(scene.h - up, Math.max(up, y))];
}

function arrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string, opts: { width?: number; dashed?: boolean; head?: number } = {}) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const head = Math.min(opts.head ?? 14, len * 0.6);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = opts.width ?? 3;
  ctx.lineCap = "round";
  ctx.setLineDash(opts.dashed ? [9, 6] : []);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - ux * head * 0.8, y2 - uy * head * 0.8);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * head - uy * head * 0.45, y2 - uy * head + ux * head * 0.45);
  ctx.lineTo(x2 - ux * head + uy * head * 0.45, y2 - uy * head - ux * head * 0.45);
  ctx.closePath();
  ctx.fill();
}

// ---------- the sketch ----------

/** Where things are in the sketch: metres to scene units, y up in metres and down on screen. */
export interface Layout {
  scale: number;
  ox: number;
  oy: number;
  /** The scene's size, in its units: the sketch's, or the small one's. */
  w: number;
  h: number;
}

/** The slope's direction (up the slope) and its outward normal, in metres with y up. */
function axes(p: SlopeParams) {
  const t = rad(p.angle);
  return { u: { x: Math.cos(t), y: Math.sin(t) }, n: { x: -Math.sin(t), y: Math.cos(t) } };
}

const BLOCK_H = 0.3;

/**
 * The pulley's centre and radius, in metres: at the top of the slope, its top level with the string. On a steep slope it
 * is bigger, so that the hanging mass clears the slope's upright side.
 */
function pulleyAt(p: SlopeParams) {
  const { u, n } = axes(p);
  const top = { x: p.length * u.x, y: p.length * u.y };
  const r = Math.max(0.12, (HANG_BOX / 2 + 0.04 + (BLOCK_H / 2) * u.y - 0.18 * u.x) / (1 + u.y));
  return { x: top.x + u.x * 0.18 + n.x * (BLOCK_H / 2 - r), y: top.y + u.y * 0.18 + n.y * (BLOCK_H / 2 - r), r };
}

/**
 * Is the applied force nearly straight into or out of the slope? Then it is drawn on the block's outer face: on an end
 * it would run along the block's edge.
 */
function onOuterFace(p: SlopeParams): boolean {
  return p.setup === "block" && p.force > 0 && Math.abs(p.forceAngle) > 70;
}

/** Fit the slope (and the hanging mass's travel) into the sketch, or into the small one. */
export function layoutFor(p: SlopeParams, small = false): Layout {
  const W = small ? SMALL_SKETCH_W : SKETCH_W;
  const H = small ? SMALL_SKETCH_H : SKETCH_H;
  const { u } = axes(p);
  const xs = [-0.5, p.length * u.x + 0.5];
  const ys = [-0.15, p.length * u.y + 0.55];
  if (p.setup === "pulley") {
    const c = pulleyAt(p);
    xs.push(c.x + c.r + HANG_BOX / 2 + 0.35);
    ys.push(-FLOOR - 0.1, c.y + c.r + 0.2);
  }
  if (p.setup === "block" && p.force > 0) ys.push(p.length * u.y + (onOuterFace(p) ? 1.2 : 0.9));
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const margin = small ? 20 : 40;
  // Beside the hanging mass its label needs more room than the small sketch's margin.
  const beside = small && p.setup === "pulley" ? 50 : 0;
  const scale = Math.min((W - 2 * margin - beside) / w, (H - 2 * margin) / h);
  const ox = (W - beside - w * scale) / 2 - Math.min(...xs) * scale;
  const oy = (H + h * scale) / 2 + Math.min(...ys) * scale;
  return { scale, ox, oy, w: W, h: H };
}

/** Ease one layout towards another (the sketch glides as the angle changes). */
export function easeLayout(from: Layout, to: Layout, k: number): Layout {
  return { ...to, scale: from.scale + (to.scale - from.scale) * k, ox: from.ox + (to.ox - from.ox) * k, oy: from.oy + (to.oy - from.oy) * k };
}

export function drawSketch(ctx: CanvasRenderingContext2D, p: SlopeParams, m: Motion, f: Forces, L: Layout, look: SketchLook) {
  const S = (x: number, y: number) => ({ x: L.ox + x * L.scale, y: L.oy - y * L.scale });
  const { u, n } = axes(p);
  const theta = rad(p.angle);
  const ink = INK;
  const screen = look.screen;
  const phone = L.w < SKETCH_W;
  const lesser = phone ? 16 : 15;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // The bench, and under a pulley the floor the hanging mass falls to.
  const top = { x: p.length * u.x, y: p.length * u.y };
  // The angle's arc, at the bottom of the slope: the bench goes on at least as far.
  const arc = Math.min(70, p.length * L.scale * 0.22);
  const benchL = S(-0.5, 0);
  const benchR = S(p.setup === "pulley" ? top.x : Math.max(top.x + 0.5, (arc + 12) / L.scale), 0);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(benchL.x, benchL.y);
  ctx.lineTo(benchR.x, benchR.y);
  ctx.stroke();
  // Hatching under the bench.
  ctx.lineWidth = 1.2;
  for (let x = benchL.x + 8; x < benchR.x; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, benchL.y);
    ctx.lineTo(x - 8, benchL.y + 8);
    ctx.stroke();
  }
  if (p.setup === "pulley") {
    const edgeTop = S(top.x, 0);
    const edgeBottom = S(top.x, -FLOOR);
    const floorR = S(top.x + 1.2, -FLOOR);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(edgeTop.x, edgeTop.y);
    ctx.lineTo(edgeBottom.x, edgeBottom.y);
    ctx.lineTo(floorR.x, floorR.y);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let x = edgeBottom.x + 8; x < floorR.x; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, edgeBottom.y);
      ctx.lineTo(x - 8, edgeBottom.y + 8);
      ctx.stroke();
    }
  }

  // The slope.
  const b0 = S(0, 0);
  const b1 = S(top.x, 0);
  const b2 = S(top.x, top.y);
  ctx.beginPath();
  ctx.moveTo(b0.x, b0.y);
  ctx.lineTo(b1.x, b1.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.closePath();
  ctx.fillStyle = screen ? "#eef1f5" : "#fff";
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  if (p.angle >= MAX_ANGLE && p.setup === "block") {
    // Upright, it is a wall: hatched behind, as the bench is underneath.
    ctx.lineWidth = 1.2;
    for (let y = b2.y + 8; y < b0.y; y += 14) {
      ctx.beginPath();
      ctx.moveTo(b2.x, y);
      ctx.lineTo(b2.x + 8, y - 8);
      ctx.stroke();
    }
  }
  if (!look.question || look.angleValue) {
    // The angle, at the bottom.
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(b0.x, b0.y, arc, -theta, 0);
    ctx.stroke();
    if (p.setup === "pulley" && b0.x + arc > b1.x) {
      // Past the bench's edge, the arc ends on a dashed line.
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(b1.x, b1.y);
      ctx.lineTo(b0.x + arc + 12, b1.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  {
    const mid = theta / 2;
    const label = look.angleValue ? `${trim(p.angle, 1)}°` : "θ";
    const up = Math.sin(mid) * (arc + 16);
    const x = b0.x + Math.cos(mid) * (arc + 16) + 8;
    // Nothing strikes it through: on a nearly level slope it goes under the bench, on a steep one past the upright side.
    const struck = b1.x > x - 5 && b1.x < x + textWidth(ctx, label, 18) + 5;
    text(ctx, label, struck ? b1.x + 7 : x, up > 10 ? b0.y - up : b0.y + 24, "left", 18, ink);
  }

  // The block: a rectangle standing on the slope at m.x.
  const foot = { x: m.x * u.x, y: m.x * u.y };
  const centre = { x: foot.x + n.x * (BLOCK_H / 2), y: foot.y + n.y * (BLOCK_H / 2) };
  const corner = (along: number, out: number) => S(foot.x + u.x * along + n.x * out, foot.y + u.y * along + n.y * out);
  const hb = BLOCK_LENGTH / 2;
  // The side of the block on which the applied force's angle is marked: 1 up the slope, −1 down it.
  const side = (p.forceDir === "up") === (p.forceAngle >= 0) ? 1 : -1;
  // On a steep slope a label beside the block moves out, so that it doesn't run over the slope or the string.
  const string = p.setup === "pulley" ? (BLOCK_H / 2) * L.scale : 0;
  const clear: Clear = (x, y, width) => (p.angle > 60 ? Math.min(x, b0.x + (b0.y - y - 9) / Math.tan(theta) - string - 10 - width / 2) : x);
  const blockPts = [corner(-hb, 0), corner(hb, 0), corner(hb, BLOCK_H), corner(-hb, BLOCK_H)];

  // The string and the hanging mass.
  if (p.setup === "pulley") {
    const c = pulleyAt(p);
    const pc = S(c.x, c.y);
    const rPx = c.r * L.scale;
    // The bracket holding the pulley to the top of the slope.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b2.x, b2.y);
    ctx.lineTo(pc.x, pc.y);
    ctx.stroke();
    const hangTop = S(c.x + c.r, c.y - hangDepth(p, m));
    if (!m.cut) {
      // Block to the top of the pulley, round it, and down to the hanging mass.
      const anchor = S(centre.x + u.x * hb, centre.y + u.y * hb);
      const tangent = S(c.x + n.x * c.r, c.y + n.y * c.r);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(tangent.x, tangent.y);
      ctx.arc(pc.x, pc.y, rPx, -(Math.PI / 2 + theta), 0);
      ctx.lineTo(hangTop.x, hangTop.y);
      ctx.stroke();
    } else {
      // Cut: a loose end on the block.
      const anchor = S(centre.x + u.x * hb, centre.y + u.y * hb);
      const end = S(centre.x + u.x * (hb + 0.15), centre.y + u.y * (hb + 0.15) - 0.05);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(pc.x, pc.y, rPx, 0, Math.PI * 2);
    ctx.fillStyle = screen ? "#fff" : "#fff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pc.x, pc.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    const box = HANG_BOX * L.scale;
    const hx = hangTop.x - box / 2;
    ctx.fillStyle = screen ? "#fde2c8" : "#fff";
    ctx.fillRect(hx, hangTop.y, box, box);
    ctx.lineWidth = 2;
    ctx.strokeRect(hx, hangTop.y, box, box);
    text(ctx, `${trim(p.hangingMass)} kg`, hangTop.x + box / 2 + 8, hangTop.y + box / 2, "left", 17, ink);
  }

  ctx.beginPath();
  blockPts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.closePath();
  ctx.fillStyle = screen ? "#d7e3f4" : "#fff";
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const bc = S(centre.x, centre.y);
  const mass = `${trim(p.mass)} kg`;
  const width = textWidth(ctx, mass, 16, "700");
  const block = BLOCK_LENGTH * L.scale;
  // On a steep slope the block is narrow: a mass too wide for it is written along it, smaller if it has to be.
  const along = p.angle > (phone ? 40 : 60) && (width / 2 + 3) * Math.sin(theta) + 6 * Math.cos(theta) > (BLOCK_H / 2) * L.scale;
  const size = along ? Math.min(16, Math.max(phone ? 15 : 12, (16 * (block - 8)) / width)) : 16;
  // On a phone a long slope's block is small: a mass that would cover it is written over it instead, further down.
  const over = phone && (width * size) / 16 > block;
  // What is written round the block, for the velocity's label to stay clear of.
  const taken: Rect[] = [];
  if (!over) {
    ctx.save();
    ctx.translate(bc.x, bc.y);
    if (along) ctx.rotate(-theta);
    text(ctx, mass, 0, 0, "center", size, ink, "700");
    ctx.restore();
    const long = (width * size) / 32;
    const turn = along ? theta : 0;
    const w = long * Math.cos(turn) + size * 0.4 * Math.sin(turn);
    const h = long * Math.sin(turn) + size * 0.4 * Math.cos(turn);
    taken.push({ x0: bc.x - w, y0: bc.y - h, x1: bc.x + w, y1: bc.y + h });
  }

  // The applied force: drawn as a pull from the leading face, or — tilted into
  // the slope — as a push onto the trailing face; nearly straight in or out, on
  // the outer face.
  let forceLabel: Rect | null = null;
  if (p.setup === "block" && p.force > 0) {
    const sign = p.forceDir === "up" ? 1 : -1;
    const a = rad(p.forceAngle);
    const d = { x: sign * u.x * Math.cos(a) + n.x * Math.sin(a), y: sign * u.y * Math.cos(a) + n.y * Math.sin(a) };
    const len = 0.75;
    const pulling = p.forceAngle >= 0;
    // On the outer face it moves to one side when the normal force, which would lie on it, is drawn too.
    const at = onOuterFace(p) ? { u: look.forces && screen ? side * 0.15 : 0, n: BLOCK_H / 2 } : { u: side * hb, n: 0 };
    const face = { x: centre.x + u.x * at.u + n.x * at.n, y: centre.y + u.y * at.u + n.y * at.n };
    const from = pulling ? face : { x: face.x - d.x * len, y: face.y - d.y * len };
    const to = pulling ? { x: face.x + d.x * len, y: face.y + d.y * len } : face;
    const A = S(from.x, from.y);
    const B = S(to.x, to.y);
    const colour = screen ? COLOURS.applied : ink;
    arrow(ctx, A.x, A.y, B.x, B.y, colour, { width: 3 });
    const label = look.question ? "F" : `F = ${trim(p.force)} N`;
    const ux = (B.x - A.x) / Math.hypot(B.x - A.x, B.y - A.y);
    const uy = (B.y - A.y) / Math.hypot(B.x - A.x, B.y - A.y);
    if (pulling) forceLabel = labelAt(ctx, label, B.x, B.y, ux, uy, 18, colour, clear, L);
    else forceLabel = labelAt(ctx, label, A.x, A.y, -ux, -uy, 18, colour, clear, L);
    taken.push(forceLabel);
    // On a phone the writing is closer to the arrow: the velocity's label stays off that, too.
    if (phone) for (const k of [0, 0.25, 0.5, 0.75, 1]) taken.push({ x0: A.x + (B.x - A.x) * k - 4, y0: A.y + (B.y - A.y) * k - 4, x1: A.x + (B.x - A.x) * k + 4, y1: A.y + (B.y - A.y) * k + 4 });
    if (Math.abs(p.forceAngle) > 0.05) {
      // The angle to the slope, at the face: a dashed line along the slope and an arc.
      const O = S(face.x, face.y);
      const out = pulling ? 1 : -1;
      const along = S(face.x + u.x * sign * len * out, face.y + u.y * sign * len * out);
      const ray = pulling ? B : A;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(O.x, O.y);
      ctx.lineTo(along.x, along.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const r = 0.42 * L.scale;
      let base = Math.atan2(along.y - O.y, along.x - O.x);
      let tip = Math.atan2(ray.y - O.y, ray.x - O.x);
      if (Math.abs(tip - base) > Math.PI) {
        if (tip < base) tip += 2 * Math.PI;
        else base += 2 * Math.PI;
      }
      ctx.beginPath();
      ctx.arc(O.x, O.y, r, Math.min(base, tip), Math.max(base, tip));
      ctx.stroke();
      const mid = (base + tip) / 2;
      const degrees = `${trim(Math.abs(p.forceAngle), 1)}°`;
      const w = textWidth(ctx, degrees, lesser);
      const [x, y] = keepIn(L, O.x + Math.cos(mid) * (r + 20), O.y + Math.sin(mid) * (r + 14), w, lesser);
      text(ctx, degrees, x, y, "center", lesser, ink);
      taken.push({ x0: x - w / 2, y0: y - lesser * 0.6, x1: x + w / 2, y1: y + lesser * 0.6 });
    }
  }

  if (over) {
    // The mass over the block: to one side if a force is drawn there, and further along if that force's label is.
    const crossed = (p.setup === "block" && p.force > 0) || (look.forces && screen);
    const rise = (BLOCK_H / 2) * L.scale + 13;
    const spot = (d: number) => ({ x: bc.x + u.x * d + n.x * rise, y: bc.y - u.y * d - n.y * rise });
    const w = (width / 2) * u.x + 8 * u.y;
    const h = (width / 2) * u.y + 8 * u.x;
    let d = crossed ? -side * (width / 2 + 8) : 0;
    for (let k = 0; k < 8 && forceLabel; k++, d -= side * 12) {
      const { x, y } = spot(d);
      if (!overlaps({ x0: x - w, y0: y - h, x1: x + w, y1: y + h }, forceLabel)) break;
    }
    ctx.save();
    ctx.translate(spot(d).x, spot(d).y);
    ctx.rotate(-theta);
    text(ctx, mass, 0, 0, "center", 16, ink, "700");
    ctx.restore();
  }

  // The forces on the block, from its centre (on screen, when asked).
  if (look.forces && screen) {
    const arrows = fbdArrows(p, f, false);
    const longest = Math.max(1e-9, ...arrows.map((a) => a.size));
    for (const a of arrows) {
      const len = Math.max(0.12, (a.size / longest) * 0.9) * L.scale;
      arrow(ctx, bc.x, bc.y, bc.x + a.dir.x * len, bc.y - a.dir.y * len, a.colour, { width: 2.5, dashed: a.dashed, head: 11 });
    }
    ctx.beginPath();
    ctx.arc(bc.x, bc.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
  }

  // The velocity, above the block.
  if (look.velocity && screen && Math.abs(m.v) > 1e-6) {
    const lift = BLOCK_H + 0.22 + (over ? 18 / L.scale : 0);
    // Clear of a force on the outer face, and of its angle.
    const aside = onOuterFace(p) ? -0.4 * side : 0;
    const along = (d: number) => S((m.x + aside + d) * u.x + n.x * lift, (m.x + aside + d) * u.y + n.y * lift);
    const start = along(-0.25 * Math.sign(m.v));
    const end = along(0.25 * Math.sign(m.v));
    arrow(ctx, start.x, start.y, end.x, end.y, COLOURS.net, { width: 2.5, head: 11 });
    if (!look.question) {
      const label = `v = ${n2(Math.abs(m.v))} m·s⁻¹`;
      const w = textWidth(ctx, label, lesser);
      const half = lesser * 0.6;
      const above = Math.min(start.y, end.y) - 18;
      // On a steep slope it stays outside a mass written over the block, too.
      const x = clear((start.x + end.x) / 2, above, w) - (over && p.angle > 40 ? w / 2 : 0);
      // Where something is already, a step beside it (on a phone), else over it, or under it at the picture's top.
      const wanted: Array<[number, number]> = [[x, above]];
      if (phone) for (const by of [8, 16, 24, 32, 40]) wanted.push([x - by, above], [x + by, above]);
      wanted.push(...taken.map((t): [number, number] => [x, Math.min(above, t.y0 - half - 3)]), ...taken.map((t): [number, number] => [x, t.y1 + half + 3]));
      const spots = wanted.map(([sx, sy]) => keepIn(L, sx, sy, w, lesser));
      const free = ([sx, sy]: [number, number]) => !taken.some((t) => overlaps({ x0: sx - w / 2, y0: sy - half, x1: sx + w / 2, y1: sy + half }, t));
      const [vx, vy] = spots.find(free) ?? spots[0];
      text(ctx, label, vx, vy, "center", lesser, COLOURS.net);
    }
  }
}

// ---------- free-body diagrams ----------

export interface FbdArrow {
  key: string;
  /** Unit direction, y up. */
  dir: { x: number; y: number };
  size: number;
  label: string;
  colour: string;
  dashed: boolean;
}

/**
 * The arrows of the block's free-body diagram, in the order they are drawn.
 * `resolved` adds the weight's components (dashed) and, for a force at an
 * angle, the applied force's.
 */
export function fbdArrows(p: SlopeParams, f: Forces, resolved: boolean, labels: LabelStyle = "symbols", sizes = false): FbdArrow[] {
  const { u, n } = axes(p);
  const words = labels === "words";
  const named = (sym: string, word: string, size: number) => (words ? word : sym) + (sizes ? ` = ${n2(size)} N` : "");
  const out: FbdArrow[] = [];
  const push = (key: string, dir: { x: number; y: number }, size: number, label: string, colour: string, dashed = false) => {
    if (size > 1e-9) out.push({ key, dir, size, label, colour, dashed });
  };
  push("weight", { x: 0, y: -1 }, f.weight, named("F_g", "weight", f.weight), COLOURS.weight);
  if (f.state !== "lifted") push("normal", n, f.normal, named("F_N", "normal force", f.normal), COLOURS.normal);
  if (Math.abs(f.friction) > 1e-9) {
    const s = Math.sign(f.friction);
    push("friction", { x: u.x * s, y: u.y * s }, Math.abs(f.friction), named("F_f", f.isStatic ? "static friction" : "kinetic friction", Math.abs(f.friction)), COLOURS.friction);
  }
  if (p.setup === "block" && p.force > 0) {
    const sign = p.forceDir === "up" ? 1 : -1;
    const a = rad(p.forceAngle);
    push("applied", { x: sign * u.x * Math.cos(a) + n.x * Math.sin(a), y: sign * u.y * Math.cos(a) + n.y * Math.sin(a) }, p.force, named("F", "applied force", p.force), COLOURS.applied);
  }
  if (f.tension > 1e-9) push("tension", u, f.tension, named("T", "tension", f.tension), COLOURS.tension);
  if (resolved) {
    push("weightPar", { x: -u.x, y: -u.y }, f.weightPar, `F_g sin θ${sizes ? ` = ${n2(f.weightPar)} N` : ""}`, COLOURS.weight, true);
    push("weightPerp", { x: -n.x, y: -n.y }, f.weightPerp, `F_g cos θ${sizes ? ` = ${n2(f.weightPerp)} N` : ""}`, COLOURS.weight, true);
    if (p.setup === "block" && p.force > 0 && Math.abs(p.forceAngle) > 0.05) {
      const sign = Math.sign(f.forcePar) || 1;
      push("appliedPar", { x: u.x * sign, y: u.y * sign }, Math.abs(f.forcePar), `F cos ${trim(Math.abs(p.forceAngle), 1)}°${sizes ? ` = ${n2(Math.abs(f.forcePar))} N` : ""}`, COLOURS.applied, true);
      const s2 = Math.sign(f.forcePerp) || 1;
      push("appliedPerp", { x: n.x * s2, y: n.y * s2 }, Math.abs(f.forcePerp), `F sin ${trim(Math.abs(p.forceAngle), 1)}°${sizes ? ` = ${n2(Math.abs(f.forcePerp))} N` : ""}`, COLOURS.applied, true);
    }
  }
  return out;
}

export interface FbdLook {
  screen: boolean;
  labels: LabelStyle;
  sizes: boolean;
  /** One diagram shrunk into teacher mode's sheet: longer arrows and bigger writing, to read from the back. */
  big?: boolean;
}

type Rect = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** What a diagram's label keeps clear of: the other labels, and the dot and the arrows (sampled as small squares along them). */
interface Taken {
  labels: Rect[];
  lines: Rect[];
}

/**
 * Put a label just beyond an arrow's tip, inside the diagram's box and clear
 * of what is already there: if its first place is taken it slides sideways, a
 * step at a time either way, until it is clear. If that isn't enough, it gets
 * the best of many places, also further out, back beside the arrow or written
 * smaller: off the other labels, near its arrow, and across no arrow if it can.
 */
function placeLabel(
  ctx: CanvasRenderingContext2D,
  s: string,
  tip: { x: number; y: number },
  dir: { x: number; y: number },
  box: Rect,
  taken: Taken,
  size: number,
  colour: string,
) {
  const put = (r: Rect, at: number) => {
    taken.labels.push(r);
    text(ctx, s, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, "center", at, colour);
  };
  /** The place `side` to the side of the first one and `out` beyond it, for writing of size `at`. */
  const place = (side: number, out: number, at: number): Rect => {
    const w = textWidth(ctx, s, at);
    const h = at * 1.25;
    let cx = tip.x + dir.x * (10 + w / 2 + out) - dir.y * side;
    let cy = tip.y + dir.y * (8 + h / 2 + out) + dir.x * side;
    cx = Math.min(box.x1 - w / 2 - 4, Math.max(box.x0 + w / 2 + 4, cx));
    cy = Math.min(box.y1 - h / 2 - 2, Math.max(box.y0 + h / 2 + 2, cy));
    return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
  };
  const step = (k: number) => (k % 2 ? 1 : -1) * Math.ceil(k / 2);
  const over = (r: Rect, others: Rect[]) => others.filter((q) => overlaps(q, r)).length;
  const h = size * 1.25;
  for (let k = 0; k < 13; k++) {
    const r = place(step(k) * h, 0, size);
    if (!over(r, taken.labels) && !over(r, taken.lines)) return put(r, size);
  }
  const first = place(0, 0, size);
  let best = first;
  let bestSize = size;
  let least = Infinity;
  for (const at of [size, Math.round(size * 0.8)]) {
    for (const row of [0, 1, -1, 2, -2]) {
      for (let k = 0; k < 31; k++) {
        const r = place(step(k) * 14, row * h, at);
        const far = Math.hypot(r.x0 + r.x1 - first.x0 - first.x1, r.y0 + r.y1 - first.y0 - first.y1) / 2;
        const cost = 100 * over(r, taken.labels) + 4 * over(r, taken.lines) + 0.15 * far + (at < size ? 8 : 0);
        if (cost < least) [best, bestSize, least] = [r, at, cost];
      }
    }
  }
  put(best, bestSize);
}

const FBD_LABEL = 19;

/** One free-body diagram in a box: a dot, the arrows to a common scale, a title and the slope's axes when resolved. */
function drawFbd(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  title: string,
  arrows: FbdArrow[],
  perPx: number,
  look: FbdLook,
  slopeAxes: { u: { x: number; y: number }; n: { x: number; y: number } } | null,
) {
  const cx = box.x + box.w / 2;
  const k = look.big ? 1.45 : 1;
  const cy = box.y + box.h / 2 + (look.big ? 0 : 12);
  // Big, the picker above it names the diagram.
  if (!look.big) text(ctx, title, box.x + 14, box.y + 20, "left", 18, look.screen ? "#37474f" : INK, "700");
  if (slopeAxes) {
    // Dashed axes along and across the slope.
    ctx.strokeStyle = "#9aa4ae";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    for (const d of [slopeAxes.u, slopeAxes.n]) {
      ctx.beginPath();
      ctx.moveTo(cx - d.x * 150 * k, cy + d.y * 150 * k);
      ctx.lineTo(cx + d.x * 150 * k, cy - d.y * 150 * k);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  // Two solid forces the same way (the tension and the floor's push on a landed mass): a bigger dot, and the two
  // arrows side by side, each leaving the dot, not one on top of the other.
  const same = (p: FbdArrow, q: FbdArrow) => !p.dashed && !q.dashed && Math.abs(p.dir.x - q.dir.x) + Math.abs(p.dir.y - q.dir.y) < 1e-6;
  const paired = arrows.map((a) => arrows.filter((b) => same(a, b)));
  const dot = (paired.some((g) => g.length > 1) ? 13 : 7) * k;
  const tips = arrows.map((a, i) => {
    const len = Math.max(16, (a.size / perPx) * k);
    const group = paired[i];
    const off = group.length > 1 ? (group.indexOf(a) - (group.length - 1) / 2) * 12 * k : 0;
    // On the screen, y down: the direction (dx, dy) and a perpendicular to it (px, py).
    const dx = a.dir.x;
    const dy = -a.dir.y;
    const px = -dy;
    const py = dx;
    const out = Math.sqrt(Math.max(0, dot * dot - off * off));
    const x0 = cx + px * off + dx * out;
    const y0 = cy + py * off + dy * out;
    return { a, x0, y0, x: x0 + dx * len, y: y0 + dy * len };
  });
  for (const { a, x0, y0, x, y } of tips) {
    arrow(ctx, x0, y0, x, y, look.screen ? a.colour : INK, { width: (a.dashed ? 2.4 : 3.2) * k, dashed: a.dashed, head: 13 * k });
  }
  ctx.beginPath();
  ctx.arc(cx, cy, dot, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  // Labels last, solid ones first so the forces keep the best places.
  const area = { x0: box.x, y0: box.y + (look.big ? 4 : 34), x1: box.x + box.w, y1: box.y + box.h };
  // Keep labels off the dot and off every arrow's shaft (sampled as small squares along it).
  const taken: Taken = { labels: [], lines: [{ x0: cx - dot - 2, y0: cy - dot - 2, x1: cx + dot + 2, y1: cy + dot + 2 }] };
  for (const { x0, y0, x, y } of tips) {
    const len = Math.hypot(x - x0, y - y0);
    for (let d = 7; d < len; d += 10) {
      const px = x0 + ((x - x0) / len) * d;
      const py = y0 + ((y - y0) / len) * d;
      taken.lines.push({ x0: px - 3, y0: py - 3, x1: px + 3, y1: py + 3 });
    }
  }
  for (const { a, x, y } of [...tips].sort((p, q) => Number(p.a.dashed) - Number(q.a.dashed))) {
    placeLabel(ctx, a.label, { x, y }, { x: a.dir.x, y: -a.dir.y }, area, taken, Math.round(FBD_LABEL * k), look.screen ? a.colour : INK);
  }
}

/** The diagrams' arrows, all to one scale, so the relative sizes of the forces are right. */
function fbdSet(p: SlopeParams, f: Forces, look: FbdLook) {
  const plain = fbdArrows(p, f, false, look.labels, look.sizes);
  const resolved = fbdArrows(p, f, true, look.labels, look.sizes);
  const hanging: FbdArrow[] = [];
  const words = look.labels === "words";
  if (p.setup === "pulley") {
    const w2 = f.hangingWeight;
    hanging.push({ key: "w2", dir: { x: 0, y: -1 }, size: w2, label: (words ? "weight" : "F_g") + (look.sizes ? ` = ${n2(w2)} N` : ""), colour: COLOURS.weight, dashed: false });
    if (f.tension > 1e-9) hanging.push({ key: "t2", dir: { x: 0, y: 1 }, size: f.tension, label: (words ? "tension" : "T") + (look.sizes ? ` = ${n2(f.tension)} N` : ""), colour: COLOURS.tension, dashed: false });
    const floor = f.floorNormal ?? 0;
    if (floor > 1e-9) hanging.push({ key: "n2", dir: { x: 0, y: 1 }, size: floor, label: (words ? "normal force" : "F_N") + (look.sizes ? ` = ${n2(floor)} N` : ""), colour: COLOURS.normal, dashed: false });
  }
  const longest = Math.max(1e-9, ...[...resolved, ...hanging].map((a) => a.size));
  return { plain, resolved, hanging, perPx: longest / 120 };
}

function hangingTitle(f: Forces, m: Motion): string {
  return f.floorNormal !== undefined ? "The hanging mass (on the floor)" : m.cut ? "The hanging mass (falling)" : "The hanging mass";
}

/** One of the diagrams: the block, the block resolved along the slope, or the hanging mass. */
export type FbdPick = "block" | "resolved" | "hanging";

/**
 * One free-body diagram on its own, in a box FBD_PANEL_W × FBD_PANEL_H: for
 * teacher mode's sheet. Drawn to the same scale as the set, so switching
 * between them keeps each force's length.
 */
export function drawOneFbd(ctx: CanvasRenderingContext2D, p: SlopeParams, f: Forces, m: Motion, look: FbdLook, pick: FbdPick) {
  const set = fbdSet(p, f, look);
  const box = { x: 0, y: 0, w: FBD_PANEL_W, h: FBD_PANEL_H };
  if (pick === "hanging" && p.setup === "pulley") drawFbd(ctx, box, hangingTitle(f, m), set.hanging, set.perPx, look, null);
  else if (pick === "resolved") drawFbd(ctx, box, "Resolved along the slope", set.resolved, set.perPx, look, axes(p));
  else drawFbd(ctx, box, "The block", set.plain, set.perPx, look, null);
}

/**
 * The free-body diagrams side by side (or one above the other): the block,
 * the block with the weight resolved along the slope, and (with a pulley) the
 * hanging mass — all to one scale, so the relative sizes of the forces are right.
 */
export function drawFbds(ctx: CanvasRenderingContext2D, p: SlopeParams, f: Forces, m: Motion, look: FbdLook, arrangement: Arrangement = "row") {
  const { plain, resolved, hanging, perPx } = fbdSet(p, f, look);
  const boxes = [0, 1, 2].map((i) =>
    arrangement === "row"
      ? { x: i * FBD_PANEL_W, y: 0, w: FBD_PANEL_W, h: FBD_PANEL_H }
      : { x: 0, y: i * FBD_COLUMN_H, w: FBD_PANEL_W, h: FBD_COLUMN_H },
  );
  drawFbd(ctx, boxes[0], "The block", plain, perPx, look, null);
  drawFbd(ctx, boxes[1], "Resolved along the slope", resolved, perPx, look, axes(p));
  if (p.setup === "pulley") drawFbd(ctx, boxes[2], hangingTitle(f, m), hanging, perPx, look, null);
  // Dividers.
  const panels = p.setup === "pulley" ? 3 : 2;
  ctx.strokeStyle = "#d5dbe1";
  ctx.lineWidth = 1;
  for (let i = 1; i < panels; i++) {
    ctx.beginPath();
    if (arrangement === "row") {
      ctx.moveTo(i * FBD_PANEL_W, 12);
      ctx.lineTo(i * FBD_PANEL_W, FBD_PANEL_H - 12);
    } else {
      ctx.moveTo(12, i * FBD_COLUMN_H);
      ctx.lineTo(FBD_PANEL_W - 12, i * FBD_COLUMN_H);
    }
    ctx.stroke();
  }
}

// ---------- the v–t graph ----------

export interface Sample {
  t: number;
  v: number;
}

/** Velocity against time so far, up the slope positive. */
export function drawGraph(ctx: CanvasRenderingContext2D, samples: Sample[], screen: boolean, hideValues: boolean, small = false) {
  // Small: teacher mode's sheet, where the canvas is shrunk, so the writing is bigger in scene units.
  const W = small ? SMALL_GRAPH_W : GRAPH_W;
  const H = small ? SMALL_GRAPH_H : GRAPH_H;
  const k = small ? 1.5 : 1;
  const left = 78 * k;
  const right = W - 24;
  const topY = 26;
  const bottom = H - 46 * k;
  const tMax = Math.max(2, ...samples.map((s) => s.t));
  const vs = samples.map((s) => s.v);
  const tScale: Scale = niceScale(0, tMax, true, small ? 5 : 8);
  const vScale: Scale = niceScale(Math.min(-0.5, ...vs), Math.max(0.5, ...vs), true, 5);
  const X = (t: number) => left + ((t - tScale.min) / (tScale.max - tScale.min)) * (right - left);
  const Y = (v: number) => bottom - ((v - vScale.min) / (vScale.max - vScale.min)) * (bottom - topY);
  ctx.strokeStyle = "#e3e7eb";
  ctx.lineWidth = 1;
  ctx.font = `${Math.round(13 * k)}px ${FONT}`;
  ctx.fillStyle = "#5f6b76";
  for (const t of tickValues(tScale)) {
    ctx.beginPath();
    ctx.moveTo(X(t), topY);
    ctx.lineTo(X(t), bottom);
    ctx.stroke();
    if (!hideValues) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(formatTick(t, tScale.step), X(t), bottom + 6 * k);
    }
  }
  for (const v of tickValues(vScale)) {
    ctx.beginPath();
    ctx.moveTo(left, Y(v));
    ctx.lineTo(right, Y(v));
    ctx.stroke();
    if (!hideValues) {
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(formatTick(v, vScale.step), left - 8 * k, Y(v));
    }
  }
  // Axes: the time axis along v = 0.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(left, topY - 8);
  ctx.lineTo(left, bottom);
  ctx.moveTo(left, Y(0));
  ctx.lineTo(right + 8, Y(0));
  ctx.stroke();
  text(ctx, "t (s)", right, bottom + 30 * k, "right", Math.round(14 * k), INK);
  ctx.save();
  ctx.translate(18 * k, (topY + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, small ? "v (m·s⁻¹), up +" : "v (m·s⁻¹), up the slope +", 0, 0, "center", Math.round(14 * k), INK);
  ctx.restore();
  if (samples.length > 1) {
    ctx.strokeStyle = screen ? "#1565c0" : INK;
    ctx.lineWidth = 2.5 * k;
    ctx.beginPath();
    samples.forEach((s, i) => (i ? ctx.lineTo(X(s.t), Y(s.v)) : ctx.moveTo(X(s.t), Y(s.v))));
    ctx.stroke();
  }
  if (screen && samples.length) {
    // Now: a gold dot on the latest point, as in teacher mode's other graphs.
    const last = samples[samples.length - 1];
    ctx.beginPath();
    ctx.arc(X(last.t), Y(last.v), 6 * k, 0, Math.PI * 2);
    ctx.fillStyle = "#d1ad53";
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

/** The hanging mass's starting depth, re-exported for the view's reset. */
export { hangStart };
