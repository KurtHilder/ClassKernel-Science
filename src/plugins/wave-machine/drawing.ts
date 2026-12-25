// The Wave Machine's pictures: the rope (or, for a longitudinal wave, a
// spring's coils) with what moves it at the left end and what holds it at the
// right, the labels, and the graph: displacement against position, or the red
// particle's displacement against time.

import { formatNumber } from "../numbers";
import { FONT, INK, arrow, line, richText, text } from "../shared/canvas";
import { AxesLook, Frame, drawAxes, frame, plot } from "../shared/graph";
import { LENGTH, WaveMode, WaveParams, WaveState, antinodes, displacementAt, drawnLongitudinalAmp, features, nodes, partsAt, period, standingWavelength, wavelength } from "./waveModel";
import type { WaveGraph } from "./waveStore";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 400;
export const SMALL_W = 420;
export const SMALL_H = 330;
/** On a phone each picture has a narrower, taller scene of its own, so that its writing is big enough to read. */
export const SMALL_APP_W = 450;
export const SMALL_APP_H: Record<WaveMode, number> = { waves: 440, pulses: 424, reflection: 450, standing: 490 };

export interface Look {
  screen: boolean;
  question: boolean;
  labels: boolean;
  parts: boolean;
  /** Squares behind the rope, with a scale for its displacement. */
  grid: boolean;
  /** On a phone: drawn in the small scene, and the graph's λ and T named there instead of numbered. */
  small?: boolean;
}

/** Where the rope is in a picture: its ends, its rest position, the pixels per metre along it, and up and down, and where the displacement scale's numbers end. */
interface Place {
  X0: number;
  X1: number;
  AXIS: number;
  HS: number;
  VS: number;
  SCALE: number;
  X: (x: number) => number;
  Y: (y: number) => number;
}
const place = (X0: number, X1: number, AXIS: number, VS: number, SCALE = 0): Place => {
  const HS = (X1 - X0) / LENGTH;
  return { X0, X1, AXIS, HS, VS, SCALE, X: (x) => X0 + x * HS, Y: (y) => AXIS - y * VS };
};
/** Left of the hand (or the wall) there is room for the displacement scale. */
const WIDE = place(110, 910, 270, 120, 50);
const WIDE_STANDING = place(110, 910, 270, 120, 84);
/** The spring has no displacement scale: its coils move along it. */
const WIDE_SPRING = place(90, 910, 270, 120);
/** On a phone, with room at the ends for what is there: the scale, the hand, the wall, or the amplitude's mark. */
const SMALL: Record<WaveMode, Place> = { waves: place(71, 406, 226, 90, 32), pulses: place(71, 406, 208, 90, 32), reflection: place(71, 428, 196, 90, 32), standing: place(49, 428, 206, 90, 32) };
/** The spring on a phone, with room for its piston, and for its last coil, to swing out 0,8 m. */
const SMALL_SPRING = place(64, 412, 226, 90);

const C = { rope: "#455a64", bead: "#78909c", mark: "#e53935", label: "#323276", lambda: "#8a6d1f", a: "#2e7d32", b: "#ef6c00", dim: "#5f6b76" };
/** The grid's lines, on the screen and in a saved picture: every one, and the darker ones at 1 m along and 0,5 m up. */
export const GRID = { screen: ["#e9edf0", "#c9d2d8"], print: ["#e4e4e4", "#c4c4c4"] };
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

/**
 * On a phone: a dimension line from x1 to x2 at height y, with its name in the middle. Where it's too short for that the
 * name goes right of it, or left of it at the edge of a picture W wide.
 */
function dimension(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, name: string, colour: string, W = SMALL_APP_W) {
  ctx.font = `700 16px ${FONT}`;
  const w = ctx.measureText(name).width;
  const long = x2 - x1;
  const mid = (x1 + x2) / 2;
  const inside = long >= w + 28;
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 1.6;
  line(ctx, x1, y - 6, x1, y + 6);
  line(ctx, x2, y - 6, x2, y + 6);
  // Too short for two arrowheads: the arrows point at it from outside.
  const out = long < 22;
  arr(ctx, out ? x1 - 18 : mid - (inside ? w / 2 + 4 : 0), y, out ? x1 - 1 : x1 + 1, y, colour, 1.6, 8);
  arr(ctx, out ? x2 + 18 : mid + (inside ? w / 2 + 4 : 0), y, out ? x2 + 1 : x2 - 1, y, colour, 1.6, 8);
  const gap = out ? 24 : 8;
  const right = x2 + gap + w < W - 4;
  text(ctx, name, inside ? mid : right ? x2 + gap : x1 - gap, y, inside ? "center" : right ? "left" : "right", 16, colour, "700");
}

/**
 * The grid behind the rope, to scale: a line every 0,5 m along it (where its beads are), down to the ruler, and every
 * 0,1 m up and down, numbered every 0,5 m. A metre up is drawn longer than a metre along, so each way has its own scale.
 * Behind a spring only the lines along it.
 */
function grid(ctx: CanvasRenderingContext2D, look: Look, { X0, X1, AXIS, SCALE, X, Y }: Place, mode: WaveMode, spring: boolean, toRuler: number, H: number) {
  const [fine, bold] = look.screen ? GRID.screen : GRID.print;
  // As far as the rope can go, in tenths of a metre: two pulses on each other, or a standing wave, reach 1,6 m.
  const far = mode === "waves" ? 10 : 16;
  const top = spring ? AXIS - (look.small ? 70 : 80) : Y(far / 10);
  ctx.lineWidth = 1;
  // The darker lines last, so that no fine one crosses them.
  for (const dark of [false, true]) {
    ctx.strokeStyle = dark ? bold : fine;
    for (let k = 0; k <= 2 * LENGTH; k++) if ((k % 2 === 0) === dark) line(ctx, X(k / 2), top, X(k / 2), toRuler);
    if (!spring) for (let k = -far; k <= far; k++) if ((k % 5 === 0) === dark) line(ctx, X0, Y(k / 10), X1, Y(k / 10));
  }
  if (spring) return;
  const colour = look.screen ? C.dim : INK;
  for (let k = -Math.floor(far / 5); k <= far / 5; k++) text(ctx, n2(k / 2).replace("-", "−"), SCALE, Y(k / 2), "right", look.small ? 14 : 12, colour);
  if (look.small) {
    // No room beside the numbers: under them, level with the ruler's name.
    for (const y of [H - 22, H - 6]) arr(ctx, 10, H - 14, 10, y, colour, 1.4, 6);
    text(ctx, "displacement (m)", 18, H - 14, "left", 14, colour);
    return;
  }
  ctx.save();
  ctx.translate(SCALE - 36, AXIS);
  ctx.rotate(-Math.PI / 2);
  text(ctx, "displacement (m)", 0, 0, "center", 12, colour);
  ctx.restore();
}

function equilibrium(ctx: CanvasRenderingContext2D, look: Look, { X0, X1, AXIS }: Place) {
  // Darker on the grid, to stand out from its lines.
  ctx.strokeStyle = look.screen ? (look.grid ? "#607d8b" : "#b0bec5") : look.grid ? "#555" : "#999";
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  line(ctx, X0, AXIS, X1, AXIS);
  ctx.setLineDash([]);
}

function ruler(ctx: CanvasRenderingContext2D, look: Look, { X0, X1, X }: Place, along: "rope" | "spring", y = 500, size = 12) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  line(ctx, X0, y, X1, y);
  for (let m = 0; m <= LENGTH; m++) {
    line(ctx, X(m), y, X(m), y + (m % 5 === 0 ? 12 : 7));
    text(ctx, `${m}`, X(m), y + 24, "center", size, look.screen ? C.dim : INK);
  }
  for (let m = 0.5; m < LENGTH; m += 1) line(ctx, X(m), y, X(m), y + 4);
  text(ctx, `position along the ${along} (m)`, X1, y + 44, "right", size, look.screen ? C.dim : INK);
}

/** The hand or vibrator at an end: a box on a rod, at displacement y. */
function driver(ctx: CanvasRenderingContext2D, side: "left" | "right", dy: number, look: Look, { X0, X1, AXIS, HS, VS }: Place, horizontal = false) {
  const [rod, w, h] = look.small ? [8, 28, 24] : [14, 40, 32];
  const x = side === "left" ? X0 : X1;
  const dir = side === "left" ? -1 : 1;
  ctx.fillStyle = look.screen ? "#cfd8dc" : "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  if (horizontal) {
    // A piston pushing the spring along: a plate at the first coil, with its handle behind it.
    const px = x + dy * HS;
    ctx.beginPath();
    // At a big amplitude it comes to the picture's edge: what is left of it there is shorter.
    const back = Math.max(4, px - 6 - w);
    ctx.rect(back, AXIS - (h - 4) / 2, px - 6 - back, h - 4);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    const plate = look.small ? 54 : 64;
    line(ctx, px - 6, AXIS - plate, px - 6, AXIS + plate);
    return;
  }
  const y = AXIS - dy * VS;
  line(ctx, x, y, x + dir * rod, y);
  ctx.beginPath();
  ctx.roundRect(x + dir * rod + (dir < 0 ? -w : 0), y - h / 2, w, h, 5);
  ctx.fill();
  ctx.stroke();
}

function wall(ctx: CanvasRenderingContext2D, side: "left" | "right", look: Look, { X0, X1, AXIS }: Place) {
  const x = side === "left" ? X0 : X1;
  const dir = side === "left" ? -1 : 1;
  const [thick, half] = look.small ? [14, 130] : [18, 150];
  ctx.fillStyle = look.screen ? "#b0bec5" : "#ddd";
  ctx.fillRect(side === "left" ? x - thick : x, AXIS - half, thick, 2 * half);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(side === "left" ? x - thick : x, AXIS - half, thick, 2 * half);
  for (let y = AXIS - half + 10; y < AXIS + half - (look.small ? 12 : 0); y += 16) line(ctx, x + dir * thick, y, x + dir * (thick - 12), y + 12);
  // The clamp.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x, AXIS, 5, 0, Math.PI * 2);
  ctx.fill();
}

function pole(ctx: CanvasRenderingContext2D, dy: number, look: Look, { X1, AXIS, VS }: Place) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  const half = look.small ? 156 : 170;
  line(ctx, X1 + 8, AXIS - half, X1 + 8, AXIS + half);
  ctx.lineWidth = 3;
  ctx.strokeStyle = look.screen ? "#8a6d1f" : INK;
  ctx.beginPath();
  ctx.ellipse(X1 + 8, AXIS - dy * VS, 10, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look) {
  const scr = look.screen;
  const q = look.question;
  const small = look.small;
  const longitudinal = p.mode === "waves" && p.kind === "longitudinal";
  const at = !small ? (longitudinal ? WIDE_SPRING : p.mode === "standing" ? WIDE_STANDING : WIDE) : longitudinal ? SMALL_SPRING : SMALL[p.mode];
  const { X1, AXIS } = at;
  const [W, H] = small ? [SMALL_APP_W, SMALL_APP_H[p.mode]] : [APP_W, APP_H];
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  if (look.grid) grid(ctx, look, at, p.mode, longitudinal, small ? H - 58 : 500, H);
  if (!longitudinal) equilibrium(ctx, look, at);
  const along = longitudinal ? "spring" : "rope";
  if (small) ruler(ctx, look, at, along, H - 58, 14);
  else ruler(ctx, look, at, along);

  // The ends.
  const yAt = (x: number) => displacementAt(s, p, x);
  /** A word about the right end, under it. */
  const atEnd = (words: string, x: number, y: number, size: number, weight: string) => text(ctx, words, small ? W - 10 : x, small ? H - 80 : y, "right", small ? 14 : size, scr ? C.dim : INK, weight);
  if (p.mode === "waves") {
    driver(ctx, "left", longitudinal ? yAt(0) * (drawnLongitudinalAmp(p) / p.amp) : yAt(0), look, at, longitudinal);
    atEnd(longitudinal ? "The spring carries on: no reflection" : "The rope carries on: no reflection", X1 + 6, AXIS + (longitudinal ? 176 : 160), 12, "400");
  } else if (p.mode === "pulses") {
    driver(ctx, "left", yAt(0), look, at);
    driver(ctx, "right", yAt(LENGTH), look, at);
  } else if (p.mode === "reflection") {
    driver(ctx, "left", yAt(0), look, at);
    if (p.end === "fixed") wall(ctx, "right", look, at);
    else pole(ctx, yAt(LENGTH), look, at);
    atEnd(p.end === "fixed" ? "A fixed end: tied to the wall" : "A free end: a ring that slides on a pole", X1 - 10, AXIS + 206, 14, "700");
  } else {
    wall(ctx, "left", look, at);
    wall(ctx, "right", look, at);
  }

  if (longitudinal) drawSpring(ctx, p, s, look, at);
  else drawRope(ctx, p, s, look, at);

  // What it is, top left.
  let title: string;
  if (p.mode === "waves") title = `${p.kind === "transverse" ? "A transverse" : "A longitudinal"} wave: f = ${n2(p.f)} Hz, v = ${n2(p.v)} m·s⁻¹`;
  else if (p.mode === "pulses") title = "Two pulses meet: superposition";
  else if (p.mode === "reflection") title = `A pulse reflected at a ${p.end} end`;
  else title = `A standing wave: harmonic ${p.harmonic}, v = ${n2(p.v)} m·s⁻¹`;
  richText(ctx, title, small ? 12 : 24, small ? 22 : 34, "left", small ? 16 : 18, INK, "700");
  if (p.mode === "waves") {
    const moves = "The red particle only moves " + (p.kind === "transverse" ? "up and down" : "back and forth");
    const energy = "the energy travels, not the rope";
    if (small) {
      text(ctx, "the wave travels", 12, 48, "left", 14, C.label);
      arr(ctx, 122, 48, 176, 48, C.label, 2.2, 11);
      if (!q) [`${moves}:`, energy].forEach((words, k) => text(ctx, words, 12, 74 + 18 * k, "left", 14, C.dim));
      return;
    }
    arr(ctx, 700, 34, 800, 34, scr ? C.label : INK, 2.4, 12);
    text(ctx, "the wave travels", 690, 34, "right", 14, scr ? C.label : INK);
    if (!q) text(ctx, `${moves}: ${energy}`, 24, 62, "left", 14, scr ? C.dim : INK);
  }
}

function drawRope(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look, at: Place) {
  const { AXIS, VS, X, Y } = at;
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
    ctx.strokeStyle = scr ? (look.grid ? "#90a4ae" : "#cfd8dc") : look.grid ? "#888" : "#bbb";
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
  if (look.small) return smallNames(ctx, p, s, at);
  if (p.mode === "waves") {
    const { high, low } = features(s, p);
    const each = everySoMany(p, at, 64);
    for (const x of high) if (numberOf(s, p, x, each) === 0) text(ctx, "crest", X(x), Y(p.amp) - 16, "center", 14, scr ? C.label : INK, "700");
    for (const x of low) if (numberOf(s, p, x, each) === 0) text(ctx, "trough", X(x), Y(-p.amp) + 22, "center", 14, scr ? C.label : INK, "700");
    if (high.length >= 2) bracket(ctx, X(high[0]), X(high[1]), Y(p.amp) - 52, `λ = ${n2(wavelength(p))} m`, scr ? C.lambda : INK);
    if (high.length) {
      // The amplitude: from the rest position up to the last crest, labelled over that crest, where the rope never comes.
      const x = X(high[high.length - 1]);
      arr(ctx, x, AXIS, x, Y(p.amp) + 2, scr ? C.a : INK, 1.8, 9);
      text(ctx, `A = ${n2(p.amp)} m`, x, Y(p.amp) - 35, "center", 14, scr ? C.a : INK, "700");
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
        // Above a pulse that goes up, below one that goes down, clear of the rope where another pulse is on top of it.
        const way = amp >= 0 ? 1 : -1;
        const y = Y(way * reachOf(s, p, c, amp, 0.35)) - way * 30;
        arr(ctx, X(c) - dir * 26, y, X(c) + dir * 26, y, scr ? C.label : INK, 2, 10);
      }
    }
  }
}

/**
 * The names on a phone's picture. Those of a wave ride along with it; the values, and the amplitude, stand still. With
 * many waves on the rope only every so many of them get a name, and each keeps it all the way along.
 */
function smallNames(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, { X0, X1, AXIS, HS, VS, X, Y }: Place) {
  if (p.mode === "standing") {
    // N under each node (nudged in off the walls at the ends), A over each antinode.
    const swing = 2 * p.amp * VS;
    const ns = nodes(p);
    for (const x of ns) text(ctx, "N", X(x) + (x <= 0 ? 12 : x >= LENGTH ? -12 : 0), AXIS + swing + 20, "center", 16, C.label, "700");
    for (const x of antinodes(p)) text(ctx, "A", X(x), AXIS - swing - 19, "center", 16, C.label, "700");
    const [end, name] = ns.length >= 3 ? [ns[2], `λ = ${n2(standingWavelength(p))} m`] : [ns[1], `λ/2 = ${n2(standingWavelength(p) / 2)} m`];
    return dimension(ctx, X(0), X(end), AXIS + swing + 46, name, C.lambda);
  }
  if (p.mode !== "waves") {
    for (const pulse of s.pulses)
      for (const [c, dir, amp] of reflectedOrNot(p, pulse)) {
        if (c < 0.6 || c > LENGTH - 0.6) continue;
        // Clear of the rope, which goes further out than this pulse where another one is on top of it.
        const way = amp >= 0 ? 1 : -1;
        const y = Y(way * reachOf(s, p, c, amp, 0.5)) - way * 22;
        arr(ctx, X(c) - dir * 16, y, X(c) + dir * 16, y, C.label, 2, 10);
      }
    return;
  }
  const long = p.kind === "longitudinal";
  const lambda = wavelength(p);
  const { high, low } = features(s, p);
  /** With room for a name every `gap` units: every how many waves one is named. */
  const every = (gap: number) => everySoMany(p, { HS }, gap);
  let top = AXIS - 50;
  if (long) {
    // C and R share a row, so R belongs halfway between two named C's: an odd number of waves apart.
    const each = every(56) | 1;
    for (const x of high) if (numberOf(s, p, x, each) === 0) text(ctx, "C", X(x), AXIS + 68, "center", 16, C.label, "700");
    for (const x of low) if (numberOf(s, p, x, each) === (each - 1) / 2) text(ctx, "R", X(x), AXIS + 68, "center", 16, C.label, "700");
    text(ctx, "C: compression   R: rarefaction", SMALL_APP_W - 10, AXIS + 100, "right", 14, C.dim);
  } else {
    const each = every(64);
    top = Y(p.amp) - 17;
    // Clear of the hand.
    for (const x of high) if (x > 0.6 && numberOf(s, p, x, each) === 0) text(ctx, "crest", X(x), top, "center", 14, C.label, "700");
    for (const x of low) if (x > 0.6 && numberOf(s, p, x, each) === 0) text(ctx, "trough", X(x), Y(-p.amp) + 19, "center", 14, C.label, "700");
    // The amplitude, past the rope's end: from the rest position up to the height of the crests.
    const x = X1 + 14;
    ctx.strokeStyle = C.a;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 5]);
    line(ctx, X0, Y(p.amp), x + 6, Y(p.amp));
    ctx.setLineDash([]);
    line(ctx, X1 + 4, AXIS, x + 6, AXIS);
    if (p.amp * VS > 14) arr(ctx, x, AXIS, x, Y(p.amp) + 1, C.a, 1.8, 8);
    text(ctx, "A", x + 9, (AXIS + Y(p.amp)) / 2, "left", 15, C.a, "700");
    text(ctx, `A = ${n2(p.amp)} m`, SMALL_APP_W - 10, 48, "right", 15, C.a, "700");
  }
  text(ctx, `λ = ${n2(lambda)} m`, long ? SMALL_APP_W - 10 : 340, 48, "right", 15, C.lambda, "700");
  const apart = oneWave(s, p, high);
  if (apart) dimension(ctx, X(apart[0]), X(apart[1]), top - 22, "λ", C.lambda);
}

/** With room for a name every `gap` units: every how many waves one is named. */
const everySoMany = (p: WaveParams, { HS }: Pick<Place, "HS">, gap: number) => Math.max(1, Math.ceil(gap / (wavelength(p) * HS)));

/** How far out, to the side of a pulse at c, the rope comes within `near` metres of its middle: further than the pulse where another one is on top of it. */
const reachOf = (s: WaveState, p: WaveParams, c: number, amp: number, near: number) =>
  Math.max(Math.abs(amp), ...[-1, -0.5, 0, 0.5, 1].map((d) => (amp >= 0 ? 1 : -1) * displacementAt(s, p, c + d * near)));

/** Which wave something at x belongs to, counted from the first one sent, over and over from 0 up to `each`. */
function numberOf(s: WaveState, p: WaveParams, x: number, each: number): number {
  const n = Math.floor(s.sent + s.phase / (2 * Math.PI) - x / wavelength(p) + 1e-6);
  return ((n % each) + each) % each;
}

/**
 * On a phone, the two crests (or compressions) that λ is marked between: the same two all the way along the rope, until
 * the first of them leaves it, so that the mark doesn't jump back with every new wave.
 */
function oneWave(s: WaveState, p: WaveParams, crests: number[]): [number, number] | null {
  // Never fewer than this many on the rope once it is full, so there is always a pair to go over to.
  const pairs = Math.max(1, Math.floor((LENGTH - 0.1) / wavelength(p)) - 1);
  for (let k = crests.length - 1; k > 0; k--) if (numberOf(s, p, crests[k], pairs) === 0) return [crests[k - 1], crests[k]];
  return null;
}

/** A pulse as it appears on the rope: itself, and in Reflection its reflection once it has reached the end. */
function reflectedOrNot(p: WaveParams, q: { c: number; dir: 1 | -1; amp: number }): Array<[number, 1 | -1, number]> {
  if (p.mode !== "reflection" || q.c <= LENGTH) return [[q.c, q.dir, q.amp]];
  return [[2 * LENGTH - q.c, -1, p.end === "fixed" ? -q.amp : q.amp]];
}

function drawSpring(ctx: CanvasRenderingContext2D, p: WaveParams, s: WaveState, look: Look, at: Place) {
  const { X1, AXIS, X } = at;
  const half = look.small ? 50 : 60;
  const scr = look.screen;
  const q = look.question;
  const k = drawnLongitudinalAmp(p) / p.amp;
  const spacing = 0.125;
  for (let x = 0; x <= LENGTH + 1e-9; x += spacing) {
    const coil = X(x + displacementAt(s, p, x) * k);
    const marked = Math.abs(x - Math.round(p.mark / spacing) * spacing) < 1e-6;
    ctx.strokeStyle = marked ? (scr ? C.mark : INK) : scr ? C.rope : INK;
    ctx.lineWidth = marked ? 4 : look.small ? 1.4 : 1.8;
    line(ctx, coil, AXIS - half, coil, AXIS + half);
  }
  if (q || !look.labels) return;
  if (look.small) return smallNames(ctx, p, s, at);
  const { high, low } = features(s, p);
  // C and R share a row, so R belongs halfway between two named C's: an odd number of waves apart.
  const each = everySoMany(p, at, 40) | 1;
  for (const x of high) if (numberOf(s, p, x, each) === 0) text(ctx, "C", X(x), AXIS + 84, "center", 16, scr ? C.label : INK, "700");
  for (const x of low) if (numberOf(s, p, x, each) === (each - 1) / 2) text(ctx, "R", X(x), AXIS + 84, "center", 16, scr ? C.label : INK, "700");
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
  // On a phone room is left above 1,6 m, so that no curve reaches the name of the axis.
  const big = p.mode === "waves" ? 1 : look.small ? 2 : 1.6;
  const yScale = { min: -big, max: big, step: big === 1 ? (small ? 0.5 : 0.25) : look.small ? 1 : small ? 0.8 : 0.4 };
  const longitudinal = p.mode === "waves" && p.kind === "longitudinal";
  /** λ or T between two highest points; on a phone the value stands still beside the axis's name. */
  const mark = (f: ReturnType<typeof frame>, a: number, b: number, name: string, value: string) => {
    const colour = scr ? C.lambda : INK;
    if (!look.small) return bracket(ctx, f.X(a), f.X(b), f.Y(p.amp) - 18, `${name} = ${value}`, colour);
    dimension(ctx, f.X(a), f.X(b), f.Y(p.amp) - 14, name, colour, W);
    text(ctx, `${name} = ${value}`, W - 10, top - 6, "right", 14, colour, "700");
  };
  const yLabel = longitudinal ? "displacement along the spring (m)" : "displacement (m)";
  const axes = (f: Frame, of: AxesLook) => {
    // The numbers and the name of the axis go under the plot, where the curve doesn't cross them.
    if (!look.small) return drawAxes(ctx, f, { ...of, xNamesBelow: true });
    drawAxes(ctx, f, { ...of, xLabel: "", xTick: () => "" });
    if (of.values) for (let v = f.x.min; v <= f.x.max; v += f.x.step) text(ctx, `${v}`, f.X(v), bottom + 15, "center", 13, C.dim);
    richText(ctx, of.xLabel, right + 12, bottom + (of.values ? 35 : 18), "right", 15, INK);
  };

  if (d.kind === "position") {
    const f = frame(left, right, top, bottom, { min: 0, max: LENGTH, step: small ? 2 : 1 }, yScale);
    axes(f, { xLabel: "position (m)", yLabel, values: look.values, screen: scr, yTick: (v) => formatNumber(v, 2) });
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
      const apart = look.small ? oneWave(s, p, hk) : hk.length >= 2 ? hk : null;
      if (apart) mark(f, apart[0], apart[1], "λ", `${n2(wavelength(p))} m`);
    }
    if (longitudinal && !small) text(ctx, "A longitudinal wave's displacement is along the spring; the graph draws it up and down.", left + 10, bottom + 46, "left", 13, scr ? C.dim : INK);
    return;
  }

  const t = s.t;
  const span = 10;
  // The window starts at a whole second, so that the marks are whole seconds too; it moves on a second at a time.
  const t0 = Math.max(0, Math.ceil(t - span - 1e-9));
  const f = frame(left, right, top, bottom, { min: t0, max: t0 + span, step: small ? 2 : 1 }, yScale);
  axes(f, { xLabel: "time (s)", yLabel, values: look.values, screen: scr, yTick: (v) => formatNumber(v, 2), xTick: (v) => formatNumber(v, 0) });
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
      // The peaks are read to a hundredth of a second; that doesn't show in the value.
      const T = Math.abs(b - a - period(p)) < 0.02 ? period(p) : b - a;
      mark(f, a, b, "T", `${n2(T)} s`);
    }
  }
}
