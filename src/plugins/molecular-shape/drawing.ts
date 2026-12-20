// Molecular Shape's pictures: the molecule as a ball-and-stick model that can
// be turned (its lone pairs as lobes, its bond dipoles as crossed arrows and
// the net dipole), with a panel of what it is; and a chart of the atoms'
// electronegativities with each bond's difference on the polarity scale.
// Drawn in scene units, so the same code paints the screen and the 300 dpi PNG.

import { formatFixed, formatNumber } from "../numbers";
import { FONT, INK, arrow, line, richText, text } from "../shared/canvas";
import { Model, Vec, arrangement, shapeWords } from "./vsepr";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 340;
/** The chart in teacher mode's panel. */
export const SMALL_W = 420;
export const SMALL_H = 330;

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
}

const CENTRE = { x: 330, y: 300 };
/** Scene units a bond length. */
const S = 170;
/** The eye's distance, in bond lengths, for a little perspective. */
const EYE = 6;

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

function project(v: Vec, view: ModelView): Pt {
  const [x, y, z] = turn(v, view);
  const k = EYE / (EYE - z);
  return { x: CENTRE.x + x * S * k, y: CENTRE.y - y * S * k, z, k };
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

/** Text with a white edge, so it reads over the model. */
function haloText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, colour: string, weight = "700", align: CanvasTextAlign = "center") {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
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

export function drawModel(ctx: CanvasRenderingContext2D, m: Model, view: ModelView, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const showDip = look.dipoles && !q;
  const items: Array<{ z: number; draw: () => void }> = [];
  const pts = m.atoms.map((a) => project(a.pos, view));
  const radius = (i: number) => atomOf(m.atoms[i].element).r;

  // Bonds: sticks between the balls, one line a pair of electrons shared.
  for (const b of m.bonds) {
    const a = m.atoms[b.from].pos;
    const c = m.atoms[b.to].pos;
    const d = unit(sub(c, a));
    const p1 = project(add(a, d, radius(b.from) * 0.7), view);
    const p2 = project(add(c, d, -radius(b.to) * 0.7), view);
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
      const c = project([0, 0, 0], view);
      const t = project([l[0] * 0.95, l[1] * 0.95, l[2] * 0.95], view);
      items.push({
        z: t.z * 0.7,
        draw: () => {
          const dx = t.x - c.x;
          const dy = t.y - c.y;
          const L = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const w = 0.22 * S * t.k;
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
          // The two electrons, side by side across the lobe, towards its end.
          const ex = c.x + dx * 0.68;
          const ey = c.y + dy * 0.68;
          const nx = L > 1 ? -dy / L : 1;
          const ny = L > 1 ? dx / L : 0;
          ctx.fillStyle = scr ? "#311b92" : INK;
          for (const s of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(ex + nx * s * 8 * t.k, ey + ny * s * 8 * t.k, 4.6 * t.k, 0, Math.PI * 2);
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
    const R = look3.r * S * p.k;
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
        const size = Math.max(14, Math.min(30, R * 0.62));
        richText(ctx, a.element, p.x, p.y + 1, "center", size, scr ? look3.label : INK, "700");
        // The central atom's charge to its upper left, clear of the angle's label.
        if (showDip && a.charge) haloText(ctx, a.charge === "+" ? "δ+" : "δ−", p.x + (i ? R * 0.8 : -R * 0.8), p.y - R * 0.95, 20, scr ? C.dipole : INK, "700", i ? "left" : "right");
      },
    });
  });

  items.sort((a, b) => a.z - b.z);
  for (const it of items) it.draw();

  // On top: the bond angles, the bond dipoles and the net dipole.
  for (const [i, j, a] of markedAngles(m)) {
    const u = unit(m.atoms[m.bonds[i].to].pos);
    const v = unit(m.atoms[m.bonds[j].to].pos);
    const theta = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
    // The arc's plane: through both bonds, or (for 180°) any plane holding the line.
    let w = unit(sub(v, [u[0] * Math.cos(theta), u[1] * Math.cos(theta), u[2] * Math.cos(theta)]));
    if (theta > 3.1) w = len(cross(u, [0, 1, 0])) > 0.1 ? unit(cross(cross(u, [0, 1, 0]), u)) : [0, 0, 1];
    const r = 0.5;
    const arc: Pt[] = [];
    for (let s = 0; s <= 24; s++) {
      const t = (theta * s) / 24;
      arc.push(project(add([u[0] * Math.cos(t) * r, u[1] * Math.cos(t) * r, u[2] * Math.cos(t) * r], w, Math.sin(t) * r), view));
    }
    ctx.strokeStyle = scr ? C.arc : INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    arc.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    const mid = project(add([u[0] * Math.cos(theta / 2) * 0.78, u[1] * Math.cos(theta / 2) * 0.78, u[2] * Math.cos(theta / 2) * 0.78], w, Math.sin(theta / 2) * 0.78), view);
    haloText(ctx, q ? "?" : angleLabel(m, a), mid.x, mid.y, 20, scr ? C.arc : INK);
  }

  if (showDip) {
    // Each polar bond's dipole: a crossed arrow beside the bond, from δ⁺ to δ⁻.
    for (const b of m.bonds) {
      if (!b.polar) continue;
      const centreNeg = m.atoms[b.from].charge === "-";
      const from = pts[centreNeg ? b.to : b.from];
      const to = pts[centreNeg ? b.from : b.to];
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
      if (away(-nx, -ny) > away(nx, ny)) {
        nx = -nx;
        ny = -ny;
      }
      const off = 30;
      const x1 = from.x + dx * 0.22 + nx * off;
      const y1 = from.y + dy * 0.22 + ny * off;
      const x2 = from.x + dx * 0.8 + nx * off;
      const y2 = from.y + dy * 0.8 + ny * off;
      ctx.strokeStyle = scr ? C.dipole : INK;
      ctx.fillStyle = scr ? C.dipole : INK;
      ctx.lineWidth = 2.6;
      arrow(ctx, x1, y1, x2, y2, 13);
      // The cross at the δ⁺ end.
      const cx = x1 + (dx / L) * 10;
      const cy = y1 + (dy / L) * 10;
      line(ctx, cx - nx * 8, cy - ny * 8, cx + nx * 8, cy + ny * 8);
    }
    // The molecule's own dipole (the bond dipoles added), on a dial in the corner so it
    // never hides an atom: it turns with the model, and its length is the dipole's size.
    const dial = { x: 92, y: 120, r: 62 };
    ctx.strokeStyle = scr ? "#d9dee3" : "#999";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(dial.x, dial.y, dial.r, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, "Net dipole", dial.x, dial.y - dial.r - 18, "center", 15, scr ? C.dim : INK, "700");
    if (m.polar) {
      const t = turn(unit(m.net), view);
      const reach = dial.r * Math.min(1, 0.45 + len(m.net) * 0.3);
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
      text(ctx, "towards the δ− side", dial.x, dial.y + dial.r + 18, "center", 13, scr ? C.dim : INK);
    } else text(ctx, polarBondsOf(m) ? "the dipoles cancel" : "none: no polar bonds", dial.x, dial.y + dial.r + 18, "center", 13, scr ? C.dim : INK);
  }

  if (scr) text(ctx, "Drag the model to turn it", 30, APP_H - 24, "left", 14, C.dim);
  drawPanel(ctx, m, look);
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
  const pairs = m.bonding + m.lonePairs;
  const polarBonds = m.bonds.filter((b) => b.polar).length;
  const rows: Array<[string, string]> = [
    ["Electron pairs on the central atom", `${pairs}: ${m.bonding} bonding, ${m.lonePairs} lone`],
    ["Electron pairs arranged", q ? "?" : arrangement(pairs)],
    ["Shape", q ? "?" : shapeWords(m.shape)],
    ["Bond angle", q ? "?" : m.angleText],
    ["Bonds", q ? "?" : polarBonds === 0 ? "non-polar" : polarBonds === m.bonds.length ? "polar" : "some polar, some not"],
    ["Molecule", q ? "?" : m.polar ? "polar" : polarBonds ? "non-polar: the dipoles cancel" : "non-polar"],
  ];
  for (const [label, value] of rows) {
    text(ctx, label, x, y, "left", 15, dim);
    y = wrap(ctx, value, x, y + 24, width, 21, INK, "700") + 8;
  }
}

// ---------- the electronegativity chart ----------

export function drawChart(ctx: CanvasRenderingContext2D, m: Model, look: Look, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const dim = scr ? C.dim : "#444";

  // The bars: each different element's electronegativity, 0 to 4.
  const left = small ? 56 : 80;
  const right = small ? W - 24 : 500;
  const top = small ? 34 : 44;
  const bottom = small ? 150 : H - 64;
  const Y = (v: number) => bottom - (v / 4) * (bottom - top);
  ctx.lineWidth = 1;
  for (let v = 0; v <= 4; v++) {
    ctx.strokeStyle = scr ? "#e6eaee" : "#ddd";
    line(ctx, left, Y(v), right, Y(v));
    text(ctx, formatNumber(v, 1), left - 8, Y(v), "right", 13, dim);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  line(ctx, left, bottom, right, bottom);
  line(ctx, left, bottom, left, top - 8);
  text(ctx, "Electronegativity", left + 8, top - 18, "left", 15, INK);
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
    text(ctx, formatFixed(e.en, 1), cx, Y(e.en) - 13, "center", 15, INK, "700");
    richText(ctx, e.symbol, cx, bottom + 16, "center", 16, INK, "700");
    text(ctx, i === 0 ? "central" : "outer", cx, bottom + 34, "center", 12, dim);
  });

  // The polarity scale: each kind of bond's ΔEN, with where non-polar ends and ionic begins.
  const sx0 = small ? 30 : 580;
  const sx1 = small ? W - 30 : W - 40;
  const sy = small ? 272 : 170;
  const X = (d: number) => sx0 + (d / 3.3) * (sx1 - sx0);
  text(ctx, "ΔEN of each bond", sx0, sy - (small ? 60 : 82), "left", 15, INK);
  const bands: Array<[number, number, string, string]> = [
    [0, 0.4, "non-polar", scr ? "#e3e7eb" : "#fff"],
    [0.4, 2.1, "polar covalent", scr ? "#fde3d6" : "#eee"],
    [2.1, 3.3, "ionic", scr ? "#e4dcf3" : "#ddd"],
  ];
  for (const [a, b, label, fill] of bands) {
    ctx.fillStyle = fill;
    ctx.fillRect(X(a), sy, X(b) - X(a), 16);
    ctx.strokeStyle = scr ? "#9aa3ad" : INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(X(a), sy, X(b) - X(a), 16);
    text(ctx, label, (X(a) + X(b)) / 2, sy + 30, "center", small ? 11 : 13, dim);
  }
  for (const d of [0, 0.4, 2.1, 3.3]) text(ctx, formatNumber(d, 1), X(d), sy + (small ? 46 : 50), "center", 12, dim);
  const kinds = new Map<string, number>();
  for (const b of m.bonds) kinds.set(`${m.atoms[b.from].element}–${m.atoms[b.to].element}`, b.difference);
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
    if (lift > 6) line(ctx, x, sy - 13, x, sy - 13 - lift + 6);
    richText(ctx, q ? name : `${name}: ${formatFixed(d, 1)}`, x, sy - 22 - lift, "center", small ? 13 : 15, INK, "700");
  });
}
