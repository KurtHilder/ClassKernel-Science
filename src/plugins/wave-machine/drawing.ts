// The Wave Machine's pictures: the rope (or, for a longitudinal wave, a
// spring's coils) with what moves it at the left end and what holds it at the
// right, the labels, and the graph: displacement against position, or the red
// particle's displacement against time.

import { formatNumber } from "../numbers";
import { INK, arrow, line, richText, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import { LENGTH, WaveParams, WaveState, antinodes, displacementAt, drawnLongitudinalAmp, features, nodes, partsAt, standingWavelength, wavelength } from "./waveModel";
import type { WaveGraph } from "./waveStore";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 400;
export const SMALL_W = 420;
export const SMALL_H = 330;

export interface Look {
  screen: boolean;
  question: boolean;
  labels: boolean;
  parts: boolean;
}

const X0 = 90;
const X1 = 910;
const AXIS = 270;
/** Pixels per metre along the rope, and up and down. */
const HS = (X1 - X0) / LENGTH;
const VS = 120;
const X = (x: number) => X0 + x * HS;
const Y = (y: number) => AXIS - y * VS;

const C = { rope: "#455a64", bead: "#78909c", mark: "#e53935", label: "#323276", lambda: "#8a6d1f", a: "#2e7d32", b: "#ef6c00", dim: "#5f6b76" };
const n2 = (x: number) => formatNumber(x, 2);

/** An arrow from (x1, y1) to (x2, y2) in a colour. */
function arr(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string, width: number, head: number) {
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = width;
  arrow(ctx, x1, y1, x2, y2, head);
}

/** A dimension line from x1 to x2 at height y, with a label above it. */
function bracket(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, label: string, colour: string) {
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 1.6;
  line(ctx, x1, y - 7, x1, y + 7);
  line(ctx, x2, y - 7, x2, y + 7);
  arr(ctx, (x1 + x2) / 2, y, x1 + 1, y, colour, 1.6, 9);
  arr(ctx, (x1 + x2) / 2, y, x2 - 1, y, colour, 1.6, 9);
  richText(ctx, label, (x1 + x2) / 2, y - 14, "center", 16, colour, "700");
}

function equilibrium(ctx: CanvasRenderingContext2D, look: Look) {
  ctx.strokeStyle = look.screen ? "#b0bec5" : "#999";
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  line(ctx, X0, AXIS, X1, AXIS);
  ctx.setLineDash([]);
}

function ruler(ctx: CanvasRenderingContext2D, look: Look) {
  const y = 500;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  line(ctx, X0, y, X1, y);
  for (let m = 0; m <= LENGTH; m++) {
    line(ctx, X(m), y, X(m), y + (m % 5 === 0 ? 12 : 7));
    text(ctx, `${m}`, X(m), y + 24, "center", 12, look.screen ? C.dim : INK);
  }
  for (let m = 0.5; m < LENGTH; m += 1) line(ctx, X(m), y, X(m), y + 4);
  text(ctx, "position along the rope (m)", X1, y + 44, "right", 12, look.screen ? C.dim : INK);
}

/** The hand or vibrator at an end: a box on a rod, at displacement y. */
function driver(ctx: CanvasRenderingContext2D, side: "left" | "right", dy: number, look: Look, horizontal = false) {
  const x = side === "left" ? X0 : X1;
  const dir = side === "left" ? -1 : 1;
  ctx.fillStyle = look.screen ? "#cfd8dc" : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  if (horizontal) {
    // A piston pushing the spring along: a plate at the first coil, with its handle behind it.
    const px = x + dy * HS;
    ctx.beginPath();
    ctx.rect(px - 46, AXIS - 14, 40, 28);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    line(ctx, px - 6, AXIS - 64, px - 6, AXIS + 64);
    return;
  }
  const y = AXIS - dy * VS;
  line(ctx, x, y, x + dir * 22, y);
  ctx.beginPath();
  ctx.roundRect(x + dir * 22 + (dir < 0 ? -40 : 0), y - 16, 40, 32, 5);
  ctx.fill();
  ctx.stroke();
}

function wall(ctx: CanvasRenderingContext2D, side: "left" | "right", look: Look) {
  const x = side === "left" ? X0 : X1;
  const dir = side === "left" ? -1 : 1;
  ctx.fillStyle = look.screen ? "#b0bec5" : "#ddd";
  ctx.fillRect(side === "left" ? x - 18 : x, AXIS - 150, 18, 300);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(side === "left" ? x - 18 : x, AXIS - 150, 18, 300);
  for (let y = AXIS - 140; y < AXIS + 150; y += 16) line(ctx, x + dir * 18, y, x + dir * 6, y + 12);
  // The clamp.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x, AXIS, 5, 0, Math.PI * 2);
  ctx.fill();
}

function pole(ctx: CanvasRenderingContext2D, dy: number, look: Look) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  line(ctx, X1 + 8, AXIS - 170, X1 + 8, AXIS + 170);
  ctx.lineWidth = 3;
  ctx.strokeStyle = look.screen ? "#8a6d1f" : INK;
  ctx.beginPath();
  ctx.ellipse(X1 + 8, AXIS - dy * VS, 10, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look) {
  const scr = look.screen;
  const q = look.question;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, APP_W, APP_H);
  const longitudinal = p.mode === "waves" && p.kind === "longitudinal";
  if (!longitudinal) equilibrium(ctx, look);
  ruler(ctx, look);

  // The ends.
  const yAt = (x: number) => displacementAt(s, p, x);
  if (p.mode === "waves") {
    driver(ctx, "left", longitudinal ? yAt(0) * (drawnLongitudinalAmp(p) / p.amp) : yAt(0), look, longitudinal);
    text(ctx, longitudinal ? "The spring carries on: no reflection" : "The rope carries on: no reflection", X1 + 6, AXIS + (longitudinal ? 176 : 160), "right", 12, scr ? C.dim : INK);
  } else if (p.mode === "pulses") {
    driver(ctx, "left", yAt(0), look);
    driver(ctx, "right", yAt(LENGTH), look);
  } else if (p.mode === "reflection") {
    driver(ctx, "left", yAt(0), look);
    if (p.end === "fixed") wall(ctx, "right", look);
    else pole(ctx, yAt(LENGTH), look);
    text(ctx, p.end === "fixed" ? "A fixed end: tied to the wall" : "A free end: a ring that slides on a pole", X1 - 10, AXIS + 196, "right", 14, scr ? C.dim : INK, "700");
  } else {
    wall(ctx, "left", look);
    wall(ctx, "right", look);
  }

  if (longitudinal) drawSpring(ctx, p, s, look);
  else drawRope(ctx, p, s, look);

  // What it is, top left.
  let title: string;
  if (p.mode === "waves") title = `${p.kind === "transverse" ? "A transverse" : "A longitudinal"} wave: f = ${n2(p.f)} Hz, v = ${n2(p.v)} m·s⁻¹`;
  else if (p.mode === "pulses") title = "Two pulses meet: superposition";
  else if (p.mode === "reflection") title = `A pulse reflected at a ${p.end} end`;
  else title = `A standing wave: harmonic ${p.harmonic}, v = ${n2(p.v)} m·s⁻¹`;
  richText(ctx, title, 24, 34, "left", 18, INK, "700");
  if (p.mode === "waves") {
    arr(ctx, 700, 34, 800, 34, scr ? C.label : INK, 2.4, 12);
    text(ctx, "the wave travels", 690, 34, "right", 14, scr ? C.label : INK);
    if (!q) text(ctx, "The red particle only moves " + (p.kind === "transverse" ? "up and down" : "back and forth") + ": the energy travels, not the rope", 24, 62, "left", 14, scr ? C.dim : INK);
  }
}

function drawRope(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look) {
  const scr = look.screen;
  const q = look.question;
  // The parts that add up, dashed.
  if (look.parts && p.mode !== "waves") {
    const count = partsAt(s, p, 0).length;
    for (let k = 0; k < count; k++) {
      ctx.strokeStyle = scr ? (k % 2 ? C.b : C.a) : INK;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      let drawing = false;
      for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) {
        const y = partsAt(s, p, x)[k];
        // Leave out the flat rope either side of a pulse, so the dashes show only the hump.
        if (p.mode !== "standing" && Math.abs(y) < 1e-4) {
          drawing = false;
          continue;
        }
        if (drawing) ctx.lineTo(X(x), Y(y));
        else ctx.moveTo(X(x), Y(y));
        drawing = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // The standing wave's envelope.
  if (p.mode === "standing" && look.labels) {
    ctx.strokeStyle = scr ? "#cfd8dc" : "#bbb";
    ctx.lineWidth = 1;
    for (const sign of [1, -1]) {
      ctx.beginPath();
      for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) {
        const y = sign * 2 * p.amp * Math.sin((p.harmonic * Math.PI * x) / LENGTH);
        if (x === 0) ctx.moveTo(X(x), Y(y));
        else ctx.lineTo(X(x), Y(y));
      }
      ctx.stroke();
    }
  }
  // The rope, and its beads.
  ctx.strokeStyle = scr ? C.rope : INK;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) {
    const y = displacementAt(s, p, x);
    if (x === 0) ctx.moveTo(X(x), Y(y));
    else ctx.lineTo(X(x), Y(y));
  }
  ctx.stroke();
  ctx.fillStyle = scr ? C.bead : INK;
  for (let x = 0.5; x < LENGTH; x += 0.5) {
    ctx.beginPath();
    ctx.arc(X(x), Y(displacementAt(s, p, x)), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const ym = displacementAt(s, p, p.mark);
  ctx.fillStyle = scr ? C.mark : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(X(p.mark), Y(ym), 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (q || !look.labels) return;
  if (p.mode === "waves") {
    const { high, low } = features(s, p);
    for (const x of high) text(ctx, "crest", X(x), Y(p.amp) - 16, "center", 14, scr ? C.label : INK, "700");
    for (const x of low) text(ctx, "trough", X(x), Y(-p.amp) + 22, "center", 14, scr ? C.label : INK, "700");
    if (high.length >= 2) bracket(ctx, X(high[0]), X(high[1]), Y(p.amp) - 52, `λ = ${n2(wavelength(p))} m`, scr ? C.lambda : INK);
    if (high.length) {
      // The amplitude: from the rest position up to the last crest, labelled under the rest position.
      const x = X(high[high.length - 1]);
      arr(ctx, x, AXIS, x, Y(p.amp) + 2, scr ? C.a : INK, 1.8, 9);
      text(ctx, `A = ${n2(p.amp)} m`, x + 6, AXIS + 30, "left", 14, scr ? C.a : INK, "700");
    }
  } else if (p.mode === "standing") {
    // N under each node (nudged in off the walls at the ends), A over each antinode.
    for (const x of nodes(p)) text(ctx, "N", X(x) + (x <= 0 ? 14 : x >= LENGTH ? -14 : 0), AXIS + 2 * p.amp * VS + 34, "center", 17, scr ? C.label : INK, "700");
    for (const x of antinodes(p)) text(ctx, "A", X(x), AXIS - 2 * p.amp * VS - 18, "center", 17, scr ? C.label : INK, "700");
    const ns = nodes(p);
    if (ns.length >= 3) bracket(ctx, X(ns[0]), X(ns[2]), AXIS + 2 * p.amp * VS + 90, `λ = ${n2(standingWavelength(p))} m`, scr ? C.lambda : INK);
    else bracket(ctx, X(ns[0]), X(ns[1]), AXIS + 2 * p.amp * VS + 90, `λ/2 = ${n2(standingWavelength(p) / 2)} m`, scr ? C.lambda : INK);
  } else {
    // An arrow over each pulse, the way it is going.
    for (const pulse of s.pulses) {
      for (const [c, dir, amp] of reflectedOrNot(p, pulse)) {
        if (c < 0.6 || c > LENGTH - 0.6) continue;
        // Above a pulse that goes up, below one that goes down.
        const y = amp >= 0 ? Y(amp) - 30 : Y(amp) + 30;
        arr(ctx, X(c) - dir * 26, y, X(c) + dir * 26, y, scr ? C.label : INK, 2, 10);
      }
    }
  }
}

/** A pulse as it appears on the rope: itself, and in Reflection its reflection once it has reached the end. */
function reflectedOrNot(p: WaveParams, q: { c: number; dir: 1 | -1; amp: number }): Array<[number, 1 | -1, number]> {
  if (p.mode !== "reflection" || q.c <= LENGTH) return [[q.c, q.dir, q.amp]];
  return [[2 * LENGTH - q.c, -1, p.end === "fixed" ? -q.amp : q.amp]];
}

function drawSpring(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const k = drawnLongitudinalAmp(p) / p.amp;
  const spacing = 0.125;
  for (let x = 0; x <= LENGTH + 1e-9; x += spacing) {
    const at = X(x + displacementAt(s, p, x) * k);
    const marked = Math.abs(x - Math.round(p.mark / spacing) * spacing) < 1e-6;
    ctx.strokeStyle = marked ? (scr ? C.mark : INK) : scr ? C.rope : INK;
    ctx.lineWidth = marked ? 4 : 1.8;
    line(ctx, at, AXIS - 60, at, AXIS + 60);
  }
  if (q || !look.labels) return;
  const { high, low } = features(s, p);
  for (const x of high) text(ctx, "C", X(x), AXIS + 84, "center", 16, scr ? C.label : INK, "700");
  for (const x of low) text(ctx, "R", X(x), AXIS + 84, "center", 16, scr ? C.label : INK, "700");
  text(ctx, "C: compression   R: rarefaction", X1, AXIS + 120, "right", 13, scr ? C.dim : INK);
  if (high.length >= 2) bracket(ctx, X(high[0]), X(high[1]), AXIS - 90, `λ = ${n2(wavelength(p))} m`, scr ? C.lambda : INK);
}

// ---------- the graph ----------

export interface GraphData {
  kind: WaveGraph;
  p: WaveParams;
  s: WaveState;
  /** The red particle's displacement over the last stretch of time: [t, y]. */
  history: Array<[number, number]>;
}

export const graphTitle = (kind: WaveGraph) => (kind === "position" ? "Displacement–position" : "Displacement–time");

export function drawGraph(ctx: CanvasRenderingContext2D, d: GraphData, look: Look & { values: boolean }, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const scr = look.screen;
  const q = look.question;
  const { p, s } = d;
  const left = small ? 62 : 90;
  const right = W - (small ? 26 : 50);
  const top = small ? 30 : 40;
  const bottom = H - (small ? 46 : 58);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  const big = p.mode === "waves" ? 1 : 1.6;
  const yScale = { min: -big, max: big, step: big === 1 ? (small ? 0.5 : 0.25) : small ? 0.8 : 0.4 };
  const longitudinal = p.mode === "waves" && p.kind === "longitudinal";
  const yLabel = longitudinal ? "displacement along the spring (m)" : "displacement (m)";

  if (d.kind === "position") {
    const f = frame(left, right, top, bottom, { min: 0, max: LENGTH, step: small ? 2 : 1 }, yScale);
    drawAxes(ctx, f, { xLabel: "position (m)", yLabel, values: look.values, screen: scr, yTick: (v) => formatNumber(v, 2) });
    const pts: Array<[number, number]> = [];
    for (let x = 0; x <= LENGTH + 1e-9; x += 0.05) pts.push([x, displacementAt(s, p, x)]);
    plot(ctx, f, pts, scr ? C.rope : INK, 2.6);
    ctx.fillStyle = scr ? C.mark : INK;
    ctx.beginPath();
    ctx.arc(f.X(p.mark), f.Y(displacementAt(s, p, p.mark)), small ? 6 : 7, 0, Math.PI * 2);
    ctx.fill();
    if (!q && look.labels && p.mode === "waves") {
      const { high } = features(s, p);
      const hk = p.kind === "transverse" ? high : features(s, { ...p, kind: "transverse" }).high;
      if (hk.length >= 2) bracket(ctx, f.X(hk[0]), f.X(hk[1]), f.Y(p.amp) - 18, `λ = ${n2(wavelength(p))} m`, scr ? C.lambda : INK);
    }
    if (longitudinal && !small) text(ctx, "A longitudinal wave's displacement is along the spring; the graph draws it up and down.", left + 10, bottom + 46, "left", 13, scr ? C.dim : INK);
    return;
  }

  const t = s.t;
  const span = 10;
  // The window starts at a whole second, so that the marks are whole seconds too; it moves on a second at a time.
  const t0 = Math.max(0, Math.ceil(t - span - 1e-9));
  const f = frame(left, right, top, bottom, { min: t0, max: t0 + span, step: small ? 2 : 1 }, yScale);
  drawAxes(ctx, f, { xLabel: "time (s)", yLabel, values: look.values, screen: scr, yTick: (v) => formatNumber(v, 2), xTick: (v) => formatNumber(v, 0) });
  const pts = d.history.filter(([tt]) => tt >= t0);
  if (pts.length > 1) plot(ctx, f, pts, scr ? C.mark : INK, 2.6);
  if (!small) text(ctx, `The red particle, ${n2(p.mark)} m along the rope`, right, top - 14, "right", 13, scr ? C.dim : INK);
  if (!q && look.labels && p.mode === "waves") {
    // The period, between the particle's last two highest points.
    const peaks: number[] = [];
    for (let k = 1; k + 1 < pts.length; k++) {
      const [tt, y] = pts[k];
      if (y > 0.5 * p.amp && y >= pts[k - 1][1] && y > pts[k + 1][1]) peaks.push(tt);
    }
    if (peaks.length >= 2) {
      const [a, b] = peaks.slice(-2);
      bracket(ctx, f.X(a), f.X(b), f.Y(p.amp) - 18, `T = ${n2(b - a)} s`, scr ? C.lambda : INK);
    }
  }
}
