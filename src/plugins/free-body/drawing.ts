// Painting the free-body diagrams: one box per object, side by side, each a
// dot with its forces as arrows away from it. The look follows Inclined
// Plane's diagrams (and the SAG): solid arrows for the forces, dashed ones
// for components, labels just beyond the tips, kept clear of each other.
//
// Everything is in scene units with y down; drawFreeBody sizes the canvas
// for the page and sets the transform.

import { PX_PER_MM } from "../png";
import { FONT, INK, sizePreview, subscriptRuns } from "../shared/canvas";
import {
  FbdArrow,
  FreeBodySettings,
  PANEL_H,
  PANEL_W,
  TITLE_H,
  arrowLength,
  diagramArrows,
  scalesFor,
  sceneSize,
} from "./forces";

const LABEL = 20;
const DOT = 6;
/** How far apart two forces that point the same way are drawn. */
const PARALLEL_GAP = 13;
/** How far the dot reaches past the outermost of forces drawn side by side, so they all leave the dot. */
const DOT_MARGIN = 4;

/**
 * The dot's radius when at most `widest` forces point the same way: the usual
 * size for one, and bigger for two or more side by side, so that every one of
 * them leaves the dot rather than running past it.
 */
export function dotRadius(widest: number): number {
  return widest > 1 ? Math.max(DOT, ((widest - 1) / 2) * PARALLEL_GAP + DOT_MARGIN) : DOT;
}

/** How far across from the dot's centre the k-th of n forces pointing the same way runs. */
export function sideOffset(k: number, n: number): number {
  return (k - (n - 1) / 2) * PARALLEL_GAP;
}

type Rect = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function textWidth(ctx: CanvasRenderingContext2D, s: string, size: number, weight = "400"): number {
  let w = 0;
  for (const [t, sub] of subscriptRuns(s)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    w += ctx.measureText(t).width;
  }
  return w;
}

/** Text with F_g-style subscripts, anchored left, centre or right. */
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: "left" | "center" | "right", size: number, colour: string, weight = "400") {
  const w = textWidth(ctx, s, size, weight);
  let left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  ctx.fillStyle = colour;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const [t, sub] of subscriptRuns(s)) {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    ctx.fillText(t, left, sub ? y + size * 0.3 : y);
    left += ctx.measureText(t).width;
  }
}

function arrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string, width: number, dashed: boolean, head = 13) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const h = Math.min(head, len * 0.6);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.setLineDash(dashed ? [8, 6] : []);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - ux * h * 0.8, y2 - uy * h * 0.8);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * h - uy * h * 0.45, y2 - uy * h + ux * h * 0.45);
  ctx.lineTo(x2 - ux * h + uy * h * 0.45, y2 - uy * h - ux * h * 0.45);
  ctx.closePath();
  ctx.fill();
}

/**
 * Put a label just beyond an arrow's tip, inside the box and clear of the
 * labels and shafts already there: if its first place is taken it slides
 * sideways, a step at a time either way, until it is clear.
 */
function placeLabel(ctx: CanvasRenderingContext2D, s: string, tip: { x: number; y: number }, dir: { x: number; y: number }, box: Rect, placed: Rect[], shafts: Rect[], colour: string) {
  const w = textWidth(ctx, s, LABEL);
  const h = LABEL * 1.25;
  // If no place is clear, the one that covers the least: a label over
  // another label is far worse than one across an arrow.
  let best: Rect | null = null;
  let fewest = Infinity;
  for (let k = 0; k < 15; k++) {
    const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * h * 0.8;
    let cx = tip.x + dir.x * (9 + w / 2) - dir.y * side;
    let cy = tip.y + dir.y * (8 + h / 2) + dir.x * side;
    cx = Math.min(box.x1 - w / 2 - 4, Math.max(box.x0 + w / 2 + 4, cx));
    cy = Math.min(box.y1 - h / 2 - 2, Math.max(box.y0 + h / 2 + 2, cy));
    const r = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
    const hits = 50 * placed.filter((q) => overlaps(q, r)).length + shafts.filter((q) => overlaps(q, r)).length;
    if (hits < fewest) {
      best = r;
      fewest = hits;
    }
    if (hits === 0) break;
  }
  placed.push(best!);
  text(ctx, s, (best!.x0 + best!.x1) / 2, (best!.y0 + best!.y1) / 2, "center", LABEL, colour);
}

type Placed = { a: FbdArrow; from: { x: number; y: number }; to: { x: number; y: number } };

/** One object's diagram in its box: its name, the dot, the arrows to scale and their labels. */
function drawDiagram(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, name: string, arrows: FbdArrow[], perUnit: number, colour: boolean) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2 + 14;
  if (name.trim()) text(ctx, name.trim(), cx, box.y + 22, "center", 18, INK, "700");
  // The forces from the dot; then each component, on the triangle its force makes with the horizontal.
  // Forces that point the same way (tension and friction on the same side)
  // are drawn side by side, a little apart, so neither hides the other.
  const forces = new Map<string, Placed>();
  const sameWay = new Map<string, FbdArrow[]>();
  for (const a of arrows) {
    if (a.component) continue;
    const way = `${Math.round(a.dir.x * 1000)},${Math.round(a.dir.y * 1000)}`;
    sameWay.set(way, [...(sameWay.get(way) ?? []), a]);
  }
  // With forces side by side the dot is drawn bigger, wide enough that every one of them leaves it.
  const widest = Math.max(1, ...[...sameWay.values()].map((g) => g.length));
  const dot = dotRadius(widest);
  for (const group of sameWay.values()) {
    group.forEach((a, k) => {
      const len = arrowLength(a.size, perUnit);
      const off = sideOffset(k, group.length);
      // Across the arrow, on screen (y down): the direction turned a quarter.
      const px = cx - a.dir.y * off;
      const py = cy - a.dir.x * off;
      // Tails start under the dot, which is drawn over them; each arrow is its length beyond the dot's edge.
      const start = off === 0 ? DOT : 1;
      const edge = Math.sqrt(Math.max(0, dot * dot - off * off));
      forces.set(a.key, { a, from: { x: px + a.dir.x * start, y: py - a.dir.y * start }, to: { x: px + a.dir.x * (len + edge), y: py - a.dir.y * (len + edge) } });
    });
  }
  const parts: Placed[] = [];
  for (const a of arrows) {
    const of = a.component && forces.get(a.component.of);
    if (!of) continue;
    const foot = { x: of.to.x, y: cy };
    parts.push(a.component!.axis === "x" ? { a, from: { x: cx + Math.sign(foot.x - cx) * dot, y: cy }, to: foot } : { a, from: foot, to: of.to });
  }
  const all = [...parts, ...forces.values()];
  // Components first, so the forces are drawn over them.
  for (const { a, from, to } of all) arrow(ctx, from.x, from.y, to.x, to.y, colour ? a.colour : INK, a.dashed ? 2.2 : 3, a.dashed);
  ctx.beginPath();
  ctx.arc(cx, cy, dot, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  const area: Rect = { x0: box.x, y0: box.y + 38, x1: box.x + box.w, y1: box.y + box.h };
  // Keep labels off the dot and each other, and off every shaft (sampled as small squares along it).
  const placed: Rect[] = [{ x0: cx - dot - 3, y0: cy - dot - 3, x1: cx + dot + 3, y1: cy + dot + 3 }];
  const shafts: Rect[] = [];
  for (const { from, to } of all) {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    for (let d = 6; d < len; d += 9) {
      const px = from.x + ((to.x - from.x) * d) / len;
      const py = from.y + ((to.y - from.y) * d) / len;
      shafts.push({ x0: px - 3, y0: py - 3, x1: px + 3, y1: py + 3 });
    }
  }
  // Forces first, so they keep the best places: just beyond the tip. A
  // component's label sits beside the middle of its side, outside the triangle.
  for (const { a, from, to } of [...forces.values(), ...parts]) {
    const ink = colour ? a.colour : INK;
    if (!a.component) {
      placeLabel(ctx, a.label, to, { x: a.dir.x, y: -a.dir.y }, area, placed, shafts, ink);
      continue;
    }
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const force = forces.get(a.component.of)!;
    const out = a.component.axis === "x" ? { x: 0, y: -Math.sign(force.to.y - cy) || 1 } : { x: Math.sign(force.to.x - cx) || 1, y: 0 };
    placeLabel(ctx, a.label, mid, out, area, placed, shafts, ink);
  }
}

/** Paint the whole sheet: the title, then each object's diagram side by side. */
export function paintFreeBody(ctx: CanvasRenderingContext2D, s: FreeBodySettings) {
  const { w, h } = sceneSize(s);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  let top = 0;
  if (s.title.trim()) {
    text(ctx, s.title.trim(), w / 2, TITLE_H / 2 + 4, "center", 22, INK, "700");
    top = TITLE_H;
  }
  const scales = scalesFor(s.bodies, s.oneScale);
  s.bodies.forEach((b, i) => {
    drawDiagram(ctx, { x: i * PANEL_W, y: top, w: PANEL_W, h: PANEL_H }, b.name, diagramArrows(b, s.labels, s.values), scales[i], s.colour);
  });
  // Thin rules between the diagrams.
  ctx.strokeStyle = "#c9d1d9";
  ctx.lineWidth = 1;
  for (let i = 1; i < s.bodies.length; i++) {
    ctx.beginPath();
    ctx.moveTo(i * PANEL_W, top + 14);
    ctx.lineTo(i * PANEL_W, top + PANEL_H - 14);
    ctx.stroke();
  }
}

/** The sheet's size in pixels at 300 dpi: each diagram `panelMm` wide. */
export function pixelSize(s: FreeBodySettings): { width: number; height: number; scale: number } {
  const { w, h } = sceneSize(s);
  const scale = (s.panelMm * PX_PER_MM) / PANEL_W;
  return { width: Math.round(w * scale), height: Math.round(h * scale), scale };
}

/** Size the canvas for the page at 300 dpi and paint it. `preview`: for the page, as sharp as the screen is, not for a saved picture. */
export function drawFreeBody(canvas: HTMLCanvasElement, s: FreeBodySettings, preview = false) {
  const { width, height, scale: print } = pixelSize(s);
  let scale = print;
  if (preview) scale *= sizePreview(canvas, width, height);
  else {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paintFreeBody(ctx, s);
}
