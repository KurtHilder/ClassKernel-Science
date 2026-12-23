// Drawing the fields: the board of squares with the charges or masses, the
// field lines, P, each contribution as an arrow from the point it acts on, the
// tail-to-head sum and the net, and the distances as a diagram in a paper
// would dimension them; a planet with its object and the circles at 2R, 3R
// and 4R. Then the graphs: F against r and F against 1/r² for one pair, or,
// on a planet, g against r and g on the surface of each planet.

import { formatNumber, superscript } from "../numbers";
import { Scale, formatTick, niceScale } from "../scale";
import { INK, arrow, line, richText, subscriptRuns, text, FONT } from "../shared/canvas";
import { Frame, drawAxes, frame, plot } from "../shared/graph";
import { mapOf } from "../shared/labels";
import {
  BOARD_H,
  BOARD_W,
  CHARGE_UNITS,
  ChargeUnit,
  Contribution,
  FieldLine,
  GridSetup,
  PLANETS,
  PLANET_CENTRE,
  PLANET_RADIUS,
  PlanetSetup,
  Scene,
  Setup,
  Vec,
  bodyName,
  contributions,
  gAt,
  gFor,
  planetById,
  sceneOf,
  strengthAt,
  sum,
} from "./fields";
import { ans, gText, given } from "./memo";

/** Scene pixels a square. */
export const SQ = 50;
export const BOARD = { x: 20, y: 20, w: BOARD_W * SQ, h: BOARD_H * SQ };
export const SCENE_W = BOARD.w + 40;
export const SCENE_H = BOARD.h + 64;

export interface Look {
  /** Colours on screen; black on white for printing. */
  screen: boolean;
}

export interface BoardLook extends Look {
  /** Bigger writing, dots and arrows, for a small screen (a phone). */
  big?: boolean;
  lines: boolean;
  vectors: boolean;
  distances: boolean;
  question: boolean;
  chargeUnit: ChargeUnit;
}

const GRID = "#e3e8ee";
const LINE_SCREEN = "#b9c3cc";
const LABEL = "#1d2733";
const POSITIVE = "#d32f2f";
const NEGATIVE = "#1565c0";
const MASS = "#607d8b";
/** Each contribution's colour, in order; the net is black. */
export const VECTOR_COLOURS = ["#e65100", "#6a1b9a", "#00838f", "#2e7d32"];

/** How much bigger the board's writing and marks are drawn: more on a phone. Set while drawing the board. */
let U = 1;

/**
 * On a phone the board's labels are written last, each at the free place nearest to its usual one, clear of what is on
 * this map and of each other: the lower ranks first. Not kept for a laptop or a saved picture.
 */
let phone: { map: ReturnType<typeof mapOf>; labels: Array<{ rank: number; w: number; size: number; at: Vec; write: (x: number, y: number) => void }> } | null = null;

/** An arrow that no label may cover on a phone. */
function vector(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, head: number) {
  arrow(ctx, x1, y1, x2, y2, head);
  phone?.map.line([[x1, y1], [x2, y2]]);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const [x, y] = [x2 - Math.cos(a) * head * 0.6, y2 - Math.sin(a) * head * 0.6];
  phone?.map.box([x - head * 0.4, y - head * 0.4, x + head * 0.4, y + head * 0.4]);
}

export const toPx = (v: Vec): Vec => ({ x: BOARD.x + v.x * SQ, y: BOARD.y + v.y * SQ });
export const toSquares = (px: number, py: number): Vec => ({ x: (px - BOARD.x) / SQ, y: (py - BOARD.y) / SQ });

/** "E", "g" or "F", as the memo writes them. */
export function symbolOf(scene: Scene): string {
  if (scene.target !== "P") return "F";
  return scene.tab === "electric" ? "E" : "g";
}

export function unitOf(scene: Scene): string {
  if (scene.target !== "P") return "N";
  return scene.tab === "electric" ? "N·C⁻¹" : "N·kg⁻¹";
}

/** Width of text with subscripts, as richText draws it. */
function richWidth(ctx: CanvasRenderingContext2D, s: string, size: number, weight = "400"): number {
  return subscriptRuns(s).reduce((w, [t, sub]) => {
    ctx.font = `${weight} ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    return w + ctx.measureText(t).width;
  }, 0);
}

/** A label on a white patch, so it reads over the grid and the field lines. */
function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: CanvasTextAlign, base: number, colour: string, weight = "400", rank = 0) {
  const size = base * U;
  const w = richWidth(ctx, s, size, weight);
  const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  const write = (from: number, y: number) => {
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.fillRect(from - 3, y - size * 0.62, w + 6, size * 1.3);
    richText(ctx, s, from, y, "left", size, colour, weight);
  };
  if (phone) phone.labels.push({ rank, w, size, at: { x: left + w / 2, y }, write });
  else {
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.fillRect(left - 3, y - size * 0.62, w + 6, size * 1.3);
    richText(ctx, s, x, y, align, size, colour, weight);
  }
}

/** "+2 μC", "−0,5 nC" */
export function chargeText(amount: number, unit: ChargeUnit): string {
  const v = amount / CHARGE_UNITS[unit];
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${given(Math.abs(v))} ${unit}`;
}

/** How big a body's dot is, in scene pixels. */
function dotRadius(scene: Scene, i: number): number {
  const b = scene.bodies[i];
  if (b.radius) return b.radius * SQ;
  if (scene.tab === "electric") return 15 * U;
  if (b.name) return (b.name === "Earth" ? 18 : 10) * U;
  const big = Math.max(...scene.bodies.filter((x) => !x.radius).map((x) => Math.abs(x.amount)));
  return (10 + 8 * Math.sqrt(Math.abs(b.amount) / (big || 1))) * U;
}

// ---------- the board ----------

export function drawBoard(ctx: CanvasRenderingContext2D, setup: Setup, lines: FieldLine[], look: BoardLook) {
  U = look.big ? 1.9 : 1;
  phone = look.big ? { map: mapOf([BOARD.x + 2, BOARD.y + 2, BOARD.x + BOARD.w - 2, BOARD.y + BOARD.h - 2]), labels: [] } : null;
  try {
    board(ctx, setup, lines, look);
    if (phone) {
      const { map, labels } = phone;
      for (const { w, size, at, write } of labels.sort((a, b) => a.rank - b.rank)) {
        const place = map.nearest(w + 8, size * 1.1, [[at.x, at.y]]);
        const [x, y] = place ? place.at : [at.x, at.y];
        map.box([x - w / 2 - 4, y - size * 0.55, x + w / 2 + 4, y + size * 0.55]);
        write(x - w / 2, y);
      }
    }
  } finally {
    U = 1;
    phone = null;
  }
}

function board(ctx: CanvasRenderingContext2D, setup: Setup, lines: FieldLine[], look: BoardLook) {
  const scene = sceneOf(setup);
  ctx.save();
  ctx.beginPath();
  ctx.rect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  ctx.clip();
  if (setup.kind === "grid") grid(ctx, look);
  else shells(ctx, setup, look);
  if (look.lines && !look.question) fieldLines(ctx, lines, look);
  if (setup.kind === "planet") planet(ctx, setup, look);
  ctx.restore();
  ctx.strokeStyle = look.screen ? "#c5ced8" : INK;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);

  if (setup.kind === "planet") {
    planetObject(ctx, setup, look);
  } else {
    const cs = contributions(scene);
    if (look.distances) distances(ctx, scene, cs, look);
    scene.bodies.forEach((_, i) => body(ctx, scene, i, look, cs));
    if (scene.target === "P") pointP(ctx, scene.p, look, busyDirections(cs, look));
    if (look.vectors && !look.question) vectors(ctx, scene, cs, look);
  }
  caption(ctx, setup, look);
}

function grid(ctx: CanvasRenderingContext2D, look: Look) {
  ctx.strokeStyle = look.screen ? GRID : "#ccc";
  ctx.lineWidth = 1;
  for (let i = 1; i < BOARD_W; i++) line(ctx, BOARD.x + i * SQ, BOARD.y, BOARD.x + i * SQ, BOARD.y + BOARD.h);
  for (let j = 1; j < BOARD_H; j++) line(ctx, BOARD.x, BOARD.y + j * SQ, BOARD.x + BOARD.w, BOARD.y + j * SQ);
}

function fieldLines(ctx: CanvasRenderingContext2D, lines: FieldLine[], look: Look) {
  const colour = look.screen ? LINE_SCREEN : "#555";
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 1.3 * Math.sqrt(U);
  for (const l of lines) {
    if (l.points.length < 2) continue;
    ctx.beginPath();
    l.points.forEach((p, i) => {
      const q = toPx(p);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.stroke();
    for (const a of l.arrows) {
      const q = toPx(a);
      const s = 9 * U;
      ctx.beginPath();
      ctx.moveTo(q.x + Math.cos(a.angle) * s * 0.6, q.y + Math.sin(a.angle) * s * 0.6);
      ctx.lineTo(q.x - Math.cos(a.angle) * s * 0.4 - Math.sin(a.angle) * s * 0.42, q.y - Math.sin(a.angle) * s * 0.4 + Math.cos(a.angle) * s * 0.42);
      ctx.lineTo(q.x - Math.cos(a.angle) * s * 0.4 + Math.sin(a.angle) * s * 0.42, q.y - Math.sin(a.angle) * s * 0.4 - Math.cos(a.angle) * s * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Mostly downwards on the screen: the label goes above, out of the way. */
function arrowsGoDown(scene: Scene, cs: Contribution[], i: number): boolean {
  if (scene.target !== i || !cs.length) return false;
  const net = sum(cs);
  const down = cs.reduce((t, c) => t - c.vector.y / (c.magnitude || 1), 0) - net.y / (Math.hypot(net.x, net.y) || 1);
  return down > 0.2;
}

function body(ctx: CanvasRenderingContext2D, scene: Scene, i: number, look: BoardLook, cs: Contribution[]) {
  const b = scene.bodies[i];
  const c = toPx(b);
  const r = dotRadius(scene, i);
  const electric = scene.tab === "electric";
  const fill = electric ? (b.amount > 0 ? POSITIVE : b.amount < 0 ? NEGATIVE : MASS) : b.name === "Earth" ? "#3f7fbf" : MASS;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, 2 * Math.PI);
  ctx.fillStyle = look.screen ? fill : "#fff";
  ctx.fill();
  ctx.strokeStyle = look.screen ? "rgba(0, 0, 0, 0.35)" : INK;
  ctx.lineWidth = look.screen ? 1 : 1.6;
  ctx.stroke();
  if (electric && b.amount !== 0) text(ctx, b.amount > 0 ? "+" : "−", c.x, c.y + 1, "center", 22 * U, look.screen ? "#fff" : INK, "700");
  // The body the force is worked out on: a dashed ring round it.
  if (scene.target === i) {
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = look.screen ? LABEL : INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 6 * U, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  phone?.map.box([c.x - r * 0.8, c.y - r * 0.8, c.x + r * 0.8, c.y + r * 0.8]);
  const name = bodyName(scene, i);
  const amount = electric ? chargeText(b.amount, look.chargeUnit) : `${given(b.amount)} kg`;
  const colour = look.screen ? LABEL : INK;
  // Below it, unless that is off the board, or where the arrows from the point below would reach.
  const at = scene.target === "P" ? scene.p : scene.bodies[scene.target];
  const arrowsBelow = look.vectors && !look.question && scene.target !== i && at.y > b.y && Math.abs(at.x - b.x) < 2;
  const above = b.y > BOARD_H - 1.4 || arrowsGoDown(scene, cs, i) || (arrowsBelow && b.y > 1.2);
  const gap = r + (scene.target === i ? 18 : 14) * U;
  if (b.name) {
    label(ctx, b.name, c.x, c.y - gap, "center", 15, colour, "700");
    label(ctx, amount, c.x, c.y + gap, "center", 14, colour);
  } else {
    label(ctx, `${name} = ${amount}`, c.x, above ? c.y - gap : c.y + gap, "center", 15, colour, scene.target === i ? "700" : "400");
  }
}

function pointP(ctx: CanvasRenderingContext2D, p: Vec, look: Look, busy: number[]) {
  const c = toPx(p);
  ctx.strokeStyle = look.screen ? LABEL : INK;
  ctx.lineWidth = 2.6 * U;
  const s = 8 * U;
  line(ctx, c.x - s, c.y - s, c.x + s, c.y + s);
  line(ctx, c.x - s, c.y + s, c.x + s, c.y - s);
  phone?.map.box([c.x - s, c.y - s, c.x + s, c.y + s]);
  // The way furthest from anything leaving P: a corner if one is free.
  const corners = [-Math.PI / 4, (-3 * Math.PI) / 4, Math.PI / 4, (3 * Math.PI) / 4, 0, Math.PI, -Math.PI / 2, Math.PI / 2];
  const gap = (a: number) => Math.min(Math.PI, ...busy.map((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))));
  const a = corners.reduce((best, x) => (gap(x) > gap(best) + 1e-6 ? x : best), corners[0]);
  const align: CanvasTextAlign = Math.abs(Math.cos(a)) < 0.1 ? "center" : Math.cos(a) > 0 ? "left" : "right";
  label(ctx, "P", c.x + Math.cos(a) * 17 * U, c.y + Math.sin(a) * 17 * U, align, 17, look.screen ? LABEL : INK, "700");
}

/** The distance from each source to the target: dimensioned beside a line, or along a diagonal. */
function distances(ctx: CanvasRenderingContext2D, scene: Scene, cs: Contribution[], look: BoardLook) {
  const at = toPx(scene.target === "P" ? scene.p : scene.bodies[scene.target]);
  // Out of the way of the vectors: on the side the net doesn't point to.
  const net = sum(cs);
  const size = Math.hypot(net.x, net.y) || 1;
  const vectorsShown = look.vectors && !look.question;
  const down = vectorsShown && net.y / size < -0.3;
  const right = vectorsShown && net.x / size > 0.3;
  const colour = look.screen ? "#546e7a" : INK;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.2;
  for (const c of cs) {
    const from = toPx(scene.bodies[c.source]);
    const t = `${Math.abs(c.dx) <= 1e-9 * c.r || Math.abs(c.dy) <= 1e-9 * c.r ? given(c.r) : ans(c.r)} m`;
    if (Math.abs(c.dy) <= 1e-9 * c.r) {
      // Along a line: dimensioned underneath (above, near the bottom of the board).
      const off = (at.y > BOARD.y + BOARD.h - 70 || (down && at.y > BOARD.y + 70) ? -46 : 46) * U;
      const y = at.y + off;
      line(ctx, from.x, y, at.x, y);
      line(ctx, from.x, y - 6 * U, from.x, y + 6 * U);
      line(ctx, at.x, y - 6 * U, at.x, y + 6 * U);
      label(ctx, t, (from.x + at.x) / 2, y + (off > 0 ? 13 : -13) * U, "center", 14, colour, "400", 2);
    } else if (Math.abs(c.dx) <= 1e-9 * c.r) {
      const off = (at.x > BOARD.x + BOARD.w - 90 || (right && at.x > BOARD.x + 90) ? -46 : 46) * U;
      const x = at.x + off;
      line(ctx, x, from.y, x, at.y);
      line(ctx, x - 6 * U, from.y, x + 6 * U, from.y);
      line(ctx, x - 6 * U, at.y, x + 6 * U, at.y);
      label(ctx, t, x + (off > 0 ? 8 : -8) * U, (from.y + at.y) / 2, off > 0 ? "left" : "right", 14, colour, "400", 2);
    } else {
      ctx.setLineDash([6, 5]);
      line(ctx, from.x, from.y, at.x, at.y);
      ctx.setLineDash([]);
      // Beside the middle, on the side away from the board's centre line.
      const len = Math.hypot(at.x - from.x, at.y - from.y);
      let nx = -(at.y - from.y) / len;
      let ny = (at.x - from.x) / len;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      label(ctx, t, (from.x + at.x) / 2 + nx * 14 * U, (from.y + at.y) / 2 + ny * 14 * U, "center", 14, colour, "400", 2);
    }
  }
}

/** The contributions that aren't 0, each with its place in the list, which gives its number and its colour. */
const nonZero = (cs: Contribution[]) => cs.map((c, i) => ({ c, i })).filter(({ c }) => c.magnitude > 0);

/** The first contribution with a direction: one of 0 has none. */
const lead = (cs: Contribution[]): Vec => (cs.find((c) => c.magnitude > 0) ?? cs[0]).vector;

/** Are the contributions all along one line (two or more of them)? */
function alongOneLine(cs: Contribution[]): boolean {
  if (cs.length < 2) return false;
  const u = lead(cs);
  return cs.every((c) => Math.abs(c.vector.x * u.y - c.vector.y * u.x) <= 1e-9 * c.magnitude * Math.hypot(u.x, u.y));
}

/** Beside a line: the perpendicular on the screen that points up (or left, for an upright line). */
function sideOf(v: Vec): Vec {
  const l = Math.hypot(v.x, v.y) || 1;
  let nx = -v.y / l;
  let ny = -v.x / l;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { x: nx, y: ny };
}

/** Scene pixels per unit of the vectors: the biggest 2,6 squares long, all of them on the board. */
function vectorScale(at: Vec, cs: Contribution[]): number {
  const net = sum(cs);
  const biggest = Math.max(Math.hypot(net.x, net.y), ...cs.map((c) => c.magnitude));
  if (!biggest) return 0;
  // Where each arrow ends, per unit: each one, the tail-to-head chain and the net.
  const ends: Vec[] = cs.map((c) => c.vector);
  let chain = { x: 0, y: 0 };
  for (const c of cs) {
    chain = { x: chain.x + c.vector.x, y: chain.y + c.vector.y };
    ends.push(chain);
  }
  let scale = (2.6 * SQ) / biggest;
  const m = 24 * U;
  for (const e of ends) {
    if (e.x > 0) scale = Math.min(scale, (BOARD.x + BOARD.w - m - at.x) / e.x);
    if (e.x < 0) scale = Math.min(scale, (BOARD.x + m - at.x) / e.x);
    if (e.y > 0) scale = Math.min(scale, (at.y - BOARD.y - m) / e.y);
    if (e.y < 0) scale = Math.min(scale, (at.y - BOARD.y - BOARD.h + m) / e.y);
  }
  return Math.max(scale, (0.9 * SQ) / biggest);
}

/**
 * Each contribution from the point it acts on, the tail-to-head sum (dashed) and the net (black). One of 0 is left out,
 * label and all: there is nothing to draw.
 */
function vectors(ctx: CanvasRenderingContext2D, scene: Scene, cs: Contribution[], look: Look) {
  const drawn = nonZero(cs);
  if (!drawn.length) return;
  const at = toPx(scene.target === "P" ? scene.p : scene.bodies[scene.target]);
  const net = sum(cs);
  const netSize = Math.hypot(net.x, net.y);
  const biggest = Math.max(netSize, ...cs.map((c) => c.magnitude));
  const scale = vectorScale(at, cs);
  const sym = symbolOf(scene);
  const colour = (i: number) => (look.screen ? VECTOR_COLOURS[i % VECTOR_COLOURS.length] : INK);
  const name = (i: number) => (cs.length === 1 ? sym : `${sym}_${i + 1}`);
  // A body, or P, near a spot on the board: a label there would hide it.
  const crowded = (x: number, y: number) =>
    scene.bodies.some((b, i) => Math.hypot(toPx(b).x - x, toPx(b).y - y) < dotRadius(scene, i) + 22 * U) ||
    (scene.target === "P" && Math.hypot(toPx(scene.p).x - x, toPx(scene.p).y - y) < 22 * U);
  // `outer`: the row furthest from the line, whose label goes outwards, clear of the next arrow in and its label.
  const tip = (x0: number, y0: number, dx: number, dy: number, s: string, c: string, outer = false) => {
    const len = Math.hypot(dx, dy) || 1;
    const x = x0 + dx + (dx / len) * 16 * U;
    const y = y0 + dy + (dy / len) * 14 * U;
    const n = sideOf({ x: dx, y: -dy });
    if (!crowded(x, y)) {
      const upright = Math.abs(dx) < len * 0.3;
      label(ctx, s, x, y, upright && !outer ? "center" : (upright ? n.x : dx) > 0 ? "left" : "right", 16, c, "700", 1);
      return;
    }
    // Beside the middle of the arrow instead.
    const side = alongOneLine(cs) && !outer ? -1 : 1;
    label(ctx, s, x0 + dx / 2 + n.x * 16 * U * side, y0 + dy / 2 + n.y * 16 * U * side, "center", 16, c, "700", 1);
  };

  // All along one line: each on its own row beside the line, so they don't hide one another; the net on the line.
  if (alongOneLine(cs)) {
    const n = sideOf(lead(cs));
    drawn.forEach(({ c, i }, row) => {
      const off = (row + 1) * 17 * U;
      const x0 = at.x + n.x * off;
      const y0 = at.y + n.y * off;
      const dx = c.vector.x * scale;
      const dy = -c.vector.y * scale;
      ctx.strokeStyle = colour(i);
      ctx.fillStyle = colour(i);
      ctx.lineWidth = 3 * U;
      vector(ctx, x0, y0, x0 + dx, y0 + dy, 13 * U);
      tip(x0, y0, dx, dy, name(i), colour(i), row === drawn.length - 1);
    });
  } else {
    drawn.forEach(({ c, i }) => {
      const dx = c.vector.x * scale;
      const dy = -c.vector.y * scale;
      ctx.strokeStyle = colour(i);
      ctx.fillStyle = colour(i);
      ctx.lineWidth = 3 * U;
      vector(ctx, at.x, at.y, at.x + dx, at.y + dy, 13 * U);
      tip(at.x, at.y, dx, dy, name(i), colour(i));
    });
    // Tail to head: each next one from the head of the one before, dashed.
    if (drawn.length > 1) {
      let x = at.x + drawn[0].c.vector.x * scale;
      let y = at.y - drawn[0].c.vector.y * scale;
      drawn.slice(1).forEach(({ c, i }) => {
        const dx = c.vector.x * scale;
        const dy = -c.vector.y * scale;
        ctx.strokeStyle = colour(i);
        ctx.fillStyle = colour(i);
        ctx.lineWidth = 2 * U;
        ctx.setLineDash([7 * U, 5 * U]);
        vector(ctx, x, y, x + dx, y + dy, 11 * U);
        ctx.setLineDash([]);
        x += dx;
        y += dy;
      });
    }
  }
  if (cs.length > 1 && netSize > 1e-9 * biggest) {
    const dx = net.x * scale;
    const dy = -net.y * scale;
    const c = look.screen ? "#000" : INK;
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineWidth = 4.2 * U;
    vector(ctx, at.x, at.y, at.x + dx, at.y + dy, 16 * U);
    tip(at.x, at.y, dx, dy, `${sym}_{net}`, c);
  }
}

/** Which ways things leave the point (screen angles), so its label can go where nothing is. */
function busyDirections(cs: Contribution[], look: BoardLook): number[] {
  const out: number[] = [];
  if (look.vectors && !look.question && nonZero(cs).length) {
    for (const { c } of nonZero(cs)) out.push(Math.atan2(-c.vector.y, c.vector.x));
    const net = sum(cs);
    if (Math.hypot(net.x, net.y) > 0) out.push(Math.atan2(-net.y, net.x));
    if (alongOneLine(cs)) {
      const n = sideOf(lead(cs));
      out.push(Math.atan2(n.y, n.x));
    }
  }
  if (look.distances) for (const c of cs) if (!(Math.abs(c.dx) <= 1e-9 * c.r || Math.abs(c.dy) <= 1e-9 * c.r)) out.push(Math.atan2(c.dy, -c.dx));
  return out;
}

function caption(ctx: CanvasRenderingContext2D, setup: Setup, look: BoardLook) {
  const y = BOARD.y + BOARD.h + 22 + (U - 1) * 6;
  const colour = look.screen ? "#455a64" : INK;
  let s: string;
  if (setup.kind === "planet") {
    const p = planetById(setup.planet);
    s = U > 1 ? "To scale. Dashed: 2R, 3R and 4R from the centre." : `Drawn to scale. The dashed circles are 2R, 3R and 4R from the centre of ${p.id === "earth" ? "the Earth" : p.name}.`;
  } else {
    const m = setup.square;
    s = `1 square = ${m < 1 ? `${given(m * 100)} cm` : `${given(m)} m`}`;
    if (setup.tab === "electric") s += "   ·   Field lines point from + to −";
    else s += "   ·   Field lines point in, towards each mass";
  }
  text(ctx, s, BOARD.x, y, "left", 14 * U, colour);
  if (setup.kind === "grid" && look.vectors && !look.question && U === 1) text(ctx, "Coloured: each one · black: the net · dashed: tail to head", BOARD.x + BOARD.w, y, "right", 13, colour);
}

// ---------- a planet ----------

const objectTop = (setup: PlanetSetup) => {
  const scene = sceneOf(setup);
  return toPx(scene.bodies[1]);
};

/** The circles at 2R, 3R and 4R from the centre. */
function shells(ctx: CanvasRenderingContext2D, setup: PlanetSetup, look: Look) {
  void setup;
  const c = toPx(PLANET_CENTRE);
  ctx.strokeStyle = look.screen ? "#cfd8dc" : "#999";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 6]);
  for (let k = 2; k <= 4; k++) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, k * PLANET_RADIUS * SQ, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (let k = 2; k <= 4; k++) {
    const a = -Math.PI / 2 - 0.62;
    label(ctx, `${k}R`, c.x + Math.cos(a) * k * PLANET_RADIUS * SQ, c.y + Math.sin(a) * k * PLANET_RADIUS * SQ, "center", U > 1 ? 14 : 13, look.screen ? "#78909c" : INK, "400", 3);
  }
}

/** Light or dark writing on a colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? "#1d2733" : "#fff";
}

function planet(ctx: CanvasRenderingContext2D, setup: PlanetSetup, look: Look) {
  const p = planetById(setup.planet);
  const c = toPx(PLANET_CENTRE);
  const R = PLANET_RADIUS * SQ;
  ctx.beginPath();
  ctx.arc(c.x, c.y, R, 0, 2 * Math.PI);
  ctx.fillStyle = look.screen ? p.colour : "#eee";
  ctx.fill();
  ctx.strokeStyle = look.screen ? "rgba(0, 0, 0, 0.3)" : INK;
  ctx.lineWidth = look.screen ? 1 : 1.6;
  ctx.stroke();
  const colour = look.screen ? LABEL : INK;
  const name = p.name.replace(/^the /, "The ");
  // Its name on it, clear of the object, or on a phone, where it is too wide for that, over its mass and radius in the corner.
  if (phone) label(ctx, name, BOARD.x + 12, BOARD.y + BOARD.h - 20 - 44 * U, "left", 15, colour, "700");
  else text(ctx, name, c.x - R * 0.55, c.y - R * 0.42, "center", 16, look.screen ? inkOn(p.colour) : INK, "700");
  label(ctx, `M = ${given(p.mass)} kg`, BOARD.x + 12, BOARD.y + BOARD.h - 20 - 22 * U, "left", 14, colour);
  label(ctx, `R = ${given(p.radius)} m`, BOARD.x + 12, BOARD.y + BOARD.h - 20, "left", 14, colour);
}

/** The object, its height and its weight. */
function planetObject(ctx: CanvasRenderingContext2D, setup: PlanetSetup, look: BoardLook) {
  const p = planetById(setup.planet);
  const o = objectTop(setup);
  const colour = look.screen ? LABEL : INK;
  // A block resting with its base at the object's height.
  const w = 26 * U;
  const h = 18 * U;
  const block = () => {
    ctx.fillStyle = look.screen ? "#ffb74d" : "#fff";
    ctx.strokeStyle = look.screen ? "#8d5a00" : INK;
    ctx.lineWidth = 1.6;
    ctx.fillRect(o.x - w / 2, o.y - h, w, h);
    ctx.strokeRect(o.x - w / 2, o.y - h, w, h);
  };
  block();
  phone?.map.box([o.x - w / 2, o.y - h, o.x + w / 2, o.y]);
  label(ctx, `m = ${given(setup.mass)} kg`, o.x - w / 2 - 10 * U, o.y - h / 2, "right", 15, colour);
  const heightShown = setup.height > 0 && look.distances;
  if (heightShown) {
    const surface = toPx({ x: PLANET_CENTRE.x, y: PLANET_CENTRE.y - PLANET_RADIUS });
    const x = o.x + 52 * U;
    ctx.strokeStyle = look.screen ? "#546e7a" : INK;
    ctx.lineWidth = 1.2;
    line(ctx, x, surface.y, x, o.y);
    line(ctx, x - 6 * U, surface.y, x + 6 * U, surface.y);
    line(ctx, x - 6 * U, o.y, x + 6 * U, o.y);
    label(ctx, `h = ${formatNumber(setup.height / 1000, 0)} km`, x + 8 * U, (surface.y + o.y) / 2, "left", 14, look.screen ? "#546e7a" : INK);
  }
  if (look.vectors && !look.question) {
    const g = gFor(p, setup.height);
    // From the middle of the block, to scale below it: 100 px on the surface.
    const out = Math.max(6, 100 * (g / gFor(p, 0)));
    const c = look.screen ? VECTOR_COLOURS[0] : INK;
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineWidth = 3.2 * U;
    vector(ctx, o.x, o.y - h / 2, o.x, o.y + out, Math.min(13 * U, out + 4));
    const weight = `w = ${ans(setup.mass * g)} N`;
    // With the height drawn on the right, the weight goes on the left, under the mass, clear of it.
    if (heightShown) label(ctx, weight, o.x - 12 * U, o.y + Math.max(out - 12, 14 * U), "right", 15, c, "700");
    else label(ctx, weight, o.x + 12 * U, o.y + Math.max(out - 12, 4), "left", 15, c, "700");
  }
}

// ---------- dragging ----------

/** What is under a point on the board: a body, P or the object; null for nothing. */
export function hit(setup: Setup, at: Vec): "P" | number | null {
  const scene = sceneOf(setup);
  if (setup.kind === "planet") {
    const o = scene.bodies[1];
    // The block sits on its base: aim at it a little above.
    return Math.abs(at.x - o.x) < 0.8 && at.y < o.y + 0.5 && at.y > o.y - 1.1 ? 1 : null;
  }
  let best: "P" | number | null = null;
  let d = 0.7;
  if (scene.target === "P") {
    const dp = Math.hypot(at.x - scene.p.x, at.y - scene.p.y);
    if (dp < d) {
      d = dp;
      best = "P";
    }
  }
  scene.bodies.forEach((b, i) => {
    const di = Math.hypot(at.x - b.x, at.y - b.y);
    if (di < d) {
      d = di;
      best = i;
    }
  });
  return best;
}

// ---------- the graphs ----------

export interface GraphLayout {
  w: number;
  h: number;
  /** Each graph's plotting area: left, right, top, bottom. */
  first: [number, number, number, number];
  second: [number, number, number, number];
  /** Where each graph's caption goes, under it. */
  captions: [number, number];
  /** For a phone: the names and captions placed so that they can be bigger. */
  phone?: boolean;
}

export const WIDE_GRAPHS: GraphLayout = { w: 1000, h: 430, first: [92, 430, 64, 340], second: [602, 940, 64, 340], captions: [404, 404] };
export const NARROW_GRAPHS: GraphLayout = { w: 480, h: 880, first: [80, 420, 64, 340], second: [80, 420, 504, 780], captions: [404, 844] };
/** On a phone, one above the other as well, in fewer units, so that the writing is bigger. */
export const PHONE_GRAPHS: GraphLayout = { w: 420, h: 782, first: [58, 382, 66, 300], second: [58, 382, 462, 696], captions: [360, 756], phone: true };
/** Below this many CSS pixels across, the graphs go one above the other. */
export const NARROW_BELOW = 620;

export interface GraphLook extends Look {
  values: boolean;
  question: boolean;
}

/** An axis whose numbers are too big or too small to read: written × 10ⁿ in its label. */
function powerOf(s: Scale): { tick: (v: number) => string; times: string } {
  const e = s.max > 0 ? Math.floor(Math.log10(s.max) + 1e-9) : 0;
  if (e > -3 && e < 4) return { tick: (v) => formatTick(v, s.step), times: "" };
  const m = 10 ** e;
  return { tick: (v) => formatTick(v / m, s.step / m), times: `× 10${superscript(e)} ` };
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, colour: string, open = false) {
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, 2 * Math.PI);
  ctx.fillStyle = open ? "#fff" : colour;
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Dashed lines from a point to the two axes. */
function guides(ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number, colour: string) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 4]);
  line(ctx, f.X(x), f.Y(y), f.X(x), f.Y(0));
  line(ctx, f.X(x), f.Y(y), f.X(0), f.Y(y));
  ctx.setLineDash([]);
}

/** A graph's title, over the y-axis's name. */
const titleAt = (top: number, layout: GraphLayout) => top - (layout.phone ? 44 : 36);
/** The y-axis's name, on a phone clear of a curve that goes off the top. */
const nameUp = (layout: GraphLayout) => (layout.phone ? 14 : 0);

/** The line under a graph: on a phone from the picture's edge, in two lines if it's in two halves that don't fit on one. */
function under(ctx: CanvasRenderingContext2D, halves: string[], x: number, y: number, layout: GraphLayout, size: number, colour: string) {
  const whole = halves.join(" ");
  if (!layout.phone) return richText(ctx, whole, x, y, "left", size, colour);
  if (richWidth(ctx, whole, size) <= layout.w - 24) richText(ctx, whole, 12, y, "left", size, colour);
  else halves.forEach((s, i) => richText(ctx, s, 12, y + i * 19, "left", size, colour));
}

function clipTo(ctx: CanvasRenderingContext2D, f: Frame) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.left, f.top - 2, f.right - f.left + 2, f.bottom - f.top + 4);
  ctx.clip();
}

/** The graphs for the board: one pair's inverse-square law, or a planet's g. */
export function drawGraphs(ctx: CanvasRenderingContext2D, setup: Setup, look: GraphLook, source: number | null, layout: GraphLayout = WIDE_GRAPHS) {
  if (setup.kind === "planet") planetGraphs(ctx, setup, look, layout);
  else pairGraphs(ctx, setup, look, source, layout);
}

/** Which contribution the graphs are for: the chosen source, or the first. */
export function graphPair(setup: GridSetup, source: number | null): { c: Contribution; index: number } | null {
  const cs = contributions(sceneOf(setup));
  if (!cs.length) return null;
  const index = Math.max(0, cs.findIndex((c) => c.source === source));
  return { c: cs[index], index };
}

function pairGraphs(ctx: CanvasRenderingContext2D, setup: GridSetup, look: GraphLook, source: number | null, layout: GraphLayout) {
  const scene = sceneOf(setup);
  const pair = graphPair(setup, source);
  const title = look.screen ? "#455a64" : INK;
  if (!pair) {
    text(ctx, "Put another charge or mass on the board to see the graphs.", layout.w / 2, layout.h / 2, "center", 15, title);
    return;
  }
  const { c, index } = pair;
  const many = contributions(scene).length > 1;
  const sym = `${symbolOf(scene)}${many ? `_${index + 1}` : ""}`;
  const unit = unitOf(scene);
  const C = strengthAt(scene, c.source, 1);
  const curve = look.screen ? "#1565c0" : INK;
  const point = look.screen ? VECTOR_COLOURS[index % VECTOR_COLOURS.length] : INK;
  const who = scene.target === "P" ? `from ${bodyName(scene, c.source)}` : `${bodyName(scene, c.source)} on ${bodyName(scene, scene.target as number)}`;

  // F against r: up to the board's diagonal, the top at two squares.
  const xs = niceScale(0, Math.hypot(BOARD_W, BOARD_H) * scene.square, true, 5);
  const ys = niceScale(0, C / (2 * scene.square) ** 2, true, 5);
  const px = powerOf(xs);
  const py = powerOf(ys);
  const [l1, r1, t1, b1] = layout.first;
  const f1 = frame(l1, r1, t1, b1, xs, ys);
  drawAxes(ctx, f1, { xLabel: `r (${px.times}m)`, yLabel: `${sym} (${py.times}${unit})`, values: look.values, screen: look.screen, xTick: px.tick, yTick: py.tick, yNameUp: nameUp(layout) });
  richText(ctx, `${sym} against r (${who})`, (l1 + r1) / 2, titleAt(t1, layout), "center", 15, title, "700");
  const r0 = Math.sqrt(C / ys.max);
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= 200; k++) {
    const r = r0 + ((xs.max - r0) * k) / 200;
    // Without a charge or mass (C = 0) the curve starts at r = 0, where this would be 0 ÷ 0.
    pts.push([r, r > 0 ? C / (r * r) : 0]);
  }
  clipTo(ctx, f1);
  plot(ctx, f1, pts, curve, 2.6);
  const F = c.magnitude;
  const show = !look.question;
  // The point now, and half as far (four times) and twice as far (a quarter), where they fit.
  const marks = [
    { r: c.r / 2, F: 4 * F, name: "½r", open: true },
    { r: c.r, F, name: "r", open: false },
    { r: 2 * c.r, F: F / 4, name: "2r", open: true },
  ].filter((m) => m.r <= xs.max && m.F <= ys.max);
  if (show) {
    for (const m of marks) guides(ctx, f1, m.r, m.F, point);
    for (const m of marks) dot(ctx, f1.X(m.r), f1.Y(m.F), point, m.open);
  }
  ctx.restore();
  if (show) {
    for (const m of marks) label(ctx, m.name, f1.X(m.r) + 10, f1.Y(m.F) - 12, "left", 14, point, "700");
    if (F > ys.max) label(ctx, "r: off the top", f1.X(c.r) + 6, t1 + 8, "left", 13, point, "700");
  }
  const what = scene.target === "P" ? "field" : "force";
  const cap1 = show ? ["Half as far, 4 times;", `twice as far, a quarter (${ans(F / 4)} ${unit})`] : [`Twice as far: a quarter of the ${what}`];
  under(ctx, cap1, l1, layout.captions[0], layout, 14, look.screen ? "#37474f" : INK);

  // F against 1/r²: a straight line through the origin.
  const [l2, r2, t2, b2] = layout.second;
  const xs2 = niceScale(0, 1 / (r0 * r0), true, 5);
  const p2 = powerOf(xs2);
  const f2 = frame(l2, r2, t2, b2, xs2, ys);
  drawAxes(ctx, f2, { xLabel: `1/r² (${p2.times}m⁻²)`, yLabel: `${sym} (${py.times}${unit})`, values: look.values, screen: look.screen, xTick: p2.tick, yTick: py.tick, yNameUp: nameUp(layout) });
  richText(ctx, `${sym} against 1/r²`, (l2 + r2) / 2, titleAt(t2, layout), "center", 15, title, "700");
  clipTo(ctx, f2);
  plot(ctx, f2, [[0, 0], [xs2.max, C * xs2.max]], curve, 2.6);
  const marks2 = marks.map((m) => ({ ...m, x: 1 / (m.r * m.r) })).filter((m) => m.x <= xs2.max);
  if (show) {
    for (const m of marks2) guides(ctx, f2, m.x, m.F, point);
    for (const m of marks2) dot(ctx, f2.X(m.x), f2.Y(m.F), point, m.open);
  }
  ctx.restore();
  // Labels above and to the left: clear of the line, which rises to the right.
  if (show && layout.phone) {
    // On a phone to the right, under the line; two points too close for a label each share one, the nearer to the origin first.
    const rest = [...marks2].sort((a, b) => a.x - b.x);
    while (rest.length) {
      const names = [rest.shift()!];
      while (rest.length && f2.X(rest[0].x) - f2.X(names[names.length - 1].x) < 34) names.push(rest.shift()!);
      const m = names[names.length - 1];
      label(ctx, names.map((n) => n.name).join(", "), f2.X(m.x) + 10, Math.min(f2.Y(m.F) + 4, f2.bottom - 11), "left", 14, point, "700");
    }
  } else if (show) {
    for (const m of marks2) {
      const x = f2.X(m.x);
      if (x - f2.left < 40) label(ctx, m.name, x + 10, f2.Y(m.F) - 3, "left", 14, point, "700");
      else label(ctx, m.name, x - 10, f2.Y(m.F) - 12, "right", 14, point, "700");
    }
  }
  under(ctx, [`A straight line through the origin: ${symbolOf(scene)} ∝ 1/r²`], l2, layout.captions[1], layout, 14, look.screen ? "#37474f" : INK);
}

function planetGraphs(ctx: CanvasRenderingContext2D, setup: PlanetSetup, look: GraphLook, layout: GraphLayout) {
  const p = planetById(setup.planet);
  const title = look.screen ? "#455a64" : INK;
  const curve = look.screen ? "#1565c0" : INK;
  const point = look.screen ? VECTOR_COLOURS[0] : INK;
  const gS = gAt(p, p.radius);
  const r = p.radius + setup.height;
  const g = gFor(p, setup.height);
  // Twice as far out, on the curve itself.
  const g2 = gAt(p, 2 * r);
  const show = !look.question;
  const the = p.id === "earth" ? "the Earth" : p.name;

  // g against r, from the surface out to 4R.
  const xs = niceScale(0, 4 * p.radius, true, 5);
  const ys = niceScale(0, gS, true, 5);
  const px = powerOf(xs);
  const [l1, r1, t1, b1] = layout.first;
  const f1 = frame(l1, r1, t1, b1, xs, ys);
  drawAxes(ctx, f1, { xLabel: `r (${px.times}m)`, yLabel: "g (m·s⁻²)", values: look.values, screen: look.screen, xTick: px.tick, yNameUp: nameUp(layout) });
  text(ctx, `g against r, outside ${the}`, (l1 + r1) / 2, titleAt(t1, layout), "center", 15, title, "700");
  // Inside the planet: not part of the law here; shaded.
  ctx.fillStyle = look.screen ? "rgba(96, 125, 139, 0.12)" : "rgba(0, 0, 0, 0.08)";
  ctx.fillRect(f1.X(0) + 1, f1.top, f1.X(p.radius) - f1.X(0) - 1, f1.bottom - f1.top);
  ctx.strokeStyle = look.screen ? "#78909c" : INK;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 4]);
  line(ctx, f1.X(p.radius), f1.top, f1.X(p.radius), f1.bottom);
  ctx.setLineDash([]);
  ctx.save();
  // On a phone where the lines across from the two points leave it the most room.
  const across = show ? [g, g2] : [];
  const room = (y: number) => Math.min(60, ...across.map((g) => Math.abs(f1.Y(g) - y)));
  const middle = (f1.top + f1.bottom) / 2;
  const places = layout.phone ? [middle, ...Array.from({ length: 13 }, (_, i) => f1.top + 58 + (i * (f1.bottom - f1.top - 116)) / 12)] : [middle];
  ctx.translate(f1.X(p.radius) - 9, places.reduce((best, y) => (room(y) > room(best) ? y : best)));
  ctx.rotate(-Math.PI / 2);
  text(ctx, "the surface: r = R", 0, 0, "center", 13, look.screen ? "#546e7a" : INK);
  ctx.restore();
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= 200; k++) {
    const x = p.radius + ((xs.max - p.radius) * k) / 200;
    pts.push([x, gAt(p, x)]);
  }
  clipTo(ctx, f1);
  plot(ctx, f1, pts, curve, 2.6);
  if (show) {
    if (2 * r <= xs.max) {
      guides(ctx, f1, 2 * r, g2, point);
      dot(ctx, f1.X(2 * r), f1.Y(g2), point, true);
    }
    guides(ctx, f1, r, g, point);
    dot(ctx, f1.X(r), f1.Y(g), point);
  }
  ctx.restore();
  if (show) {
    const high = f1.Y(g) - f1.top < 30;
    label(ctx, "the object", f1.X(r) + 10, f1.Y(g) + (high ? 14 : -13), "left", 14, point, "700");
    if (2 * r <= xs.max) label(ctx, "2r", f1.X(2 * r) + 10, f1.Y(g2) - 12, "left", 14, point, "700");
  }
  const cap = show ? [`g = ${gText(p, setup.height)} m·s⁻² where the object is;`, `at 2r, ${ans(g2)} m·s⁻²`] : ["Twice as far from the centre: a quarter of g"];
  under(ctx, cap, l1, layout.captions[0], layout, 14, look.screen ? "#37474f" : INK);

  // g on the surface of each, as bars.
  const [l2, r2, t2, b2] = layout.second;
  const left = l2 + (layout.phone ? 14 : 30);
  const gs = PLANETS.map((q) => gFor(q, 0));
  const xs2 = niceScale(0, Math.max(...gs), true, 5);
  const f2 = frame(left, r2, t2, b2, xs2, { min: 0, max: PLANETS.length, step: 1 });
  drawAxes(ctx, f2, { xLabel: "g (m·s⁻²)", yLabel: "", values: look.values, screen: look.screen, yTick: () => "" });
  text(ctx, "g on the surface", (l2 + r2) / 2, titleAt(t2, layout), "center", 15, title, "700");
  const rowH = (b2 - t2) / PLANETS.length;
  PLANETS.forEach((q, i) => {
    const y = t2 + rowH * (i + 0.5);
    const mine = q.id === p.id;
    const h = Math.min(18, rowH * 0.62);
    ctx.fillStyle = look.screen ? (mine ? q.colour : "#cfd8dc") : mine ? "#555" : "#ddd";
    ctx.fillRect(f2.X(0) + 1, y - h / 2, f2.X(gs[i]) - f2.X(0), h);
    if (mine) {
      ctx.strokeStyle = look.screen ? "#000" : INK;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(f2.X(0) + 1, y - h / 2, f2.X(gs[i]) - f2.X(0), h);
    }
    text(ctx, q.name.replace(/^the /, ""), f2.X(0) - 8, y, "right", 13, look.screen ? (mine ? "#000" : "#455a64") : INK, mine ? "700" : "400");
    if (!look.question || !mine) text(ctx, gText(q, 0), f2.X(gs[i]) + 6, y, "left", layout.phone ? 13 : 12, look.screen ? "#455a64" : INK, mine ? "700" : "400");
  });
  under(ctx, ["R and M: usual values (the Earth) and NASA (the rest)"], l2, layout.captions[1], layout, 13, look.screen ? "#546e7a" : INK);
}
