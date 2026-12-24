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
import { BLOCK_LENGTH, FLOOR, Forces, HANG_BOX, MAX_ANGLE, Motion, SlopeParams, forces, hangDepth, hangStart, landedForces } from "./slope";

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

type Spot = { x: number; y: number };
type Line = [Spot, Spot];

/** A place for a label: its middle, the room it takes (in a few boxes, if it is turned), and how far right of its first place and below it that is. */
interface Place extends Spot {
  room: Rect[];
  right: number;
  below: number;
}

const level = (x: number, y: number, w: number, size: number): Rect => ({ x0: x - w / 2, y0: y - size * 0.6, x1: x + w / 2, y1: y + size * 0.6 });

/** Places for a level label `w` wide: the first one, then others up to `reach` from it, each with the whole label in the picture. */
function placesRound(first: Spot, w: number, size: number, reach: number, scene: Layout): Place[] {
  const at = (dx: number, dy: number): Place => {
    const x = Math.min(scene.w - w / 2 - 6, Math.max(w / 2 + 6, first.x + dx));
    const y = Math.min(scene.h - size * 0.6 - 3, Math.max(size * 0.6 + 3, first.y + dy));
    return { x, y, room: [level(x, y, w, size)], right: x - first.x, below: y - first.y };
  };
  const places = [at(0, 0)];
  for (let out = 9; out <= reach; out += 9) for (let k = 0; k < 16; k++) places.push(at(out * Math.cos((k * Math.PI) / 8), out * Math.sin((k * Math.PI) / 8)));
  return places;
}

/** Whether a line goes through a box, or within 3 units of it. */
function crosses([a, b]: Line, r: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [start, by, low, high] of [[a.x, b.x - a.x, r.x0 - 3, r.x1 + 3], [a.y, b.y - a.y, r.y0 - 3, r.y1 + 3]]) {
    if (!by && (start < low || start > high)) return false;
    if (!by) continue;
    from = Math.max(from, Math.min((low - start) / by, (high - start) / by));
    to = Math.min(to, Math.max((low - start) / by, (high - start) / by));
  }
  return from < to;
}

/** Where each label was in the frame before, so that it doesn't hop about as the block moves. */
export type LastPlaces = Map<string, { right: number; below: number }>;

/**
 * Where a label goes: in its first place if that is whole in the picture, on none of the other labels and across none of
 * the lines in `free`; else in the best one, which is off the labels, across as few lines as it can be, and near both the
 * first one and the one it had.
 */
function choose(name: string, places: Place[], labels: Rect[], lines: Line[], free: Line[], last: LastPlaces): Place {
  const on = (p: Place) => labels.filter((q) => p.room.some((r) => overlaps(q, r))).length;
  const across = (p: Place, some: Line[]) => some.filter((l) => p.room.some((r) => crosses(l, r))).length;
  let [best] = places;
  if (best.right || best.below || on(best) || across(best, free)) {
    const was = last.get(name) ?? { right: 0, below: 0 };
    let least = Infinity;
    for (const p of places) {
      const near = 0.15 * Math.hypot(p.right, p.below) + Math.min(8, 0.1 * Math.hypot(p.right - was.right, p.below - was.below));
      if (near >= least) continue;
      const cost = 100 * on(p) + 12 * across(p, lines) + near;
      if (cost < least - 0.01) [best, least] = [p, cost];
    }
  }
  last.set(name, best);
  return best;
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
/** How long the applied force's arrow is drawn. */
const FORCE_LENGTH = 0.75;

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

/** The side of the block that the applied force and its angle are on: 1 up the slope, −1 down it. */
const forceSide = (p: SlopeParams) => ((p.forceDir === "up") === (p.forceAngle >= 0) ? 1 : -1);

/**
 * The applied force's arrow on a block at `x`: its end on the block, `aside` along the outer face if it acts there, and
 * its free end. It is drawn as a pull from the leading face, or — tilted into the slope — as a push onto the trailing
 * face; nearly straight in or out, on the outer face.
 */
function forceArrow(p: SlopeParams, x: number, aside = 0): { face: Spot; free: Spot } {
  const { u, n } = axes(p);
  const sign = p.forceDir === "up" ? 1 : -1;
  const a = rad(p.forceAngle);
  const d = { x: sign * u.x * Math.cos(a) + n.x * Math.sin(a), y: sign * u.y * Math.cos(a) + n.y * Math.sin(a) };
  const at = onOuterFace(p) ? { u: aside, n: BLOCK_H } : { u: (forceSide(p) * BLOCK_LENGTH) / 2, n: BLOCK_H / 2 };
  const face = { x: u.x * (x + at.u) + n.x * at.n, y: u.y * (x + at.u) + n.y * at.n };
  const long = p.forceAngle >= 0 ? FORCE_LENGTH : -FORCE_LENGTH;
  return { face, free: { x: face.x + d.x * long, y: face.y + d.y * long } };
}

/** A point of an arrow: its place in metres, and how far from there, in scene units, a corner of its head is. */
interface Reach {
  at: Spot;
  dx: number;
  dy: number;
}

/**
 * How far the arrows on the block reach, with the block at either end of the slope: the applied force's, and with the
 * forces shown in the picture theirs too, in every state the block can get into.
 */
function arrowReach(p: SlopeParams, forcesShown: boolean, small: boolean): Reach[] {
  const { u, n } = axes(p);
  const out: Reach[] = [];
  const add = (from: Spot, to: Spot, head: number) => {
    const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    // Its direction on the screen, where y runs downwards.
    const [ux, uy] = [(to.x - from.x) / long, (from.y - to.y) / long];
    out.push({ at: from, dx: 0, dy: 0 }, { at: to, dx: 0, dy: 0 });
    for (const w of [0.45, -0.45]) out.push({ at: to, dx: -ux * head - uy * head * w, dy: -uy * head + ux * head * w });
  };
  const states = forcesShown ? [0, 1, -1].flatMap((v) => [forces(p, { v, cut: false }), forces(p, { v, cut: true })]) : [];
  if (forcesShown && p.setup === "pulley") states.push(landedForces(p));
  for (const x of [BLOCK_LENGTH / 2, p.length - BLOCK_LENGTH / 2]) {
    if (p.setup === "block" && p.force > 0) {
      const { face, free } = forceArrow(p, x, forcesShown ? forceSide(p) * 0.15 : 0);
      if (p.forceAngle >= 0) add(face, free, 14);
      else add(free, face, 14);
    }
    // The velocity's arrow, above the block, either way, and higher over a mass that is written there.
    const lift = BLOCK_H + 0.22 + (forcesShown || small ? 0.3 : 0);
    const middle = x + (onOuterFace(p) ? -0.4 * forceSide(p) : 0);
    const over = (d: number) => ({ x: (middle + d) * u.x + n.x * lift, y: (middle + d) * u.y + n.y * lift });
    add(over(-0.25), over(0.25), 11);
    add(over(0.25), over(-0.25), 11);
    const centre = { x: x * u.x + n.x * (BLOCK_H / 2), y: x * u.y + n.y * (BLOCK_H / 2) };
    for (const f of states) {
      const arrows = fbdArrows(p, f, false);
      const longest = Math.max(1e-9, ...arrows.map((a) => a.size));
      for (const a of arrows) {
        const long = Math.max(0.12, (a.size / longest) * 0.9);
        add(centre, { x: centre.x + a.dir.x * long, y: centre.y + a.dir.y * long }, 11);
      }
    }
  }
  return out;
}

/**
 * Fit the slope (and the hanging mass's travel) into the sketch, or into the small one. Where an arrow on the block
 * would still run out of the picture, the slope is drawn as much smaller, or moved as far over, as the arrow needs.
 */
export function layoutFor(p: SlopeParams, small = false, forcesShown = false): Layout {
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
  if (p.setup === "block" && p.force > 0) {
    ys.push(p.length * u.y + (onOuterFace(p) ? 1.2 : 0.9));
    // The small sketch has no room to spare for the force's arrow on a block at either end of the slope.
    if (small)
      for (const { free } of [forceArrow(p, 0), forceArrow(p, p.length)]) {
        xs.push(free.x);
        ys.push(free.y);
      }
  }
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const margin = small ? 20 : 40;
  // Beside the hanging mass its label needs more room than the small sketch's margin.
  const beside = small && p.setup === "pulley" ? 50 : 0;
  const scale = Math.min((W - 2 * margin - beside) / w, (H - 2 * margin) / h);
  const ox = (W - beside - w * scale) / 2 - Math.min(...xs) * scale;
  const oy = (H + h * scale) / 2 + Math.min(...ys) * scale;
  const fits = { scale, ox, oy, w: W, h: H };
  const reach = arrowReach(p, forcesShown, small);
  const out = ({ at, dx, dy }: Reach) => {
    const [x, y] = [ox + at.x * scale + dx, oy - at.y * scale + dy];
    return x < 0 || y < 0 || x > W || y > H;
  };
  if (!reach.some(out)) return fits;
  // Room for an arrow's head between its tip and the picture's edge.
  const edge = 8;
  const across = reach.map((r) => r.at.x);
  const up = reach.map((r) => r.at.y);
  const [x0, x1, a0, a1] = [Math.min(...xs), Math.max(...xs), Math.min(...across), Math.max(...across)];
  const [y0, y1, b0, b1] = [Math.min(...ys), Math.max(...ys), Math.min(...up), Math.max(...up)];
  // The biggest scale at which the slope keeps its margin and the arrows are inside, both at once.
  const room = (size: number, long: number) => (long > 0 ? size / long : Infinity);
  const less = Math.min(
    scale,
    room(W - 2 * edge, a1 - a0),
    room(W - margin - beside - edge, a1 - x0),
    room(W - margin - edge, x1 - a0),
    room(H - 2 * edge, b1 - b0),
    room(H - margin - edge, b1 - y0),
    room(H - margin - edge, y1 - b0),
  );
  const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  // Centred as before, unless that leaves an arrow outside.
  const centredX = (W - beside - w * less) / 2 - x0 * less;
  const centredY = (H + h * less) / 2 + y0 * less;
  return {
    scale: less,
    ox: between(centredX, Math.max(margin - x0 * less, edge - a0 * less), Math.min(W - margin - beside - x1 * less, W - edge - a1 * less)),
    oy: between(centredY, Math.max(margin + y1 * less, edge + b1 * less), Math.min(H - margin + y0 * less, H - edge + b0 * less)),
    w: W,
    h: H,
  };
}

/** Ease one layout towards another (the sketch glides as the angle changes). */
export function easeLayout(from: Layout, to: Layout, k: number): Layout {
  return { ...to, scale: from.scale + (to.scale - from.scale) * k, ox: from.ox + (to.ox - from.ox) * k, oy: from.oy + (to.oy - from.oy) * k };
}

export function drawSketch(ctx: CanvasRenderingContext2D, p: SlopeParams, m: Motion, f: Forces, L: Layout, look: SketchLook, last: LastPlaces = new Map()) {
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
  // What is in the picture, for the labels round the block to keep clear of: labels (the picture's edges count as such)
  // and lines.
  const labels: Rect[] = [
    { x0: -L.w, y0: -L.h, x1: 2, y1: 2 * L.h },
    { x0: L.w - 2, y0: -L.h, x1: 2 * L.w, y1: 2 * L.h },
    { x0: -L.w, y0: -L.h, x1: 2 * L.w, y1: 2 },
    { x0: -L.w, y0: L.h - 2, x1: 2 * L.w, y1: 2 * L.h },
  ];
  const lines: Line[] = [[benchL, benchR], [b0, b2], [b1, b2]];
  {
    const mid = theta / 2;
    const label = look.angleValue ? `${trim(p.angle, 1)}°` : "θ";
    const w = textWidth(ctx, label, 18);
    const up = Math.sin(mid) * (arc + 16);
    const x = b0.x + Math.cos(mid) * (arc + 16) + 8;
    // Nothing strikes it through: on a nearly level slope it goes under the bench, on a steep one past the upright side.
    const left = b1.x > x - 5 && b1.x < x + w + 5 ? b1.x + 7 : x;
    const y = up > 10 ? b0.y - up : b0.y + 24;
    text(ctx, label, left, y, "left", 18, ink);
    // On a phone nothing goes right beside it, either: "20° 25°" would read as one.
    labels.push(level(left + w / 2, y, w + (phone ? 16 : 0), 18));
  }
  // The places round a label's first one: not inside the slope or behind it, where it would seem to be about the slope.
  const behind = (q: Spot) => q.x > b0.x && q.y < b0.y && q.y > b0.y - (q.x - b0.x) * Math.tan(theta);
  const round = (first: Spot, w: number, size: number, reach = 108) => placesRound(first, w, size, reach, L).filter((q, i) => !i || !behind(q));
  /** Writes a label in its place, with some room on either side: "40 N 20°" is not one label. */
  const write = (label: string, at: Place, size: number, colour: string) => {
    text(ctx, label, at.x, at.y, "center", size, colour);
    labels.push(...at.room.map((r) => ({ ...r, x0: r.x0 - 6, x1: r.x1 + 6 })));
  };
  // On a phone the writing is closer to the lines, so there a label's first place has to be clear of those, too.
  const clearOf = (some: Line[]) => (phone ? some : []);

  // The block: a rectangle standing on the slope at m.x.
  const foot = { x: m.x * u.x, y: m.x * u.y };
  const centre = { x: foot.x + n.x * (BLOCK_H / 2), y: foot.y + n.y * (BLOCK_H / 2) };
  const corner = (along: number, out: number) => S(foot.x + u.x * along + n.x * out, foot.y + u.y * along + n.y * out);
  const hb = BLOCK_LENGTH / 2;
  const side = forceSide(p);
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
    // Beside it, and a little higher or lower while it passes the slope's angle.
    const label = `${trim(p.hangingMass)} kg`;
    const w = textWidth(ctx, label, 17);
    const x = hangTop.x + box / 2 + 8 + w / 2;
    const places = [0, 6, -6, 12, -12, 18, -18, 24, -24, 30, -30].map((below): Place => {
      const y = hangTop.y + box / 2 + below;
      return { x, y, room: [level(x, y, w, 17)], right: 0, below };
    });
    write(label, choose("hanging mass", places, labels, lines, [], last), 17, ink);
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
  // So it is wherever the forces are drawn: they start at the block's middle.
  const over = (phone && (width * size) / 16 > block) || (look.forces && screen);
  blockPts.forEach((q, i) => lines.push([q, blockPts[(i + 1) % 4]]));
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
    labels.push({ x0: bc.x - w, y0: bc.y - h, x1: bc.x + w, y1: bc.y + h });
  }
  // The velocity's arrow, above the block: clear of a force on the outer face, and of its angle.
  const moving = look.velocity && screen && Math.abs(m.v) > 1e-6;
  const lift = BLOCK_H + 0.22 + (over ? 18 / L.scale : 0);
  const aside = onOuterFace(p) ? -0.4 * side : 0;
  const above = (d: number) => S((m.x + aside + d) * u.x + n.x * lift, (m.x + aside + d) * u.y + n.y * lift);
  const vStart = above(-0.25 * Math.sign(m.v));
  const vEnd = above(0.25 * Math.sign(m.v));
  if (moving) lines.push([vStart, vEnd]);

  // The applied force. On the outer face it moves to one side when the normal force, which would lie on it, is drawn too.
  const applied = p.setup === "block" && p.force > 0;
  const { face, free } = forceArrow(p, m.x, look.forces && screen ? side * 0.15 : 0);
  const O = S(face.x, face.y);
  const ray = S(free.x, free.y);
  const [A, B] = p.forceAngle >= 0 ? [O, ray] : [ray, O];
  // Its angle to the slope, at the face: between the arrow and a dashed line along the slope.
  const angled = applied && Math.abs(p.forceAngle) > 0.05;
  const dash = S(face.x + u.x * side * FORCE_LENGTH, face.y + u.y * side * FORCE_LENGTH);
  if (applied) lines.push([A, B]);
  if (angled) lines.push([O, dash]);

  // Now the labels, those that have to stay the closest first. The mass over the block only slides along the slope: to
  // one side if a force is drawn there, and further along if something else is.
  if (over) {
    const crossed = applied || (look.forces && screen);
    const rise = (BLOCK_H / 2) * L.scale + 13;
    const first = crossed ? -side * (width / 2 + 8) : 0;
    const places = Array.from({ length: 41 }, (_, i): Place => {
      const by = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 6 * side;
      const [x, y] = [bc.x + u.x * (first + by) + n.x * rise, bc.y - u.y * (first + by) - n.y * rise];
      // Four boxes along it, as it is turned.
      const [across, high] = [(width / 8) * u.x + 7 * u.y, (width / 8) * u.y + 7 * u.x];
      const room = [-0.375, -0.125, 0.125, 0.375].map((k) => [x + u.x * k * width, y - u.y * k * width]).map(([cx, cy]) => ({ x0: cx - across, y0: cy - high, x1: cx + across, y1: cy + high }));
      return { x, y, room, right: u.x * by, below: -u.y * by };
    });
    const best = choose("mass", places, labels, lines, lines, last);
    labels.push(...best.room);
    ctx.save();
    ctx.translate(best.x, best.y);
    ctx.rotate(-theta);
    text(ctx, mass, 0, 0, "center", 16, ink, "700");
    ctx.restore();
  }

  if (applied) {
    const colour = screen ? COLOURS.applied : ink;
    arrow(ctx, A.x, A.y, B.x, B.y, colour, { width: 3 });
    if (angled) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(O.x, O.y);
      ctx.lineTo(dash.x, dash.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const r = 0.42 * L.scale;
      let base = Math.atan2(dash.y - O.y, dash.x - O.x);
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
      // Between the arrow and the dashed line, beside the arc; on a phone further out if they are too close together there.
      const spot = (by: number) => ({ x: O.x + Math.cos(mid) * (r + by), y: O.y + Math.sin(mid) * (r + by - 6) });
      let by = 20;
      if (phone) while (r + by < FORCE_LENGTH * L.scale + w && lines.some((l) => crosses(l, level(spot(by).x, spot(by).y, w, lesser)))) by += 3;
      write(degrees, choose("angle", round(spot(by), w, lesser, 45), labels, lines, clearOf(lines), last), lesser, ink);
    }
    // The force's own label is just beyond the arrow's free end.
    const label = look.question ? "F" : `F = ${trim(p.force)} N`;
    const w = textWidth(ctx, label, 18);
    const long = Math.hypot(ray.x - O.x, ray.y - O.y);
    const y = ray.y + ((ray.y - O.y) / long) * (10 + 18 * 0.6);
    const x = clear(ray.x + ((ray.x - O.x) / long) * (10 + w / 2), y, w);
    write(label, choose("F", round({ x, y }, w, 18), labels, lines, clearOf(lines), last), 18, colour);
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

  // The velocity.
  if (moving) {
    arrow(ctx, vStart.x, vStart.y, vEnd.x, vEnd.y, COLOURS.net, { width: 2.5, head: 11 });
    if (!look.question) {
      const label = `v = ${n2(Math.abs(m.v))} m·s⁻¹`;
      const w = textWidth(ctx, label, lesser);
      const y = Math.min(vStart.y, vEnd.y) - 18;
      write(label, choose("v", round({ x: clear((vStart.x + vEnd.x) / 2, y, w), y }, w, lesser, 162), labels, lines, clearOf(lines), last), lesser, COLOURS.net);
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
 * Gives back what writes it there.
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
): () => void {
  const put = (r: Rect, at: number) => {
    taken.labels.push(r);
    return () => text(ctx, s, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, "center", at, colour);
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
  return put(best, bestSize);
}

/** The pieces of a line that lie outside every box, with bits shorter than `least` left out. */
function piecesOutside([x0, y0, x1, y1]: [number, number, number, number], boxes: Rect[], least: number): Array<[number, number, number, number]> {
  const [dx, dy] = [x1 - x0, y1 - y0];
  // Where along the line (0 to 1) each box begins and ends.
  const hidden = boxes.flatMap((b) => {
    let [from, to] = [0, 1];
    for (const [d, s, lo, hi] of [[dx, x0, b.x0, b.x1], [dy, y0, b.y0, b.y1]]) {
      if (Math.abs(d) < 1e-9) {
        if (s < lo || s > hi) return [];
        continue;
      }
      const [a, z] = [(lo - s) / d, (hi - s) / d];
      from = Math.max(from, Math.min(a, z));
      to = Math.min(to, Math.max(a, z));
    }
    return from < to ? [[from, to]] : [];
  });
  const pieces: Array<[number, number, number, number]> = [];
  let at = 0;
  for (const [from, to] of [...hidden.sort((p, q) => p[0] - q[0]), [1, 1]]) {
    if ((from - at) * Math.hypot(dx, dy) >= least) pieces.push([x0 + dx * at, y0 + dy * at, x0 + dx * from, y0 + dy * from]);
    at = Math.max(at, to);
  }
  return pieces;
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
  // The labels' places, solid ones first so the forces keep the best places.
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
  const labels: Array<() => void> = [];
  for (const { a, x, y } of [...tips].sort((p, q) => Number(p.a.dashed) - Number(q.a.dashed))) {
    labels.push(placeLabel(ctx, a.label, { x, y }, { x: a.dir.x, y: -a.dir.y }, area, taken, Math.round(FBD_LABEL * k), look.screen ? a.colour : INK));
  }
  if (slopeAxes) {
    // Dashed axes along and across the slope, under the arrows; they stop short of a label and go on after it.
    const clear = taken.labels.map((r) => ({ x0: r.x0 - 4, y0: r.y0 - 1, x1: r.x1 + 4, y1: r.y1 + 1 }));
    ctx.strokeStyle = "#9aa4ae";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    for (const d of [slopeAxes.u, slopeAxes.n])
      for (const [x0, y0, x1, y1] of piecesOutside([cx - d.x * 150 * k, cy + d.y * 150 * k, cx + d.x * 150 * k, cy - d.y * 150 * k], clear, 14)) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    ctx.setLineDash([]);
  }
  for (const { a, x0, y0, x, y } of tips) {
    arrow(ctx, x0, y0, x, y, look.screen ? a.colour : INK, { width: (a.dashed ? 2.4 : 3.2) * k, dashed: a.dashed, head: 13 * k });
  }
  ctx.beginPath();
  ctx.arc(cx, cy, dot, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  for (const write of labels) write();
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
