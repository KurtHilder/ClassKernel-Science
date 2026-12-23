// Drawing Limiting Reactants: the container with the reactants on the left
// and the products on the right, the particles atom by atom (with each atom's
// symbol, so black and white still reads), the rowing parts, and the bar chart
// of each amount before and after. On screen in colour; saved in black and
// white.

import { FONT, INK, arrow, line, richText, text, widest } from "../shared/canvas";
import { niceScale, tickValues } from "../scale";
import { formatNumber } from "../numbers";
import { Drawn, Mode, Outcome, Reaction, SPECIES, num } from "./limiting";
import { Bit, Frame, LEFT, MEET, PIC_H, PIC_W, RADIUS, RIGHT, SHAPES, cellSize } from "./scene";

export const GRAPH_W = 1000;
export const GRAPH_H = 460;
/** The graph in teacher mode's narrow panel: fewer scene units, so the words stay readable. */
export const SMALL_W = 420;
export const SMALL_H = 330;

export interface Look {
  /** On screen (colour) or saved (black and white). */
  screen: boolean;
  question: boolean;
  /** Seconds, for the gentle jiggle on screen. */
  clock: number;
}

const DIM = "#5f6670";
const WALL = "#546e7a";

/** Atom colours on screen (CPK-like), and the symbol's colour on each. */
const ATOM: Record<string, [string, string]> = {
  H: ["#ffffff", "#263238"],
  C: ["#455a64", "#ffffff"],
  N: ["#3f6fd8", "#ffffff"],
  O: ["#e53935", "#ffffff"],
  Cl: ["#43a047", "#ffffff"],
  Na: ["#8e44ad", "#ffffff"],
  Mg: ["#9ccc65", "#1b2a0f"],
  Zn: ["#78909c", "#ffffff"],
  Ag: ["#cfd8dc", "#263238"],
};

function drawAtom(ctx: CanvasRenderingContext2D, el: string, x: number, y: number, s: number, screen: boolean) {
  const r = RADIUS[el] * s;
  const [fill, ink] = screen ? ATOM[el] : ["#ffffff", INK];
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = screen ? "rgba(38, 50, 56, 0.55)" : INK;
  ctx.stroke();
  if (r >= 7) text(ctx, el, x, y + r * 0.36, "center", Math.max(8, Math.round(r * (el.length > 1 ? 0.9 : 1.05))), ink, "700");
}

function drawParticle(ctx: CanvasRenderingContext2D, species: string, x: number, y: number, s: number, screen: boolean) {
  for (const a of SHAPES[species]) drawAtom(ctx, a.el, x + a.dx * s, y + a.dy * s, s, screen);
}

// ---------- the rowing parts ----------

function hull(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, screen: boolean) {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.quadraticCurveTo(x - w * 0.3, y + h, x, y + h);
  ctx.quadraticCurveTo(x + w * 0.3, y + h, x + w / 2, y);
  ctx.closePath();
  ctx.fillStyle = screen ? "#f4f1ec" : "#fff";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = screen ? "#5d4037" : INK;
  ctx.stroke();
  ctx.lineWidth = 1.2;
  line(ctx, x - w / 2 + 6, y + 1, x + w / 2 - 6, y + 1);
}

function rowerAt(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, screen: boolean) {
  // Head, then the body and arms: a simple seated figure, facing the stern.
  const ink = screen ? "#263238" : INK;
  ctx.fillStyle = screen ? "#ffcc80" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y - 16 * s, 7 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = screen ? "#3949ab" : "#fff";
  ctx.beginPath();
  ctx.roundRect(x - 7 * s, y - 8 * s, 14 * s, 20 * s, 4 * s);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 2.2 * s;
  line(ctx, x - 6 * s, y - 4 * s, x - 13 * s, y + 6 * s);
  line(ctx, x + 6 * s, y - 4 * s, x + 13 * s, y + 6 * s);
}

function oarAt(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, screen: boolean, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = screen ? "#6d4c41" : INK;
  ctx.lineWidth = 2.6 * s;
  line(ctx, 0, -34 * s, 0, 22 * s);
  ctx.fillStyle = screen ? "#fbc02d" : "#fff";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-5 * s, 18 * s, 10 * s, 20 * s, 4 * s);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** One oar of a crew, from the rower's hands (x1, y1) to the blade (x2, y2). */
function crewOar(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, s: number, screen: boolean, far: boolean) {
  ctx.save();
  if (far) ctx.globalAlpha = screen ? 0.5 : 0.6;
  ctx.strokeStyle = screen ? "#6d4c41" : INK;
  ctx.lineWidth = 2.6 * s;
  line(ctx, x1, y1, x2, y2);
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.translate(x2, y2);
  ctx.rotate(a);
  ctx.fillStyle = screen ? "#fbc02d" : "#fff";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-4 * s, -5 * s, 18 * s, 10 * s, 4 * s);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPart(ctx: CanvasRenderingContext2D, species: string, x: number, y: number, s: number, screen: boolean) {
  if (species === "boat") hull(ctx, x, y - 8 * s, 128 * s, 22 * s, screen);
  else if (species === "rower") rowerAt(ctx, x, y + 4 * s, s, screen);
  else if (species === "oar") oarAt(ctx, x, y - 2 * s, s, screen);
  else {
    // A crewed double, side on: each rower holds a pair of oars (the far one paler),
    // sloping back into the water, so all four oars show and none cross.
    for (const dx of [-30, 30]) {
      const hx = x + (dx + 8) * s;
      const hy = y - 4 * s;
      crewOar(ctx, hx + 5 * s, hy - 3 * s, hx - 43 * s, hy + 39 * s, s, screen, true);
      crewOar(ctx, hx, hy, hx - 48 * s, hy + 42 * s, s, screen, false);
    }
    hull(ctx, x, y + 4 * s, 170 * s, 26 * s, screen);
    rowerAt(ctx, x - 30 * s, y - 2 * s, s, screen);
    rowerAt(ctx, x + 30 * s, y - 2 * s, s, screen);
  }
}

function drawBit(ctx: CanvasRenderingContext2D, b: Bit, s: number, look: Look, k: number) {
  // A gentle jiggle on screen, so the particles look alive; none while saved.
  const j = look.screen && !SPECIES[b.species].part ? 1.6 : 0;
  const x = b.x + j * Math.sin(look.clock * 2.1 + k * 1.7);
  const y = b.y + j * Math.cos(look.clock * 1.7 + k * 2.3);
  if (SPECIES[b.species].part) drawPart(ctx, b.species, x, y, s, look.screen);
  else drawParticle(ctx, b.species, x, y, s, look.screen);
  if (b.leftover) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = look.screen ? "#b9821b" : INK;
    // Round its own cell, so the outline never runs into a label or a neighbour.
    const c = cellSize(b.species);
    const w = c.w * s - 4;
    const h = c.h * s - 4;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, Math.min(12, h / 3));
    ctx.stroke();
    ctx.restore();
  }
}

/** A group's label: the formula (or the part), and once reacted, how many are left over. */
function groupLabel(ctx: CanvasRenderingContext2D, species: string, x: number, y: number, extra: string, look: Look) {
  const name = SPECIES[species].part ? SPECIES[species].formula.replace(/^./, (c) => c.toUpperCase()) : SPECIES[species].formula;
  const w = richText(ctx, name, x, y, "left", 17, look.screen ? "#263238" : INK, "700");
  if (extra) text(ctx, extra, x + w + 8, y, "left", 15, look.screen ? DIM : INK);
}

export function drawScene(ctx: CanvasRenderingContext2D, r: Reaction, d: Drawn, frame: Frame, o: Outcome, mode: Mode, reacted: boolean, look: Look) {
  const parts = r.id === "rowing";
  // The container: a tray for the parts, a vessel for the particles.
  ctx.lineWidth = 3;
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.fillStyle = look.screen ? "#fafcfd" : "#fff";
  ctx.beginPath();
  ctx.roundRect(30, 46, PIC_W - 60, PIC_H - 74, 18);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = look.screen ? "#b0bec5" : "#888";
  line(ctx, MEET.x, 62, MEET.x, PIC_H - 44);
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = look.screen ? DIM : INK;
  ctx.fillStyle = look.screen ? DIM : INK;
  arrow(ctx, MEET.x - 22, 30, MEET.x + 22, 30, 10);
  text(ctx, parts ? "Parts" : "Reactants", LEFT.x + LEFT.w / 2, 36, "center", 18, look.screen ? "#263238" : INK, "700");
  text(ctx, parts ? "Crews" : "Products", RIGHT.x + RIGHT.w / 2, 36, "center", 18, look.screen ? "#263238" : INK, "700");

  const done = reacted && frame.done >= d.sets;
  frame.before.groups.forEach((g, i) => {
    const extra = done && !look.question ? (o.left[i] > 0 ? `${d.left[i]} left over` : "used up") : "";
    groupLabel(ctx, g.species, g.labelX, g.labelY, extra, look);
  });
  if (reacted) frame.after.groups.forEach((g) => groupLabel(ctx, g.species, g.labelX, g.labelY, "", look));

  frame.bits.forEach((b, k) => {
    const s = b.x >= MEET.x + 20 ? frame.after.scale : frame.before.scale;
    drawBit(ctx, b, s, look, k);
  });

  // The scale, when each drawn particle stands for an amount.
  if (!parts && mode !== "particles") {
    text(ctx, `Each drawn particle stands for ${num(d.unit)} mol`, PIC_W / 2, PIC_H - 7, "center", 15, look.screen ? DIM : INK);
  }
}

// ---------- the bar chart ----------

export interface Bars {
  labels: string[];
  before: number[];
  after: number[] | null;
  /** Which bars are reactants (the rest are products). */
  reactants: number;
  /** The limiting reactants' indices. */
  limiting: number[];
  unit: string;
}

export function drawBars(ctx: CanvasRenderingContext2D, b: Bars, look: Look & { values: boolean }, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const right = W - (small ? 14 : 30);
  const top = small ? 34 : 50;
  const bottom = H - (small ? 70 : 78);
  const most = Math.max(...b.before, ...(b.after ?? [0]), 0.0001);
  const ys = niceScale(0, most, true, 5);
  const Y = (v: number) => bottom - ((v - ys.min) / (ys.max - ys.min)) * (bottom - top);
  // On the small graph, long numbers (0,06 mol) need more room beside the axis title.
  const left = !small ? 96 : Math.max(62, 40 + (look.values ? widest(ctx, tickValues(ys).map((v) => formatNumber(v, 3)), 14) : 0));
  const ink = look.screen ? "#263238" : INK;
  // Grid and the y axis.
  ctx.lineWidth = 1;
  for (let v = ys.min; v <= ys.max + 1e-9; v += ys.step) {
    ctx.strokeStyle = look.screen ? "#e7e8ed" : "#ccc";
    line(ctx, left, Y(v), right, Y(v));
    if (look.values) text(ctx, formatNumber(v, 3), left - 10, Y(v) + 5, "right", 14, ink);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  line(ctx, left, top - 10, left, bottom);
  line(ctx, left, bottom, right, bottom);
  ctx.save();
  ctx.translate(small ? 18 : 26, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, b.unit, 0, 0, "center", 15, ink);
  ctx.restore();

  const n = b.labels.length;
  const slot = (right - left) / n;
  const bw = Math.min(60, slot * (small ? 0.32 : 0.28));
  for (let i = 0; i < n; i++) {
    const cx = left + slot * (i + 0.5);
    const isReactant = i < b.reactants;
    // Before: open; after: filled (the excess hatched).
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.fillStyle = look.screen ? "#ffffff" : "#fff";
    const yb = Y(b.before[i]);
    ctx.beginPath();
    ctx.rect(cx - bw - 4, yb, bw, bottom - yb);
    ctx.fill();
    ctx.stroke();
    if (b.after) {
      const ya = Y(b.after[i]);
      const colour = look.screen ? (isReactant ? "#b9821b" : "#323276") : "#666";
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.rect(cx + 4, ya, bw, bottom - ya);
      ctx.fill();
      ctx.stroke();
      if (isReactant && b.after[i] > 0) {
        // Hatch the excess.
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx + 4, ya, bw, bottom - ya);
        ctx.clip();
        ctx.strokeStyle = look.screen ? "rgba(255,255,255,0.7)" : "#fff";
        ctx.lineWidth = 2;
        for (let k = -bottom; k < bw + bottom; k += 9) line(ctx, cx + 4 + k, bottom, cx + 4 + k + (bottom - ya), ya);
        ctx.restore();
      }
      if (!look.question && isReactant) {
        // Whole particles of the limiting reactant can be left over too; they aren't an excess.
        const word = b.limiting.includes(i) ? (b.after[i] > 0 ? "" : "used up") : b.after[i] > 0 ? "excess" : "";
        const size = !small ? 14 : n > 3 ? 13 : 15;
        ctx.font = `700 ${size}px ${FONT}`;
        // Over its own bar, but clear of the open one beside it.
        if (word) text(ctx, word, cx + Math.max(4 + bw / 2, ctx.measureText(word).width / 2), Math.min(ya, bottom) - 8, "center", size, ink, "700");
      }
    }
    richText(ctx, b.labels[i], cx, bottom + 28, "center", small && n > 3 ? 16 : 18, ink, "700");
  }
  // The key.
  const ky = H - 16;
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.rect(left, ky - 12, 22, 14);
  ctx.fill();
  ctx.stroke();
  text(ctx, "before", left + 30, ky, "left", 14, ink);
  ctx.fillStyle = look.screen ? "#323276" : "#666";
  ctx.beginPath();
  ctx.rect(left + 110, ky - 12, 22, 14);
  ctx.fill();
  ctx.stroke();
  text(ctx, "after", left + 140, ky, "left", 14, ink);
  ctx.font = `400 14px ${FONT}`;
}
