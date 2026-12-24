// Molecular Shape's pictures: the molecule as a ball-and-stick model that can
// be turned (its lone pairs as lobes, its bond dipoles as crossed arrows and
// the net dipole), with a panel of what it is; and a chart of the atoms'
// electronegativities with each bond's difference on the polarity scale.
// Drawn in scene units, so the same code paints the screen and the 300 dpi PNG.

import { formatFixed, formatNumber } from "../numbers";
import { FONT, INK, arrow, line, richText, text } from "../shared/canvas";
import { Bond, Model, Vec, arrangement, hasGroups, shapeWords } from "./vsepr";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 340;
/** The chart in teacher mode's panel. */
export const SMALL_W = 420;
export const SMALL_H = 330;
/** The chart on a phone: the same width, taller, for its bigger writing. */
export const SMALL_CHART_H = 360;
/** On a phone: a narrower, taller scene, with the model across it and what the molecule is under it. */
export const SMALL_APP_W = 490;
export const SMALL_APP_H = 874;
/** The small scene's part with the model in it: a finger there turns it, anywhere else scrolls the page. */
export const SMALL_MODEL = { top: 140, bottom: 610 };

/** How the model is turned: about the vertical axis, then tipped towards the viewer. */
export interface ModelView {
  yaw: number;
  pitch: number;
}

export const START_VIEW: ModelView = { yaw: 0.45, pitch: 0.3 };

export interface Look {
  screen: boolean;
  question: boolean;
  /** The lone pairs drawn. */
  lone: boolean;
  /** δ⁺/δ⁻ and the dipoles drawn. */
  dipoles: boolean;
  /** On a phone: drawn in the small scenes. */
  small?: boolean;
}

/** Whether a press at this height of the small scene takes hold of the model. */
export const holdsModel = (y: number) => y >= SMALL_MODEL.top && y <= SMALL_MODEL.bottom;

const CENTRE = { x: 330, y: 300 };
/** Scene units a bond length. */
const S = 170;
/** The eye's distance, in bond lengths, for a little perspective. */
const EYE = 6;
/** Where the model stands in a scene, and how long a bond is there. */
const BIG = { x: CENTRE.x, y: CENTRE.y, s: S };
const SMALL = { x: SMALL_APP_W / 2, y: (SMALL_MODEL.top + SMALL_MODEL.bottom) / 2, s: 162 };

const C = { dipole: "#d84315", net: "#d1ad53", lone: "rgba(126, 87, 194, 0.26)", loneEdge: "rgba(94, 53, 177, 0.75)", arc: "#8a6d1f", dim: "#5f6b76", stick: "#c3c9cf", stickEdge: "#5f6770" };

/** Each element's size (bond lengths) and colour: the usual model-kit colours. */
const ATOM: Record<string, { r: number; colour: string; label: string }> = {
  H: { r: 0.24, colour: "#f1f3f5", label: "#000" },
  C: { r: 0.36, colour: "#4a4f55", label: "#fff" },
  N: { r: 0.35, colour: "#3f63d8", label: "#fff" },
  O: { r: 0.34, colour: "#e0443a", label: "#fff" },
  F: { r: 0.29, colour: "#9ccc65", label: "#000" },
  Cl: { r: 0.36, colour: "#2fa84f", label: "#fff" },
  B: { r: 0.35, colour: "#f0a58f", label: "#000" },
  Be: { r: 0.33, colour: "#a5a52a", label: "#fff" },
  P: { r: 0.38, colour: "#f08a24", label: "#000" },
  S: { r: 0.38, colour: "#e8c22a", label: "#000" },
  A: { r: 0.38, colour: "#323276", label: "#fff" },
  X: { r: 0.3, colour: "#26a69a", label: "#fff" },
};
const atomOf = (e: string) => ATOM[e] ?? { r: 0.34, colour: "#9e9e9e", label: "#000" };

export function turn(v: Vec, view: ModelView): Vec {
  const [x, y, z] = v;
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

interface Pt {
  x: number;
  y: number;
  /** Towards the viewer, bond lengths. */
  z: number;
  /** The perspective's scale here. */
  k: number;
}

function project(v: Vec, view: ModelView, at = BIG): Pt {
  const [x, y, z] = turn(v, view);
  const k = EYE / (EYE - z);
  return { x: at.x + x * at.s * k, y: at.y - y * at.s * k, z, k };
}

const add = (a: Vec, b: Vec, t = 1): Vec => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v: Vec) => Math.hypot(v[0], v[1], v[2]);
const unit = (v: Vec): Vec => {
  const r = len(v) || 1;
  return [v[0] / r, v[1] / r, v[2] / r];
};
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A lone pair's two electrons, side by side across its lobe, towards its end. */
function electrons(l: Vec, view: ModelView, at: typeof BIG): Array<{ x: number; y: number; r: number; z: number }> {
  const c = project([0, 0, 0], view, at);
  const t = project([l[0] * 0.95, l[1] * 0.95, l[2] * 0.95], view, at);
  const dx = t.x - c.x;
  const dy = t.y - c.y;
  const L = Math.hypot(dx, dy);
  const nx = L > 1 ? -dy / L : 1;
  const ny = L > 1 ? dx / L : 0;
  return [-1, 1].map((s) => ({ x: c.x + dx * 0.68 + nx * s * 8 * t.k, y: c.y + dy * 0.68 + ny * s * 8 * t.k, r: 4.6 * t.k, z: t.z * 0.7 }));
}

/** Text with a white (or another) edge, so it reads over the model. */
function haloText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, colour: string, weight = "700", align: CanvasTextAlign = "center", edge = "rgba(255,255,255,0.92)") {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = edge;
  ctx.strokeText(s, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(s, x, y);
}

/** Wrap text to a width; returns the y below it. */
function wrap(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, width: number, size: number, colour: string, weight = "400"): number {
  ctx.font = `${weight} ${size}px ${FONT}`;
  let lineText = "";
  let yy = y;
  for (const w of s.split(" ")) {
    const next = lineText ? `${lineText} ${w}` : w;
    if (ctx.measureText(next).width > width && lineText) {
      text(ctx, lineText, x, yy, "left", size, colour, weight);
      lineText = w;
      yy += size * 1.28;
    } else lineText = next;
  }
  if (lineText) text(ctx, lineText, x, yy, "left", size, colour, weight);
  return yy + size * 1.28;
}

/** The pairs of bonds whose angle is marked: one pair, or for PCl₅ both of its angles. */
export function markedAngles(m: Model): Array<[number, number, number]> {
  const dirs = m.bonds.map((b) => unit(m.atoms[b.to].pos));
  const angleOf = (i: number, j: number) => (Math.acos(Math.max(-1, Math.min(1, dot(dirs[i], dirs[j])))) * 180) / Math.PI;
  const out: Array<[number, number, number]> = [];
  const want = m.bonding === 5 && m.lonePairs === 0 ? [90, 120] : [m.angle];
  for (const a of want) {
    search: for (let i = 0; i < dirs.length; i++)
      for (let j = i + 1; j < dirs.length; j++)
        if (Math.abs(angleOf(i, j) - a) < 1) {
          out.push([i, j, a]);
          break search;
        }
  }
  return out;
}

/** The angle's label: "≈ 107°" on a made-up molecule with lone pairs, where VSEPR only says "less than". */
function angleLabel(m: Model, a: number): string {
  const approx = m.formula.startsWith("AX") && m.lonePairs > 0;
  return `${approx ? "≈ " : ""}${formatNumber(a, 1)}°`;
}

/** The arc between two bonds: its size, and the point `t` round it, `r` bond lengths out. */
function arcOf(m: Model, i: number, j: number) {
  const u = unit(m.atoms[m.bonds[i].to].pos);
  const v = unit(m.atoms[m.bonds[j].to].pos);
  const theta = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
  // The arc's plane: through both bonds, or (for 180°) any plane holding the line.
  let w = unit(sub(v, [u[0] * Math.cos(theta), u[1] * Math.cos(theta), u[2] * Math.cos(theta)]));
  if (theta > 3.1) w = len(cross(u, [0, 1, 0])) > 0.1 ? unit(cross(cross(u, [0, 1, 0]), u)) : [0, 0, 1];
  const point = (t: number, r: number): Vec => add([u[0] * Math.cos(t) * r, u[1] * Math.cos(t) * r, u[2] * Math.cos(t) * r], w, Math.sin(t) * r);
  return { point, theta };
}

/** The atoms a polar bond's dipole points from and to: the less and the more electronegative one, whatever the central atom's own δ. */
const dipoleEnds = (m: Model, b: Bond): [number, number] => (dot(b.dipole, sub(m.atoms[b.to].pos, m.atoms[b.from].pos)) < 0 ? [b.to, b.from] : [b.from, b.to]);

/** On a laptop, each polar bond's arrow beside its bond, from δ⁺ to δ⁻, and which side of the bond it is on. */
function bigDipoles(m: Model, pts: Pt[]): Array<{ line: Line; side: [number, number] }> {
  const dipoles: Array<{ line: Line; side: [number, number] }> = [];
  let first: [number, number] | null = null;
  for (const b of m.bonds) {
    if (!b.polar) continue;
    const [from, to] = dipoleEnds(m, b).map((i) => pts[i]);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const L = Math.hypot(dx, dy);
    if (L < 40) continue;
    // Beside the bond on its outer side, away from the other atoms (and the angle's label).
    const others = m.bonds.filter((o) => o !== b).map((o) => pts[o.to]);
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2;
    const away = (sx: number, sy: number) => others.reduce((a, o) => a + Math.hypot(mx + sx * 30 - o.x, my + sy * 30 - o.y), 0);
    let nx = -dy / L;
    let ny = dx / L;
    // Where both sides are as good, rounding must not choose (the arrow would jump from side to side as the model
    // turns): the arrow then goes on the first arrow's side.
    const better = away(-nx, -ny) - away(nx, ny);
    if (Math.abs(better) > 1e-6 ? better > 0 : first && nx * first[0] + ny * first[1] < -0.5) {
      nx = -nx;
      ny = -ny;
    }
    first ??= [nx, ny];
    const off = 30;
    dipoles.push({ line: [from.x + dx * 0.22 + nx * off, from.y + dy * 0.22 + ny * off, from.x + dx * 0.8 + nx * off, from.y + dy * 0.8 + ny * off], side: [nx, ny] });
  }
  return dipoles;
}

export function drawModel(ctx: CanvasRenderingContext2D, m: Model, view: ModelView, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const showDip = look.dipoles && !q;
  const items: Array<{ z: number; draw: () => void }> = [];
  const at = look.small ? SMALL : BIG;
  const pts = m.atoms.map((a) => project(a.pos, view, at));
  const radius = (i: number) => atomOf(m.atoms[i].element).r;
  const dipoles = showDip && !look.small ? bigDipoles(m, pts) : [];

  // Bonds: sticks between the balls, one line a pair of electrons shared.
  for (const b of m.bonds) {
    const a = m.atoms[b.from].pos;
    const c = m.atoms[b.to].pos;
    const d = unit(sub(c, a));
    const p1 = project(add(a, d, radius(b.from) * 0.7), view, at);
    const p2 = project(add(c, d, -radius(b.to) * 0.7), view, at);
    items.push({
      z: (p1.z + p2.z) / 2,
      draw: () => {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L;
        const ny = dx / L;
        const k = (p1.k + p2.k) / 2;
        const offsets = b.order === 1 ? [0] : b.order === 2 ? [-7, 7] : [-10, 0, 10];
        const w = (b.order === 1 ? 13 : b.order === 2 ? 8 : 6) * k;
        ctx.lineCap = "round";
        for (const o of offsets) {
          const ox = nx * o * k;
          const oy = ny * o * k;
          ctx.strokeStyle = scr ? C.stickEdge : INK;
          ctx.lineWidth = w + 2.5;
          line(ctx, p1.x + ox, p1.y + oy, p2.x + ox, p2.y + oy);
          ctx.strokeStyle = scr ? C.stick : "#fff";
          ctx.lineWidth = w;
          line(ctx, p1.x + ox, p1.y + oy, p2.x + ox, p2.y + oy);
        }
        ctx.lineCap = "butt";
      },
    });
  }

  // Lone pairs: a lobe from the central atom with its two electrons.
  if (look.lone) {
    for (const l of m.lone) {
      const c = project([0, 0, 0], view, at);
      const t = project([l[0] * 0.95, l[1] * 0.95, l[2] * 0.95], view, at);
      items.push({
        z: t.z * 0.7,
        draw: () => {
          const dx = t.x - c.x;
          const dy = t.y - c.y;
          const L = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const w = 0.22 * at.s * t.k;
          const major = Math.max(w * 1.05, L * 0.5);
          const mx = c.x + dx * 0.55;
          const my = c.y + dy * 0.55;
          ctx.beginPath();
          ctx.ellipse(mx, my, major, w, ang, 0, Math.PI * 2);
          ctx.fillStyle = scr ? C.lone : "rgba(0,0,0,0.06)";
          ctx.fill();
          ctx.strokeStyle = scr ? C.loneEdge : INK;
          ctx.lineWidth = 1.6;
          ctx.setLineDash(scr ? [] : [5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = scr ? "#311b92" : INK;
          for (const e of electrons(l, view, at)) {
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    }
  }

  // The atoms: shaded balls with their symbols, and δ⁺ or δ⁻.
  m.atoms.forEach((a, i) => {
    const p = pts[i];
    const look3 = atomOf(a.element);
    const R = look3.r * at.s * p.k;
    items.push({
      z: p.z,
      draw: () => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
        if (scr) {
          const g = ctx.createRadialGradient(p.x - R * 0.35, p.y - R * 0.4, R * 0.1, p.x, p.y, R);
          g.addColorStop(0, "#ffffff");
          g.addColorStop(0.25, look3.colour);
          g.addColorStop(1, shade(look3.colour, 0.55));
          ctx.fillStyle = g;
        } else ctx.fillStyle = i === 0 ? "#e6e6e6" : "#fff";
        ctx.fill();
        ctx.strokeStyle = scr ? "rgba(0,0,0,0.35)" : INK;
        ctx.lineWidth = scr ? 1.2 : 2;
        ctx.stroke();
        // On a phone the writing goes on last, where it has room (smallMarks).
        if (look.small) return;
        const size = Math.max(14, Math.min(30, R * 0.62));
        richText(ctx, a.element, p.x, p.y + 1, "center", size, scr ? look3.label : INK, "700");
        if (!showDip || !a.charge) return;
        // The central atom's charge to its upper left, clear of the angle's label. An outer atom's to its upper right, or
        // to its upper left where a dipole's arrow is in the way.
        const y = p.y - R * 0.95;
        const free = (side: number) => !dipoles.some((d) => touches(lineAt(d.line, 9), { x: p.x + side * (R * 0.8 + 12), y, w: 12, h: 9 }));
        const side = i && (free(1) || !free(-1)) ? 1 : -1;
        haloText(ctx, a.charge === "+" ? "δ+" : "δ−", p.x + side * R * 0.8, y, 20, scr ? C.dipole : INK, "700", side > 0 ? "left" : "right");
      },
    });
  });

  const marks = look.small ? smallMarks(ctx, m, view, look) : null;
  marks?.arrows.forEach((a) => items.push({ z: a.z, draw: () => drawSmallDipole(ctx, a.line, scr) }));
  items.sort((a, b) => a.z - b.z);
  for (const it of items) it.draw();

  if (marks) {
    drawSmallMarks(ctx, m, marks, scr);
    drawDial(ctx, m, view, look, { x: 402, y: 76, r: 42, title: 15, note: 15, gap: 14, reach: 0.84 });
    if (scr) text(ctx, "Drag the model to turn it", SMALL_APP_W / 2, SMALL_MODEL.bottom + 16, "center", 15, C.dim);
    drawFacts(ctx, m, look);
    return;
  }

  // On top: the bond angles, the bond dipoles and the net dipole.
  for (const [i, j, a] of markedAngles(m)) {
    const { point, theta } = arcOf(m, i, j);
    const arc: Pt[] = [];
    for (let s = 0; s <= 24; s++) arc.push(project(point((theta * s) / 24, 0.5), view));
    ctx.strokeStyle = scr ? C.arc : INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    arc.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    const mid = project(point(theta / 2, 0.78), view);
    haloText(ctx, q ? "?" : angleLabel(m, a), mid.x, mid.y, 20, scr ? C.arc : INK);
  }

  if (showDip) {
    // Each polar bond's dipole: a crossed arrow beside the bond, from δ⁺ to δ⁻.
    for (const { line: [x1, y1, x2, y2], side: [nx, ny] } of dipoles) {
      const L = Math.hypot(x2 - x1, y2 - y1);
      ctx.strokeStyle = scr ? C.dipole : INK;
      ctx.fillStyle = scr ? C.dipole : INK;
      ctx.lineWidth = 2.6;
      arrow(ctx, x1, y1, x2, y2, 13);
      // The cross at the δ⁺ end.
      const cx = x1 + ((x2 - x1) / L) * 10;
      const cy = y1 + ((y2 - y1) / L) * 10;
      line(ctx, cx - nx * 8, cy - ny * 8, cx + nx * 8, cy + ny * 8);
    }
    // The molecule's own dipole (the bond dipoles added), on a dial in the corner so it
    // never hides an atom: it turns with the model, and its length is the dipole's size.
    drawDial(ctx, m, view, look, { x: 92, y: 120, r: 62, title: 15, note: 13, gap: 18, reach: 1 });
  }

  if (scr) text(ctx, "Drag the model to turn it", 30, APP_H - 24, "left", 14, C.dim);
  drawPanel(ctx, m, look);
}

// ---------- on a phone: the marks turn with the model, and no writing lies on other writing ----------

/** What lies within `r` of `at`, measured along the direction (x, y). */
interface Strip {
  x: number;
  y: number;
  at: number;
  r: number;
}
/** Something to keep clear of: what its strips have in common. */
type Shape = Strip[];
type Line = [number, number, number, number];

const strip = (x: number, y: number, px: number, py: number, r: number): Strip => ({ x, y, at: x * px + y * py, r });
const boxAt = (b: { x: number; y: number; w: number; h: number }): Shape => [strip(1, 0, b.x, b.y, b.w), strip(0, 1, b.x, b.y, b.h)];
const ballAt = (b: { x: number; y: number; r: number }): Shape => [...boxAt({ ...b, w: b.r, h: b.r }), strip(Math.SQRT1_2, Math.SQRT1_2, b.x, b.y, b.r), strip(Math.SQRT1_2, -Math.SQRT1_2, b.x, b.y, b.r)];
function lineAt([x1, y1, x2, y2]: Line, r: number): Shape {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  return [...boxAt({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: Math.abs(x2 - x1) / 2 + r, h: Math.abs(y2 - y1) / 2 + r }), strip((y1 - y2) / L, (x2 - x1) / L, x1, y1, r)];
}

/** From where to where a box (half its size w by h) is on the shape, on its way from (x, y) along (dx, dy); null if never. */
function onWay(shape: Shape, x: number, y: number, dx: number, dy: number, w: number, h: number): [number, number] | null {
  let from = -Infinity;
  let to = Infinity;
  for (const s of shape) {
    const reach = s.r + Math.abs(s.x) * w + Math.abs(s.y) * h;
    const off = s.x * x + s.y * y - s.at;
    const speed = s.x * dx + s.y * dy;
    if (Math.abs(speed) < 1e-9) {
      if (Math.abs(off) >= reach) return null;
      continue;
    }
    const a = (-reach - off) / speed;
    const b = (reach - off) / speed;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to ? [from, to] : null;
}
const touches = (shape: Shape, b: { x: number; y: number; w: number; h: number }) => {
  const way = onWay(shape, b.x, b.y, 1, 0, b.w, b.h);
  return !!way && way[0] < 0 && way[1] > 0;
};

/** The nearest place to (x, y) where the box is clear of the shapes, straight out in any direction; null if none is allowed. */
function clearPlace(x: number, y: number, w: number, h: number, shapes: Shape[], allowed: (x: number, y: number, way: number) => boolean): { x: number; y: number } | null {
  let found: { x: number; y: number } | null = null;
  let least = Infinity;
  for (let i = 0; i < 64 && least > 0; i++) {
    const dx = Math.cos((i * Math.PI) / 32);
    const dy = Math.sin((i * Math.PI) / 32);
    const ways = shapes.map((s) => onWay(s, x, y, dx, dy, w, h)).filter((v): v is [number, number] => !!v && v[1] > 0);
    ways.sort((a, b) => a[0] - b[0]);
    let way = 0;
    for (const [from, to] of ways) {
      if (from >= way) break;
      way = Math.max(way, to);
    }
    if (way >= least || !allowed(x + dx * way, y + dy * way, way)) continue;
    least = way;
    found = { x: x + dx * way, y: y + dy * way };
  }
  return found;
}

/** Writing at its middle, with half its width and height. */
interface Label {
  words: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SmallMarks {
  /** Each atom's ball, and how near it is. */
  balls: Array<{ x: number; y: number; r: number; z: number }>;
  /** Each atom's symbol, and its charge beside it: left out where a nearer atom hides them. */
  symbols: Array<Label & { atom: number; size: number }>;
  charges: Array<Label & { atom: number }>;
  /** Each polar bond's dipole beside its bond, from δ⁺ to δ⁻, with how near it is: left out where a nearer atom hides some of its head. */
  arrows: Array<{ bond: number; line: Line; z: number }>;
  arcs: Array<Array<{ x: number; y: number }>>;
  /** The angles, each on its arc, or as near as there is room and joined to it by a line. */
  angles: Array<Label & { leader: Line | null }>;
}

/** Which way a bond's arrow stands off it: away from the other bonds, or else from the angle that is marked. */
function offBond(m: Model, b: Bond): Vec {
  const way = (o: Bond) => unit(m.atoms[o.to].pos);
  const d = way(b);
  const others = m.bonds.filter((o) => o !== b).reduce((sum, o) => add(sum, way(o)), [0, 0, 0] as Vec);
  const [i, j] = markedAngles(m)[0] ?? [0, 0];
  const marked = way(m.bonds[m.bonds[i] === b ? j : i]);
  for (const v of [others, marked, [0, 1, 0], [1, 0, 0]] as Vec[]) {
    const across = add(v, d, -dot(v, d));
    if (len(across) > 0.1) return unit(add([0, 0, 0], across, -1));
  }
  return [0, 0, 1];
}

/** Everything written on the small scene's model at this view, and the marks it keeps clear of. */
export function smallMarks(ctx: CanvasRenderingContext2D, m: Model, view: ModelView, look: Look): SmallMarks {
  const showDip = look.dipoles && !look.question;
  const spot = (v: Vec) => project(v, view, SMALL);
  const balls = m.atoms.map((a) => {
    const p = spot(a.pos);
    return { x: p.x, y: p.y, z: p.z, r: atomOf(a.element).r * SMALL.s * p.k };
  });
  const half = (s: string, size: number) => {
    ctx.font = `700 ${size}px ${FONT}`;
    return ctx.measureText(s).width / 2;
  };
  const dots = look.lone ? m.lone.flatMap((l) => electrons(l, view, SMALL)) : [];

  // The symbols, the nearest atom's first: each at the middle of its ball, or as far out as it must be to clear the nearer ones.
  const symbols: SmallMarks["symbols"] = [];
  const charges: SmallMarks["charges"] = [];
  const order = balls.map((_, i) => i).sort((a, b) => balls[b].z - balls[a].z);
  order.forEach((i, n) => {
    const b = balls[i];
    const { element, charge } = m.atoms[i];
    const size = Math.max(17, Math.min(30, b.r * 0.62));
    const [w, h] = [half(element, size), size * 0.37];
    const nearer = [...order.slice(0, n).map((j) => ballAt(balls[j])), ...dots.filter((d) => d.z > b.z).map(ballAt), ...[...symbols, ...charges].map(boxAt)];
    const onBall = (_x: number, _y: number, way: number) => way <= b.r - Math.hypot(w, h);
    if (showDip && charge) {
      const words = charge === "+" ? "δ+" : "δ−";
      const wide = half(words, 20);
      // The two together, the charge at the symbol's upper right.
      const both = { dx: 1 + wide, dy: -5, w: w + 1 + wide, h: h + 5 };
      const place = clearPlace(b.x + both.dx, b.y + both.dy, both.w + 2, both.h + 2, nearer, onBall);
      if (place) {
        const [x, y] = [place.x - both.dx, place.y - both.dy];
        symbols.push({ words: element, x, y, w, h, atom: i, size });
        charges.push({ words, x: x + w + 2 + wide, y: y - h - 2, w: wide, h: 8, atom: i });
        return;
      }
    }
    const place = clearPlace(b.x, b.y, w + 2, h + 2, nearer, onBall);
    if (place) symbols.push({ words: element, ...place, w, h, atom: i, size });
  });

  // The dipoles stand still beside their bonds in the molecule itself, so none changes sides as it turns.
  const arrows: SmallMarks["arrows"] = [];
  if (showDip)
    m.bonds.forEach((bond, n) => {
      if (!bond.polar) return;
      const [tail, head] = dipoleEnds(m, bond);
      const off = offBond(m, bond);
      const beside = (t: number) => spot(add(add(m.atoms[tail].pos, sub(m.atoms[head].pos, m.atoms[tail].pos), t), off, 0.185));
      const [p, q] = [beside(0.22), beside(0.8)];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      const [dx, dy] = [(q.x - p.x) / (L || 1), (q.y - p.y) / (L || 1)];
      // Clear of its own two atoms' writing.
      let [from, to] = [0, L];
      for (const s of [...symbols, ...charges]) {
        const way = (s.atom === tail || s.atom === head) && onWay(boxAt(s), p.x, p.y, dx, dy, 7, 7);
        if (way && s.atom === tail) from = Math.max(from, way[1]);
        else if (way) to = Math.min(to, way[0]);
      }
      const z = Math.max(balls[tail].z, balls[head].z) + 1e-6;
      const hidden = (t: number) => balls.some((b) => b.z > z && Math.hypot(p.x + dx * t - b.x, p.y + dy * t - b.y) < b.r + 2);
      if (to - from < 20 || hidden(to) || hidden(to - 14)) return;
      arrows.push({ bond: n, line: [p.x + dx * from, p.y + dy * from, p.x + dx * to, p.y + dy * to], z });
    });
  // An arrow in front of an atom hides what it crosses there.
  const seen = <T extends Label & { atom: number }>(all: T[]) =>
    all.filter((s) => !arrows.some((a) => a.z > balls[s.atom].z && m.bonds[a.bond].from !== s.atom && m.bonds[a.bond].to !== s.atom && touches(lineAt(a.line, 8), s)));

  const marks: SmallMarks = { balls, symbols: seen(symbols), charges: [], arrows, arcs: [], angles: [] };
  marks.charges = seen(charges).filter((c) => marks.symbols.some((s) => s.atom === c.atom));

  const taken = [...[...marks.symbols, ...marks.charges].map(boxAt), ...arrows.map((a) => lineAt(a.line, 8)), ...dots.map(ballAt)];
  for (const [i, j, a] of markedAngles(m)) {
    const { point, theta } = arcOf(m, i, j);
    marks.arcs.push(Array.from({ length: 25 }, (_, s) => spot(point((theta * s) / 24, 0.5))));
    const words = look.question ? "?" : angleLabel(m, a);
    const [w, h] = [half(words, 20), 8];
    const like = spot(point(theta / 2, 0.78));
    const place = clearPlace(like.x, like.y, w + 4, h + 4, taken, (x, y) => Math.abs(x - SMALL.x) + w <= SMALL_APP_W / 2 - 3 && y - h >= SMALL_MODEL.top && y + h <= SMALL_MODEL.bottom);
    if (!place) continue;
    // Off its own place: a line from the label's edge to the middle of the arc.
    const on = spot(point(theta / 2, 0.5));
    const [dx, dy] = [on.x - place.x, on.y - place.y];
    const edge = Math.min((w + 4) / Math.abs(dx || 1e-9), (h + 4) / Math.abs(dy || 1e-9));
    const strayed = Math.hypot(place.x - like.x, place.y - like.y) > 24 && Math.hypot(dx, dy) * (1 - edge) > 12;
    const label = { words, ...place, w, h, leader: strayed ? ([place.x + dx * edge, place.y + dy * edge, on.x, on.y] as Line) : null };
    marks.angles.push(label);
    taken.push(boxAt(label));
  }
  return marks;
}

function drawSmallDipole(ctx: CanvasRenderingContext2D, [x1, y1, x2, y2]: Line, scr: boolean) {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const [dx, dy] = [(x2 - x1) / L, (y2 - y1) / L];
  // The cross at the δ⁺ end, and a smaller head where the bond points towards the viewer.
  const [cx, cy] = [x1 + dx * Math.min(9, L * 0.3), y1 + dy * Math.min(9, L * 0.3)];
  // On a white edge, so it reads over the balls.
  for (const edge of [4, 0]) {
    ctx.strokeStyle = ctx.fillStyle = edge ? "rgba(255,255,255,0.8)" : scr ? C.dipole : INK;
    ctx.lineWidth = 2.6 + edge;
    arrow(ctx, x1, y1, x2, y2, Math.min(13, L * 0.45));
    line(ctx, cx + dy * 8, cy - dx * 8, cx - dy * 8, cy + dx * 8);
  }
}

/** On top of the model: the angles' arcs, then the writing. */
function drawSmallMarks(ctx: CanvasRenderingContext2D, m: Model, marks: SmallMarks, scr: boolean) {
  ctx.strokeStyle = scr ? C.arc : INK;
  ctx.lineWidth = 2.2;
  for (const arc of marks.arcs) {
    ctx.beginPath();
    arc.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  ctx.lineWidth = 1.2;
  for (const a of marks.angles) if (a.leader) line(ctx, ...a.leader);
  for (const s of marks.symbols) {
    const atom = atomOf(m.atoms[s.atom].element);
    haloText(ctx, s.words, s.x, s.y + 1, s.size, scr ? atom.label : INK, "700", "center", scr ? shade(atom.colour, 0.1) : "#fff");
  }
  for (const a of marks.angles) haloText(ctx, a.words, a.x, a.y, 20, scr ? C.arc : INK);
  for (const c of marks.charges) haloText(ctx, c.words, c.x, c.y, 20, scr ? C.dipole : INK);
}

/** The net dipole on its dial: nothing when the dipoles aren't shown. */
function drawDial(ctx: CanvasRenderingContext2D, m: Model, view: ModelView, look: Look, dial: { x: number; y: number; r: number; title: number; note: number; gap: number; reach: number }) {
  const scr = look.screen;
  if (!look.dipoles || look.question) return;
  ctx.strokeStyle = scr ? "#d9dee3" : "#999";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(dial.x, dial.y, dial.r, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, "Net dipole", dial.x, dial.y - dial.r - dial.gap, "center", dial.title, scr ? C.dim : INK, "700");
  const below = dial.y + dial.r + dial.gap;
  if (m.polar) {
    const t = turn(unit(m.net), view);
    const reach = dial.r * dial.reach * Math.min(1, 0.45 + len(m.net) * 0.3);
    const k = EYE / (EYE - t[2]);
    const ex = t[0] * reach * k;
    const ey = -t[1] * reach * k;
    ctx.strokeStyle = scr ? C.net : INK;
    ctx.fillStyle = scr ? C.net : INK;
    ctx.lineWidth = 6;
    arrow(ctx, dial.x - ex * 0.5, dial.y - ey * 0.5, dial.x + ex, dial.y + ey, 18);
    // The crossed tail, as a dipole is drawn.
    const L = Math.hypot(ex, ey);
    if (L > 12) {
      const nx = -ey / L;
      const ny = ex / L;
      ctx.lineWidth = 3;
      const cx = dial.x - ex * 0.3;
      const cy = dial.y - ey * 0.3;
      line(ctx, cx - nx * 9, cy - ny * 9, cx + nx * 9, cy + ny * 9);
    }
    text(ctx, "towards the δ− side", dial.x, below, "center", dial.note, scr ? C.dim : INK);
  } else text(ctx, polarBondsOf(m) ? "the dipoles cancel" : "none: no polar bonds", dial.x, below, "center", dial.note, scr ? C.dim : INK);
}

const polarBondsOf = (m: Model) => m.bonds.some((b) => b.polar);

/** A colour darkened towards black by k (0 to 1). */
function shade(hex: string, k: number): string {
  const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${p.map((x) => Math.round(x * (1 - k))).join(",")})`;
}

/** The panel beside the model: what the molecule is, and (unless Question mode) its shape and polarity. */
function drawPanel(ctx: CanvasRenderingContext2D, m: Model, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const x = 690;
  const width = 290;
  const dim = scr ? C.dim : "#444";
  ctx.strokeStyle = scr ? "#d9dee3" : "#999";
  ctx.lineWidth = 1.2;
  line(ctx, x - 24, 40, x - 24, APP_H - 40);
  richText(ctx, m.formula, x, 72, "left", 46, INK, "700");
  let y = wrap(ctx, m.name, x, 118, width, 17, dim);
  y += 12;
  for (const [label, value] of facts(m, q)) {
    text(ctx, label, x, y, "left", 15, dim);
    y = wrap(ctx, value, x, y + 24, width, 21, INK, "700") + 8;
  }
}

/** What the molecule is, each with its name; in Question mode "?" for what is asked. */
function facts(m: Model, q: boolean): Array<[string, string]> {
  const pairs = m.bonding + m.lonePairs;
  const polarBonds = m.bonds.filter((b) => b.polar).length;
  return [
    [hasGroups(m) ? "Electron groups on the central atom" : "Electron pairs on the central atom", `${pairs}: ${m.bonding} bonding, ${m.lonePairs} lone`],
    [hasGroups(m) ? "Electron groups arranged" : "Electron pairs arranged", q ? "?" : arrangement(pairs)],
    ["Shape", q ? "?" : shapeWords(m.shape)],
    ["Bond angle", q ? "?" : m.angleText],
    ["Bonds", q ? "?" : polarBonds === 0 ? "non-polar" : polarBonds === m.bonds.length ? "polar" : "some polar, some not"],
    ["Molecule", q ? "?" : m.polar ? "polar" : polarBonds ? "non-polar: the dipoles cancel" : "non-polar"],
  ];
}

/** On a phone: the formula and name over the model, and the six facts in two columns under it. */
function drawFacts(ctx: CanvasRenderingContext2D, m: Model, look: Look) {
  const scr = look.screen;
  const dim = scr ? C.dim : "#444";
  richText(ctx, m.formula, 12, 42, "left", 40, INK, "700");
  wrap(ctx, m.name, 12, 88, 290, 16, dim);
  ctx.strokeStyle = scr ? "#d9dee3" : "#999";
  ctx.lineWidth = 1.2;
  line(ctx, 12, SMALL_MODEL.bottom + 40, SMALL_APP_W - 12, SMALL_MODEL.bottom + 40);
  const rows = facts(m, look.question);
  let y = SMALL_MODEL.bottom + 66;
  for (let i = 0; i < rows.length; i += 2) {
    let below = y;
    rows.slice(i, i + 2).forEach(([label, value], side) => {
      const x = side ? 264 : 12;
      const next = wrap(ctx, label, x, y, 246, 15, dim);
      below = Math.max(below, wrap(ctx, value, x, next + 5, side ? 220 : 246, 20, INK, "700"));
    });
    y = below + 14;
  }
}

// ---------- the electronegativity chart ----------

export function drawChart(ctx: CanvasRenderingContext2D, m: Model, look: Look, small = false) {
  const phone = small && look.small;
  const [W, H] = small ? [SMALL_W, phone ? SMALL_CHART_H : SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const dim = scr ? C.dim : "#444";

  // The bars: each different element's electronegativity, 0 to 4.
  const left = small ? 56 : 80;
  const right = small ? W - 24 : 500;
  const top = small ? 34 : 44;
  const bottom = phone ? 164 : small ? 150 : H - 64;
  const Y = (v: number) => bottom - (v / 4) * (bottom - top);
  ctx.lineWidth = 1;
  for (let v = 0; v <= 4; v++) {
    ctx.strokeStyle = scr ? "#e6eaee" : "#ddd";
    line(ctx, left, Y(v), right, Y(v));
    text(ctx, formatNumber(v, 1), left - 8, Y(v), "right", phone ? 15 : 13, dim);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  line(ctx, left, bottom, right, bottom);
  line(ctx, left, bottom, left, top - 8);
  text(ctx, "Electronegativity", left + 8, top - (phone ? 20 : 18), "left", phone ? 17 : 15, INK);
  const n = m.elements.length;
  const slot = (right - left) / Math.max(n, 2);
  m.elements.forEach((e, i) => {
    const cx = left + slot * (i + 0.5);
    const bw = Math.min(70, slot * 0.55);
    ctx.fillStyle = scr ? atomOf(e.symbol).colour : i === 0 ? "#bbb" : "#fff";
    ctx.fillRect(cx - bw / 2, Y(e.en), bw, bottom - Y(e.en));
    ctx.strokeStyle = scr ? "rgba(0,0,0,0.35)" : INK;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - bw / 2, Y(e.en), bw, bottom - Y(e.en));
    text(ctx, formatFixed(e.en, 1), cx, Y(e.en) - 13, "center", phone ? 17 : 15, INK, "700");
    richText(ctx, e.symbol, cx, bottom + 16, "center", phone ? 17 : 16, INK, "700");
    text(ctx, i === 0 ? "central" : "outer", cx, bottom + (phone ? 36 : 34), "center", phone ? 14 : 12, dim);
  });

  // The polarity scale: each kind of bond's ΔEN. Only 0 is non-polar; ionic begins at 2,1.
  const sx0 = small ? 30 : 580;
  const sx1 = small ? W - 30 : W - 40;
  const sy = phone ? 298 : small ? 272 : 170;
  const X = (d: number) => sx0 + (d / 3.3) * (sx1 - sx0);
  text(ctx, "ΔEN of each bond", sx0, sy - (phone ? 62 : small ? 60 : 82), "left", phone ? 17 : 15, INK);
  const bands: Array<[number, number, string, string]> = [
    [0, 2.1, "polar covalent", scr ? "#fde3d6" : "#eee"],
    [2.1, 3.3, "ionic", scr ? "#e4dcf3" : "#ddd"],
  ];
  const bandSize = phone ? 14 : small ? 11 : 13;
  for (const [a, b, label, fill] of bands) {
    ctx.fillStyle = fill;
    ctx.fillRect(X(a), sy, X(b) - X(a), 16);
    ctx.strokeStyle = scr ? "#9aa3ad" : INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(X(a), sy, X(b) - X(a), 16);
    // "polar covalent" stands clear of "non-polar", which begins at 0.
    text(ctx, label, (X(a) + (a ? 0 : phone ? 70 : 60) + X(b)) / 2, sy + 30, "center", bandSize, dim);
  }
  ctx.fillStyle = INK;
  ctx.fillRect(X(0) - 2, sy - 1, 4, 21);
  text(ctx, "non-polar", X(0) - 4, sy + 30, "left", bandSize, dim);
  for (const d of [0, 2.1, 3.3]) text(ctx, formatNumber(d, 1), X(d), sy + (phone ? 49 : small ? 46 : 50), "center", phone ? 14 : 12, dim);
  const kinds = new Map<string, number>();
  for (const b of m.bonds) kinds.set(`${m.atoms[b.from].element}–${m.atoms[b.to].element}`, b.difference);
  // On a phone the bonds' names stand in one row, moved apart where their marks are close: no leader crosses a name.
  const named = [...kinds.entries()].map(([name, d]) => ({ words: q ? name : `${name}: ${formatFixed(d, 1)}`, at: X(Math.min(3.3, d)) }));
  const places = phone ? inRow(ctx, named, 16, W) : [];
  [...kinds.entries()].forEach(([name, d], i) => {
    const x = X(Math.min(3.3, d));
    const lift = i % 2 ? 26 : 6;
    ctx.fillStyle = scr ? C.dipole : INK;
    ctx.beginPath();
    ctx.moveTo(x, sy - 2);
    ctx.lineTo(x - 7, sy - 13);
    ctx.lineTo(x + 7, sy - 13);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = scr ? C.dipole : INK;
    ctx.lineWidth = 1.2;
    if (phone) {
      // The leader ends short of the name, which stands clear over the marks.
      if (Math.abs(places[i] - x) > 2) line(ctx, x, sy - 13, places[i], sy - 20);
      richText(ctx, named[i].words, places[i], sy - 30, "center", 16, INK, "700");
      return;
    }
    if (lift > 6) line(ctx, x, sy - 13, x, sy - 13 - lift + 6);
    richText(ctx, q ? name : `${name}: ${formatFixed(d, 1)}`, x, sy - 22 - lift, "center", small ? 13 : 15, INK, "700");
  });
}

/** Centres for names side by side in one row, each as near its own mark as the others and the edges allow. */
function inRow(ctx: CanvasRenderingContext2D, names: Array<{ words: string; at: number }>, size: number, width: number): number[] {
  ctx.font = `700 ${size}px ${FONT}`;
  const order = names.map((n, i) => ({ ...n, i, w: ctx.measureText(n.words).width })).sort((a, b) => a.at - b.at);
  const gap = 14;
  // Names that would meet form a block, centred on the middle of their marks.
  const blocks = order.map((n) => ({ items: [n], w: n.w, from: n.at - n.w / 2 }));
  const place = (b: (typeof blocks)[number]) => {
    const middle = b.items.reduce((a, n) => a + n.at, 0) / b.items.length;
    b.from = Math.max(6, Math.min(width - 6 - b.w, middle - b.w / 2));
  };
  blocks.forEach(place);
  for (let k = 1; k < blocks.length; k++)
    if (blocks[k - 1].from + blocks[k - 1].w + gap > blocks[k].from) {
      blocks[k - 1].items.push(...blocks[k].items);
      blocks[k - 1].w += gap + blocks[k].w;
      blocks.splice(k, 1);
      place(blocks[k - 1]);
      k = 0;
    }
  const out: number[] = [];
  for (const b of blocks) {
    let x = b.from;
    for (const n of b.items) {
      out[n.i] = x + n.w / 2;
      x += n.w + gap;
    }
  }
  return out;
}
