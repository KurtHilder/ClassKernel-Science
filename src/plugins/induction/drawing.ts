// Drawing the induction practicals: a solenoid with a centre-zero galvanometer
// and a bar magnet (EM-04), a coil clamped on a stand with a magnet dropping
// through it (EM-05), and two coils on an iron ring (EM-06) — and their graphs.
// Everything is drawn in scene units, so the screen and the 300 dpi PNG share
// the code; on paper the colour goes and the lines stay black.

import { niceScale } from "../scale";
import { formatFixed, formatNumber } from "../numbers";
import { FONT, INK, arrow, arrowHead, line, richText, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import { DROP_COIL, DropRun, MAGNET_LENGTH, PUSH_COIL, SHOWN_EMF, Trial, chargeCount, gradientThroughOrigin, releaseZ, trialTable } from "./induction";

export interface Look {
  screen: boolean;
  /** Question mode: the numbers and explanations hidden, what can be seen left. */
  question: boolean;
}

const GREY = "#455a64";
const COPPER = "#b87333";
const NORTH = "#d32f2f";
const SOUTH = "#1e5bb8";
const INDUCED = "#ef6c00";
const TRACE = "#1565c0";

const minus = (s: string) => s.replace(/^-/, "−");
/** A reading that rounds to zero is written without a minus sign. */
const unsigned0 = (s: string) => (/^-0([.,]0*)?$/.test(s) ? s.slice(1) : s);
export const mV = (v: number) => `${minus(unsigned0(formatFixed(v * 1000, 0)))} mV`;
export const volts = (v: number) => `${minus(unsigned0(formatFixed(v, 2)))} V`;

// ---------- shared pieces ----------

/**
 * A centre-zero galvanometer: a dial, a scale either side of zero and a needle
 * at `fraction` of full scale (negative to the left). Past full scale the
 * needle stops against the pin.
 */
export function galvanometer(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fraction: number, look: Look) {
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const pivot = { x, y: y + r * 0.45 };
  const reach = r * 1.05;
  ctx.lineWidth = 1.2;
  for (let k = -5; k <= 5; k++) {
    const a = -Math.PI / 2 + (k / 5) * (Math.PI / 3);
    const inner = k === 0 ? reach - 14 : reach - 8;
    line(ctx, pivot.x + Math.cos(a) * inner, pivot.y + Math.sin(a) * inner, pivot.x + Math.cos(a) * reach, pivot.y + Math.sin(a) * reach);
  }
  text(ctx, "G", x, y + r * 0.2, "center", Math.round(r * 0.36), INK, "700");
  const f = Math.max(-1.08, Math.min(1.08, fraction));
  const a = -Math.PI / 2 + f * (Math.PI / 3);
  ctx.strokeStyle = look.screen ? "#c62828" : INK;
  ctx.lineWidth = 2.4;
  line(ctx, pivot.x, pivot.y, pivot.x + Math.cos(a) * (reach - 3), pivot.y + Math.sin(a) * (reach - 3));
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

/** A bar magnet centred on (x, y), `len` long along `angle` (0: pointing right), its N end at the far end of `angle`. */
function barMagnet(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, thick: number, northAlong: boolean, vertical: boolean, look: Look) {
  ctx.save();
  ctx.translate(x, y);
  if (vertical) ctx.rotate(Math.PI / 2);
  // Along +x after rotation: the half at +x is N when northAlong.
  const halves: Array<[number, string, string]> = [
    [-len / 2, northAlong ? "S" : "N", northAlong ? SOUTH : NORTH],
    [0, northAlong ? "N" : "S", northAlong ? NORTH : SOUTH],
  ];
  for (const [x0, label, colour] of halves) {
    ctx.fillStyle = look.screen ? colour : label === "N" ? "#ddd" : "#fff";
    ctx.fillRect(x0, -thick / 2, len / 2, thick);
    ctx.save();
    ctx.translate(x0 + len / 4, 0);
    if (vertical) ctx.rotate(-Math.PI / 2);
    text(ctx, label, 0, 1, "center", Math.round(thick * 0.6), look.screen ? "#fff" : INK, "700");
    ctx.restore();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(-len / 2, -thick / 2, len, thick);
  ctx.restore();
}

/**
 * A solenoid: `loops` turns drawn as ellipses between x0 and x1 (horizontal)
 * or y0 and y1 (vertical). The back half of each turn is drawn by `back`, the
 * front half by `front`, so a magnet inside shows between them.
 */
function solenoidHalves(ctx: CanvasRenderingContext2D, cx: number, cy: number, length: number, radius: number, loops: number, vertical: boolean, half: "back" | "front", look: Look) {
  ctx.strokeStyle = look.screen ? (half === "back" ? "#d7a878" : COPPER) : INK;
  ctx.lineWidth = half === "back" ? 1.6 : 2.4;
  const across = radius * 0.22;
  for (let i = 0; i < loops; i++) {
    const t = loops === 1 ? 0 : -length / 2 + (i / (loops - 1)) * length;
    ctx.beginPath();
    if (vertical) {
      // Ellipse across the coil; back half above the axis line seen from slightly above.
      if (half === "back") ctx.ellipse(cx, cy + t, radius, across, 0, Math.PI, 2 * Math.PI);
      else ctx.ellipse(cx, cy + t, radius, across, 0, 0, Math.PI);
    } else {
      if (half === "back") ctx.ellipse(cx + t, cy, across, radius, 0, -Math.PI / 2, Math.PI / 2);
      else ctx.ellipse(cx + t, cy, across, radius, 0, Math.PI / 2, (3 * Math.PI) / 2);
    }
    ctx.stroke();
  }
}

/**
 * How many loops to draw for a coil of N turns: 100 turns draw 6 loops, rising
 * to 30 at 1 000 turns. The coil's length does not change, so more turns mean
 * more loops drawn closer together.
 */
export function loopsFor(turns: number): number {
  return Math.round(6 + ((turns - 100) / 900) * 24);
}

// ---------- EM-04: the magnet and the coil ----------

export const PUSH_W = 1000;
export const PUSH_H = 380;
/** Scene units a metre. */
const PUSH_SCALE = 2000;
export const PUSH_COIL_X = 720;
const PUSH_COIL_Y = 150;
const MAGNET_THICK = 34;

/** The magnet's centre on the screen for a position x (m, negative to the left of the coil's centre). */
export function pushMagnetX(x: number): number {
  return PUSH_COIL_X + x * PUSH_SCALE;
}
/** The position (m) for a scene x. */
export function pushPositionFor(sceneX: number): number {
  return (sceneX - PUSH_COIL_X) / PUSH_SCALE;
}
export function overPushMagnet(sx: number, sy: number, x: number): boolean {
  const mx = pushMagnetX(x);
  return Math.abs(sx - mx) < (MAGNET_LENGTH * PUSH_SCALE) / 2 + 14 && Math.abs(sy - PUSH_COIL_Y) < MAGNET_THICK + 14;
}

export interface PushScene {
  /** The magnet's position, m. */
  x: number;
  /** Its velocity, m·s⁻¹ (positive towards the coil). */
  v: number;
  pole: "N" | "S";
  /** The magnet's strength: "weak", "standard" or "strong". */
  strength: string;
  turns: number;
  emf: number;
  /** Full scale of the galvanometer, V. */
  fullScale: number;
  /** The needle, as a fraction of full scale (lagging the emf a little, as a real needle does). */
  needle: number;
  /**
   * The phase of the (+) charges, in turns of the loop. Increasing it moves
   * them up the front of the coil, so the sign of its change gives the current's direction.
   */
  charge: number;
}

/**
 * The motion arrow and its word sit on one fixed row above the coil, whatever
 * the magnet's place, so they never print over the pole letters, the coil's
 * label or the charges' arrows. x still follows the magnet.
 */
export const MOTION_ARROW_Y = 54;
export const MOTION_WORD_Y = 38;
/** Half the height of the motion arrow and of its word, scene units: a little more than the ink. */
const MOTION_HALF = 7;
/** Half the height of the pole letters (22 px) and of the coil's label (15 px), scene units. */
const POLE_HALF = 11;
const COIL_LABEL_HALF = 8;

/** The rows of the labels above the coil, scene y. drawPush and the tests both use these. */
export function pushRows() {
  const rad = PUSH_COIL.radius * PUSH_SCALE;
  return {
    coilLabelY: PUSH_COIL_Y - rad - 22,
    poleY: PUSH_COIL_Y - rad - 4,
    motionArrowY: MOTION_ARROW_Y,
    motionWordY: MOTION_WORD_Y,
  };
}

/** The vertical bands, scene y as [top, bottom], that those labels take up. */
export function pushBands() {
  const r = pushRows();
  return {
    motion: [r.motionArrowY - MOTION_HALF, r.motionArrowY + MOTION_HALF] as const,
    motionWord: [r.motionWordY - MOTION_HALF, r.motionWordY + MOTION_HALF] as const,
    coilLabel: [r.coilLabelY - COIL_LABEL_HALF, r.coilLabelY + COIL_LABEL_HALF] as const,
    poles: [r.poleY - POLE_HALF, r.poleY + POLE_HALF] as const,
  };
}

/** Magnet size by strength: length scale and thickness. The stronger magnet is a little longer and thicker. */
function magnetSize(strength: string): { lengthScale: number; thick: number; label: string } {
  if (strength === "weak") return { lengthScale: 0.88, thick: MAGNET_THICK - 4, label: "weak magnet" };
  if (strength === "strong") return { lengthScale: 1.15, thick: MAGNET_THICK + 6, label: "strong magnet" };
  // The medium magnet, and any saved value we no longer know, is drawn as the medium one.
  return { lengthScale: 1, thick: MAGNET_THICK, label: "medium magnet" };
}

/** Radius of a (+) charge's disc, scene units: big enough to read from the back of a class. */
const CHARGE_R = 12;
/** The colour of current, as on the Mutual tab. Orange on copper is too faint to read from the back. */
const CURRENT = "#6a1b9a";
/** Gap, scene units, kept between a magnet's name and the coil's leads. */
const LABEL_GAP = 6;

/**
 * The loop that charge k of n rides on, counted from the left. The charges are
 * spread evenly along the coil, so they sit on loops round(((k + 0.5)/n)·(loops − 1)).
 */
function chargeLoop(k: number, n: number, loops: number): number {
  return Math.round(((k + 0.5) / n) * (loops - 1));
}

/** The x of the centre of loop `loop`, as solenoidHalves places it. */
function loopCentreX(loop: number, loops: number): number {
  const len = PUSH_COIL.length * PUSH_SCALE;
  return PUSH_COIL_X - len / 2 + (loop / (loops - 1)) * len;
}

/**
 * The place in the cycle of charge k of n. Charges that sit on neighbouring
 * loops get phases far apart, so their discs never crowd each other: even k
 * take the first half of the places and odd k the second half, e.g. for n = 7
 * the places are 0, 4, 1, 5, 2, 6, 3. Each place is a 1/n share of the front, so
 * the charges are still evenly spaced in phase.
 */
export function chargeSlot(k: number, n: number): number {
  return k % 2 === 0 ? k / 2 : Math.ceil(n / 2) + (k - 1) / 2;
}

/**
 * How far up the front charge k of n has gone, as a fraction of the front: 0 at
 * the bottom, just under 1 at the top. Going round the front twice per turn of
 * `charge`, the fraction wraps, so the charge starts again at the bottom with
 * no jump.
 */
function chargeAlong(charge: number, k: number, n: number): number {
  const x = 2 * charge + chargeSlot(k, n) / n;
  return x - Math.floor(x);
}

/**
 * Where charge k of n sits on the front of its loop, in scene units, and how far
 * up the front it is (`along`, 0 at the bottom, just under 1 at the top). All the
 * charges are on the front, so they are always shown there.
 */
export function chargeSpot(charge: number, k: number, n: number, loops: number): { x: number; y: number; along: number } {
  const rad = PUSH_COIL.radius * PUSH_SCALE;
  const across = rad * 0.22;
  const along = chargeAlong(charge, k, n);
  // The front is the left half of each loop: from the bottom (π/2) over the left-most point (π) to the top (3π/2).
  const theta = Math.PI / 2 + Math.PI * along;
  const cx = loopCentreX(chargeLoop(k, n, loops), loops);
  return { x: cx + across * Math.cos(theta), y: PUSH_COIL_Y + rad * Math.sin(theta), along };
}

/**
 * How opaque a charge is, from its place on the front. Near the top it fades to
 * half strength and near the bottom it comes back up from half, so the restart
 * is softened. It never goes below half.
 */
export function chargeAlpha(along: number): number {
  if (along < 0.1) return 0.5 + 0.5 * (along / 0.1);
  if (along > 0.9) return 1 - 0.5 * ((along - 0.9) / 0.1);
  return 1;
}

/**
 * Whether charge k shows an arrow. A charge gets one while it has gone at most
 * two thirds of the front, in the direction it is moving. The charges are spread
 * evenly over the front, so at any phase at least one of them does.
 * `up` is +1 for up the front and −1 for down.
 */
export function chargeShowsArrow(charge: number, k: number, n: number, up: number): boolean {
  const along = chargeAlong(charge, k, n);
  const progress = up > 0 ? along : 1 - along;
  // A small tolerance at the boundary, so a charge exactly two thirds along still shows its arrow.
  return progress <= 2 / 3 + 1e-9;
}

/** A (+) charge: a disc with a plus sign, conventional current, never electrons. On paper there is no colour, so it is a white disc with an ink outline and ink sign. */
function drawCharge(ctx: CanvasRenderingContext2D, x: number, y: number, look: Look, r = CHARGE_R) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = look.screen ? CURRENT : "#fff";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = look.screen ? "#fff" : INK;
  ctx.stroke();
  ctx.lineWidth = 2;
  const h = r * 0.4;
  line(ctx, x - h, y, x + h, y);
  line(ctx, x, y - h, x, y + h);
}

/**
 * A straight vertical arrow above or below a charge: starts just beyond the disc
 * and is 24 units long. `up` is +1 for up (canvas y falls) and −1 for down. On
 * screen a white halo keeps it readable over the copper.
 */
export function chargeArrowReach(): number {
  return CHARGE_R + 2 + 24;
}

function chargeArrow(ctx: CanvasRenderingContext2D, x: number, y: number, up: number, look: Look) {
  const from = CHARGE_R + 2;
  const to = from + 24;
  const sign = -up;
  const y1 = y + sign * from;
  const y2 = y + sign * to;
  if (look.screen) {
    ctx.strokeStyle = ctx.fillStyle = "#fff";
    ctx.lineWidth = 3.5 + 3;
    arrow(ctx, x, y1, x, y2, 12 + 3);
  }
  ctx.strokeStyle = ctx.fillStyle = look.screen ? CURRENT : INK;
  ctx.lineWidth = 3.5;
  arrow(ctx, x, y1, x, y2, 12);
}

/**
 * Where the magnet's name is centred, x in scene units, for a magnet at mx
 * whose name is halfWidth across. Once the magnet's centre is past the left
 * lead, the name sits between the leads, under the magnet. Before that it stays
 * just short of the left lead, so it never runs across a lead.
 */
export function magnetLabelX(mx: number, halfWidth: number): number {
  const len = PUSH_COIL.length * PUSH_SCALE;
  const left = PUSH_COIL_X - len / 2;
  const right = PUSH_COIL_X + len / 2;
  if (mx >= left) return Math.min(Math.max(mx, left + LABEL_GAP + halfWidth), right - LABEL_GAP - halfWidth);
  return Math.min(mx, left - LABEL_GAP - halfWidth);
}

export function drawPush(ctx: CanvasRenderingContext2D, s: PushScene, look: Look) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const len = PUSH_COIL.length * PUSH_SCALE;
  const rad = PUSH_COIL.radius * PUSH_SCALE;
  const left = PUSH_COIL_X - len / 2;
  const right = PUSH_COIL_X + len / 2;
  const loops = loopsFor(s.turns);
  const label = look.screen ? GREY : INK;
  const magnet = magnetSize(s.strength);

  // The leads, from the coil's ends down to the galvanometer.
  const g = { x: PUSH_COIL_X, y: 296, r: 44 };
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, PUSH_COIL_Y + rad);
  ctx.lineTo(left, g.y);
  ctx.lineTo(g.x - g.r, g.y);
  ctx.moveTo(right, PUSH_COIL_Y + rad);
  ctx.lineTo(right, g.y);
  ctx.lineTo(g.x + g.r, g.y);
  ctx.stroke();

  solenoidHalves(ctx, PUSH_COIL_X, PUSH_COIL_Y, len, rad, loops, false, "back", look);
  const mx = pushMagnetX(s.x);
  const mlen = MAGNET_LENGTH * PUSH_SCALE * magnet.lengthScale;
  barMagnet(ctx, mx, PUSH_COIL_Y, mlen, magnet.thick, s.pole === "N", false, look);
  solenoidHalves(ctx, PUSH_COIL_X, PUSH_COIL_Y, len, rad, loops, false, "front", look);

  // The (+) charges, all on the front of the coil. Their arrows are drawn first, so every disc sits on top of them.
  if (!look.question) {
    const n = chargeCount(s.turns);
    const spots = Array.from({ length: n }, (_, k) => chargeSpot(s.charge, k, n, loops));
    const flowing = Math.abs(s.emf) >= SHOWN_EMF;
    // Up the front for a negative emf: the same sign as chargeRate, positive = up.
    const up = s.emf < 0 ? 1 : -1;
    if (flowing) {
      for (let k = 0; k < n; k++) {
        if (chargeShowsArrow(s.charge, k, n, up)) chargeArrow(ctx, spots[k].x, spots[k].y, up, look);
      }
    }
    for (const c of spots) {
      ctx.save();
      ctx.globalAlpha = chargeAlpha(c.along);
      drawCharge(ctx, c.x, c.y, look);
      ctx.restore();
    }
  }

  galvanometer(ctx, g.x, g.y, g.r, s.needle, look);
  text(ctx, "centre-zero galvanometer", g.x, g.y + g.r + 18, "center", 14, label);
  if (!look.question) {
    text(ctx, mV(s.emf), left - 16, g.y, "right", 17, INK, "700");
    // On the 150 mV range, say where to go; the text is right-aligned so it stays clear of the left lead.
    if (Math.abs(s.needle) > 1.04) text(ctx, s.fullScale < 1 ? "off the scale: try 1 500 mV" : "off the scale", left - 16, g.y + 22, "right", 13, look.screen ? "#c62828" : INK);
  }
  const rows = pushRows();
  text(ctx, `coil: ${formatNumber(s.turns, 0)} turns`, PUSH_COIL_X, rows.coilLabelY, "center", 15, label);

  // The magnet's name, under the coil, kept clear of the leads (see magnetLabelX).
  ctx.font = `400 14px ${FONT}`;
  const half = ctx.measureText(magnet.label).width / 2;
  text(ctx, magnet.label, magnetLabelX(mx, half), PUSH_COIL_Y + rad + 24, "center", 14, label);

  // Its motion: on the fixed row above the coil, following the magnet's x.
  if (Math.abs(s.v) > 0.02) {
    ctx.strokeStyle = ctx.fillStyle = look.screen ? "#2e7d32" : INK;
    ctx.lineWidth = 2.5;
    const dir = Math.sign(s.v);
    const reach = Math.min(70, 26 + Math.abs(s.v) * 80);
    arrow(ctx, mx - (dir * reach) / 2, rows.motionArrowY, mx + (dir * reach) / 2, rows.motionArrowY, 11);
    text(ctx, dir > 0 ? "in" : "out", mx, rows.motionWordY, "center", 13, look.screen ? "#2e7d32" : INK, "700");
  }

  // Lenz: the pole the induced current makes at each end of the coil, while it flows.
  if (!look.question && Math.abs(s.emf) >= SHOWN_EMF) {
    // dΛ/dt along the coil's axis (towards the coil) is −emf: an increase makes the near end repel.
    const near = -s.emf > 0 ? "N" : "S";
    const far = near === "N" ? "S" : "N";
    const colour = look.screen ? INDUCED : INK;
    text(ctx, near, left - 16, rows.poleY, "center", 22, colour, "700");
    text(ctx, far, right + 16, rows.poleY, "center", 22, colour, "700");
    text(ctx, "induced poles", right + 30, rows.poleY, "left", 13, colour);
  }
  // The key to the (+) charges: they show conventional current, so the direction of flow.
  if (!look.question) {
    const kx = right + 26;
    const ky = PUSH_COIL_Y - 14;
    drawCharge(ctx, kx, ky, look, 8);
    text(ctx, "conventional current", kx + 13, ky, "left", 14, look.screen ? CURRENT : INK);
  }
}

// ---------- the emf against time, live (EM-04 and EM-06) ----------

export const TRACE_W = 1000;
export const TRACE_H = 260;
/** Seconds of history the live graphs show. */
export const TRACE_SPAN = 5;

/** A rolling emf–time graph: the last TRACE_SPAN seconds, with fixed axes so sizes can be compared. */
export function drawLiveTrace(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  now: number,
  fullScale: number,
  look: Look,
  opts: { unit: "mV" | "V"; label?: string; top?: number; height?: number; colour?: string },
) {
  const top = opts.top ?? 30;
  const bottom = top + (opts.height ?? TRACE_H - 70);
  const k = opts.unit === "mV" ? 1000 : 1;
  const ys = niceScale(-fullScale * k, fullScale * k, true, 4);
  const t0 = Math.max(0, now - TRACE_SPAN);
  const f = frame(80, TRACE_W - 50, top, bottom, { min: 0, max: TRACE_SPAN, step: 1 }, ys);
  drawAxes(ctx, f, { xLabel: "t (s)", yLabel: opts.label ?? `emf (${opts.unit})`, values: true, screen: look.screen, xTick: (v) => formatNumber(v + Math.floor(t0), 0) });
  const shown = points.filter(([t]) => t >= t0).map(([t, v]): [number, number] => [t - Math.floor(t0), Math.max(ys.min, Math.min(ys.max, v * k))]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.left, f.top - 2, f.right - f.left, f.bottom - f.top + 4);
  ctx.clip();
  plot(ctx, f, shown, look.screen ? (opts.colour ?? TRACE) : INK, 2.4);
  ctx.restore();
}

// ---------- EM-05: the magnet dropped through a coil ----------

export const DROP_W = 420;
export const DROP_H = 640;
const DROP_X = 200;

export interface DropScene {
  turns: number;
  height: number;
  /** The magnet's centre, m above the coil's centre. */
  z: number;
  emf: number;
}

/** Turns drawn on the dropping coil: twice the turns, visibly more loops. */
function dropLoops(turns: number): number {
  return Math.round(4 + turns / 57);
}

/**
 * The stand, the coil, the paper tube, the magnet where it is, and the leads to
 * the sensor. The picture zooms to the drop: from the magnet's release to a
 * little below the coil fills it, so a drop from just above the coil is drawn
 * large and one from 30 cm small.
 */
export function drawDrop(ctx: CanvasRenderingContext2D, s: DropScene, look: Look) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const label = look.screen ? GREY : INK;
  const above = releaseZ(s) + MAGNET_LENGTH / 2;
  const scale = Math.min(3000, Math.max(900, 520 / (above + DROP_COIL.length / 2 + 0.07)));
  const coilY = 50 + above * scale;
  const rad = DROP_COIL.radius * scale;
  const len = DROP_COIL.length * scale;
  const thick = 0.016 * scale;
  const top = coilY - len / 2;
  const bottom = coilY + len / 2;

  // The stand: a rod, its base, and the clamp's arm to the coil.
  ctx.strokeStyle = look.screen ? "#78909c" : INK;
  ctx.lineWidth = 7;
  line(ctx, 50, 24, 50, 626);
  ctx.lineWidth = 9;
  line(ctx, 20, 628, 140, 628);
  ctx.lineWidth = 5;
  line(ctx, 50, coilY, DROP_X - rad - 6, coilY);

  // The paper tube guiding the magnet, from the release point through the coil.
  const releaseY = 50;
  ctx.fillStyle = look.screen ? "rgba(255, 236, 179, 0.45)" : "#fff";
  ctx.strokeStyle = look.screen ? "#c9a95b" : "#999";
  ctx.lineWidth = 1;
  const tubeW = thick + 10;
  ctx.fillRect(DROP_X - tubeW / 2, releaseY - 6, tubeW, bottom + 40 - releaseY);
  ctx.strokeRect(DROP_X - tubeW / 2, releaseY - 6, tubeW, bottom + 40 - releaseY);

  const loops = dropLoops(s.turns);
  solenoidHalves(ctx, DROP_X, coilY, len, rad, loops, true, "back", look);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, DROP_W, DROP_H - 4);
  ctx.clip();
  barMagnet(ctx, DROP_X, coilY - s.z * scale, MAGNET_LENGTH * scale, thick, true, true, look);
  ctx.restore();
  solenoidHalves(ctx, DROP_X, coilY, len, rad, loops, true, "front", look);

  // The voltage sensor and its leads.
  const box = { x: 310, y: 30, w: 96, h: 58 };
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  // Out to the right of the coil, up, and into the sensor's left side, clear of its reading.
  ctx.beginPath();
  ctx.moveTo(DROP_X + rad, top + len * 0.15);
  ctx.lineTo(276, top + len * 0.15);
  ctx.lineTo(276, box.y + 18);
  ctx.lineTo(box.x, box.y + 18);
  ctx.moveTo(DROP_X + rad, bottom - len * 0.15);
  ctx.lineTo(288, bottom - len * 0.15);
  ctx.lineTo(288, box.y + 40);
  ctx.lineTo(box.x, box.y + 40);
  ctx.stroke();
  ctx.fillStyle = look.screen ? "#eceff1" : "#fff";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  text(ctx, "voltage", box.x + box.w / 2, box.y + 20, "center", 13, INK);
  text(ctx, "sensor", box.x + box.w / 2, box.y + 37, "center", 13, INK);
  if (!look.question) text(ctx, volts(s.emf), box.x + box.w / 2, box.y + box.h + 20, "center", 16, INK, "700");

  text(ctx, `${formatNumber(s.turns, 0)} turns`, DROP_X + rad + 10, bottom + 20, "left", 14, label);
  // The drop height, from the magnet's lower end at release to the coil's top.
  const lowerEnd = releaseY + MAGNET_LENGTH * scale;
  if (top - lowerEnd > 6) {
    ctx.strokeStyle = ctx.fillStyle = look.screen ? "#2e7d32" : INK;
    ctx.lineWidth = 1.5;
    const x = DROP_X - rad - 22;
    line(ctx, x, lowerEnd, x, top);
    arrowHead(ctx, x, lowerEnd, -Math.PI / 2, 8);
    arrowHead(ctx, x, top, Math.PI / 2, 8);
    text(ctx, `${formatNumber(s.height * 100, 1)} cm`, x - 8, (lowerEnd + top) / 2, "right", 14, look.screen ? "#2e7d32" : INK, "700");
  } else text(ctx, "just above the coil", DROP_X - tubeW / 2 - 8, top - 8, "right", 13, label);
  text(ctx, "N-pole down", DROP_X - tubeW / 2 - 8, releaseY + 12, "right", 13, label);
}

/** EM-05's voltage–time graph: this drop (as far as it has gone), the last one dashed, and the peaks marked. */
export const DROP_GRAPH_W = 800;
export const DROP_GRAPH_H = 640;

export function drawDropGraph(
  ctx: CanvasRenderingContext2D,
  run: DropRun | null,
  upTo: number,
  previous: DropRun | null,
  look: Look,
  span: { time: number; emf: number },
) {
  const xs = niceScale(0, span.time, true, 6);
  const ys = niceScale(-span.emf, span.emf, true, 6);
  const f = frame(90, DROP_GRAPH_W - 60, 50, DROP_GRAPH_H - 60, xs, ys);
  drawAxes(ctx, f, { xLabel: "t (s)", yLabel: "emf (V)", values: true, screen: look.screen });
  ctx.save();
  ctx.beginPath();
  ctx.rect(f.left, f.top - 2, f.right - f.left, f.bottom - f.top + 4);
  ctx.clip();
  if (previous) plot(ctx, f, previous.samples.map((s) => [s.t, s.emf]), look.screen ? "#9aa6b2" : "#888", 1.8, [6, 5]);
  if (run) plot(ctx, f, run.samples.filter((s) => s.t <= upTo).map((s): [number, number] => [s.t, s.emf]), look.screen ? TRACE : INK, 2.6);
  ctx.restore();
  if (!run) {
    text(ctx, "Drop the magnet: the sensor records 1 000 samples a second.", (f.left + f.right) / 2, f.top + 20, "center", 15, look.screen ? GREY : INK);
    return;
  }
  if (look.question) return;
  for (const [p, name] of [
    [run.first, "first peak"],
    [run.second, "second peak"],
  ] as const) {
    if (p.t > upTo) continue;
    const x = f.X(p.t);
    const y = f.Y(p.emf);
    ctx.fillStyle = look.screen ? "#c62828" : INK;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `${name}: ${volts(p.emf)}`, x + 10, y + (p.emf > 0 ? -12 : 14), "left", 14, look.screen ? "#c62828" : INK, "700");
  }
}

// ---------- EM-05: the results graph ----------

export const RESULTS_W = 800;
export const RESULTS_H = 420;

/** Average peak emf against N, with the line through the origin, as the analysis asks. */
export function drawResults(ctx: CanvasRenderingContext2D, trials: Trial[], look: Look) {
  const rows = trialTable(trials).filter((r) => r.average !== null);
  const pts = rows.map((r): [number, number] => [r.turns, r.average!]);
  const xs = niceScale(0, 900, true, 6);
  const ys = niceScale(0, Math.max(0.5, ...pts.map(([, y]) => y * 1.15)), true, 6);
  const f = frame(90, RESULTS_W - 60, 40, RESULTS_H - 60, xs, ys);
  drawAxes(ctx, f, { xLabel: "N", yLabel: "average peak emf (V)", values: true, screen: look.screen });
  if (!pts.length) {
    text(ctx, "Record the first peaks: each coil's average is plotted here.", (f.left + f.right) / 2, f.top + 30, "center", 15, look.screen ? GREY : INK);
    return;
  }
  const m = gradientThroughOrigin(pts);
  if (m !== null && pts.length >= 2) {
    plot(ctx, f, [[0, 0], [xs.max, m * xs.max]], look.screen ? "#2e7d32" : INK, 1.8, [7, 5]);
    if (!look.question) richText(ctx, `gradient = ${formatFixed(m * 1000, 2).replace(".", ",")} × 10⁻³ V per turn`, f.right - 6, f.top + 12, "right", 14, look.screen ? "#2e7d32" : INK, "700");
  }
  ctx.strokeStyle = look.screen ? "#c62828" : INK;
  ctx.lineWidth = 2;
  for (const [x, y] of pts) {
    const X = f.X(x);
    const Y = f.Y(y);
    line(ctx, X - 6, Y - 6, X + 6, Y + 6);
    line(ctx, X - 6, Y + 6, X + 6, Y - 6);
  }
}

// ---------- EM-06: two coils on an iron ring ----------

export const RING_W = 1000;
export const RING_H = 400;
const RING = { x0: 330, y0: 70, x1: 670, y1: 290, t: 44 };
export const SWITCH = { x: 160, y: 300, w: 80, h: 50 };

export interface RingScene {
  supply: "dc" | "ac";
  closed: boolean;
  /** The primary current, A, and its largest value. */
  current: number;
  maxCurrent: number;
  emf: number;
  fullScale: number;
  needle: number;
}

export function overSwitch(sx: number, sy: number): boolean {
  return sx > SWITCH.x - 14 && sx < SWITCH.x + SWITCH.w + 14 && sy > SWITCH.y - SWITCH.h && sy < SWITCH.y + 24;
}

/** Turns wound across one limb of the ring, between y0 and y1, at x. */
function windings(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, n: number, look: Look) {
  ctx.strokeStyle = look.screen ? COPPER : INK;
  ctx.lineWidth = 2.6;
  for (let i = 0; i < n; i++) {
    const y = y0 + ((i + 0.5) / n) * (y1 - y0);
    line(ctx, x - RING.t / 2 - 6, y + 5, x + RING.t / 2 + 6, y - 5);
  }
}

export function drawRing(ctx: CanvasRenderingContext2D, s: RingScene, look: Look) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const label = look.screen ? GREY : INK;
  const { x0, y0, x1, y1, t } = RING;
  // The soft-iron ring.
  ctx.fillStyle = look.screen ? "#b0bec5" : "#eee";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x0 - t / 2, y0 - t / 2, x1 - x0 + t, y1 - y0 + t, 26);
  ctx.roundRect(x0 + t / 2, y0 + t / 2, x1 - x0 - t, y1 - y0 - t, 8);
  ctx.fill("evenodd");
  ctx.stroke();
  text(ctx, "soft-iron ring", (x0 + x1) / 2, y0 - t / 2 - 14, "center", 15, label);

  // The flux in the ring: arrows round its middle, as many and as dark as the current is big.
  const share = s.maxCurrent > 0 ? Math.min(1, Math.abs(s.current) / s.maxCurrent) : 0;
  if (share > 0.02) {
    ctx.globalAlpha = 0.25 + 0.75 * share;
    ctx.strokeStyle = ctx.fillStyle = look.screen ? "#6a1b9a" : INK;
    ctx.lineWidth = 2;
    const dir = Math.sign(s.current);
    // Clockwise round the ring for a positive current.
    const spots: Array<[number, number, number]> = [
      [(x0 + x1) / 2 - 60, y0, 0],
      [(x0 + x1) / 2 + 60, y0, 0],
      [x1, (y0 + y1) / 2, Math.PI / 2],
      [(x0 + x1) / 2 + 60, y1, Math.PI],
      [(x0 + x1) / 2 - 60, y1, Math.PI],
      [x0, (y0 + y1) / 2, -Math.PI / 2],
    ];
    for (const [x, y, a0] of spots) {
      const a = dir > 0 ? a0 : a0 + Math.PI;
      arrow(ctx, x - Math.cos(a) * 16, y - Math.sin(a) * 16, x + Math.cos(a) * 16, y + Math.sin(a) * 16, 10);
    }
    ctx.globalAlpha = 1;
  }
  // Changing: with AC all the time; with DC only while there is an emf the readout can show (it rounds to 0,00 V below 0,005).
  const changing = s.supply === "ac" || Math.abs(s.emf) >= 0.005;
  if (!look.question && (changing || share > 0.02)) text(ctx, changing ? "changing flux" : "steady flux", (x0 + x1) / 2, (y0 + y1) / 2, "center", 14, look.screen ? "#6a1b9a" : INK);

  windings(ctx, x0, y0 + 20, y1 - 20, 9, look);
  windings(ctx, x1, y0 + 20, y1 - 20, 9, look);
  text(ctx, "primary coil", x0 - t / 2 - 10, y0 + 6, "right", 14, label);
  text(ctx, "secondary coil", x1 + t / 2 + 10, y0 + 6, "left", 14, label);

  // The primary circuit: supply and switch.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  const pTop = y0 + 22;
  const pBot = y1 - 22;
  ctx.beginPath();
  ctx.moveTo(x0 - t / 2 - 6, pTop);
  ctx.lineTo(80, pTop);
  ctx.lineTo(80, SWITCH.y);
  ctx.lineTo(SWITCH.x, SWITCH.y);
  ctx.moveTo(SWITCH.x + SWITCH.w, SWITCH.y);
  ctx.lineTo(x0 - t / 2 - 6 - 40, SWITCH.y);
  ctx.lineTo(x0 - t / 2 - 6 - 40, pBot);
  ctx.lineTo(x0 - t / 2 - 6, pBot);
  ctx.stroke();
  // The supply on the left lead.
  const sy = (pTop + SWITCH.y) / 2;
  ctx.fillStyle = "#fff";
  if (s.supply === "dc") {
    ctx.fillRect(66, sy - 10, 28, 20);
    ctx.lineWidth = 2;
    line(ctx, 64, sy - 5, 96, sy - 5);
    ctx.lineWidth = 5;
    line(ctx, 72, sy + 5, 88, sy + 5);
    text(ctx, "DC supply", 104, sy, "left", 14, label);
  } else {
    ctx.beginPath();
    ctx.arc(80, sy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const x = 70 + i;
      const y = sy - 6 * Math.sin((i / 20) * 2 * Math.PI);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    text(ctx, "AC supply", 104, sy, "left", 14, label);
  }
  // The switch: two contacts and a lever, closed or open.
  ctx.fillStyle = INK;
  for (const x of [SWITCH.x, SWITCH.x + SWITCH.w]) {
    ctx.beginPath();
    ctx.arc(x, SWITCH.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = s.closed || s.supply === "ac" ? INK : look.screen ? "#c62828" : INK;
  const angle = s.closed || s.supply === "ac" ? 0 : -0.55;
  line(ctx, SWITCH.x, SWITCH.y, SWITCH.x + Math.cos(angle) * SWITCH.w, SWITCH.y + Math.sin(angle) * SWITCH.w);
  if (s.supply === "dc") text(ctx, s.closed ? "switch closed" : "switch open (tap it)", SWITCH.x + SWITCH.w / 2, SWITCH.y + 22, "center", 13, label);

  // The secondary circuit and its galvanometer.
  const g = { x: 860, y: (y0 + y1) / 2, r: 44 };
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1 + t / 2 + 6, pTop);
  ctx.lineTo(g.x, pTop);
  ctx.lineTo(g.x, g.y - g.r);
  ctx.moveTo(x1 + t / 2 + 6, pBot);
  ctx.lineTo(g.x, pBot);
  ctx.lineTo(g.x, g.y + g.r);
  ctx.stroke();
  galvanometer(ctx, g.x, g.y, g.r, s.needle, look);
  if (!look.question) text(ctx, volts(s.emf), g.x + g.r + 12, g.y, "left", 16, INK, "700");
  if (!look.question) text(ctx, `I = ${minus(formatFixed(s.current, 2))} A`, 80, y1 + 46, "center", 15, INK, "700");
}
