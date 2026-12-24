// Drawing the photoelectric effect and the emission spectra.
//
// The apparatus is a vacuum photocell the way the papers sketch one: light
// from a source falls on a curved metal surface in an evacuated tube, and the
// photoelectrons it frees cross to a collector, returning through a
// microammeter. Photons are drawn as wave packets in the light's colour (a
// grey for UV and IR, which can't be seen); electrons as small circles.
//
// The graphs are the ones the papers ask about: Eₖ(max) against frequency
// (gradient h, x-intercept f₀, y-intercept −W₀), and Eₖ(max) and the current
// against intensity. The spectra are hydrogen's energy-level diagram, the line
// spectrum its falls make, and the lines of the common discharge tubes.

import { Scale, formatTick, niceScale, tickValues } from "../scale";
import { formatFixed, formatNumber } from "../numbers";
import { FONT, INK, arrow, arrowHead, line, richText, subscriptRuns, text, widest } from "../shared/canvas";
import { Frame, drawAxes, frame, plot } from "../shared/graph";
import {
  EV,
  ElementSpectrum,
  H,
  HYDROGEN_LEVELS,
  Transition,
  band,
  colourName,
  emission,
  filamentBrightness,
  photocurrent,
  thresholdFrequency,
  spectrumColour,
  wavelengthColour,
} from "./photons";
import { ev2, levelText, sig3 } from "./memo";

export const APP_W = 1000;
export const APP_H = 500;
export const GRAPH_W = 1000;
export const GRAPH_H = 560;
export const LEVELS_W = 1000;
export const LEVELS_H = 560;
export const SPEC_W = 1000;
export const SPEC_H = 250;
/** On a phone: narrower, taller scenes, in which the writing is big enough to read. */
export const SMALL_APP_W = 460;
export const SMALL_APP_H = 564;
export const SMALL_GRAPH_W = 420;
export const SMALL_LEVELS_W = 440;
export const SMALL_LEVELS_H = 646;
export const SMALL_SPEC_W = 440;
export const SMALL_SPEC_H = 264;

const GREY = "#455a64";

// ---------- the photocell ----------

export const LAMP = { x: 152, y: 112 };
export const PLATE = { cx: 862, cy: 255, r: 120 };
export const COLLECTOR = { x: 500, top: 258, bottom: 348 };

/** Where a photon starts and lands: u from −1 to 1 across the beam. */
export function photonPath(u: number) {
  const a = Math.PI - (25 * Math.PI * u) / 180;
  return {
    from: { x: LAMP.x + 4, y: LAMP.y + 13 * u },
    to: { x: PLATE.cx + PLATE.r * Math.cos(a), y: PLATE.cy + PLATE.r * Math.sin(a) },
  };
}

export interface Photon {
  u: number;
  /** 0 at the source, 1 on the metal. */
  s: number;
}
export interface Electron {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it left the metal: one turned back is gone when it gets there again. */
  x0: number;
  /** Its acceleration in the battery's field (scene units a second²). */
  ax: number;
  ay: number;
}
export interface Flash {
  x: number;
  y: number;
  /** Seconds since it happened. */
  age: number;
}

export interface CellLook {
  screen: boolean;
  /** Hide the numbers (question mode). */
  question: boolean;
  /** On a phone: drawn in the small scene. */
  small?: boolean;
}

type Point = { x: number; y: number };
type Place = Point & { align: CanvasTextAlign; size: number };

/**
 * Where the photocell's parts stand. The photons and electrons move in the big scene's units on every screen; `at` puts
 * a point of the tube where it is drawn, `k` times as big.
 */
interface CellPlan {
  k: number;
  at(x: number, y: number): Point;
  lamp: { x: number; y: number; w: number; h: number };
  lens: Point & { ry: number };
  source: Place;
  from(u: number): Point;
  tube: { x: number; y: number; w: number; h: number; r: number };
  vacuum: Point;
  meter: Point & { r: number };
  batteryY: number;
  battery: Place;
  name: Place;
  wavelength: Place;
  /** The line under the electrons that says what they do. */
  says: Point;
}

const bigCell = (): CellPlan => ({
  k: 1,
  at: (x, y) => ({ x, y }),
  lamp: { x: 46, y: LAMP.y - 34, w: 100, h: 68 },
  lens: { x: LAMP.x - 2, y: LAMP.y, ry: 24 },
  source: { x: 96, y: LAMP.y + 52, align: "center", size: 15 },
  from: (u) => photonPath(u).from,
  tube: { x: 384, y: 118, w: 556, h: 270, r: 95 },
  vacuum: { x: 650, y: 146 },
  meter: { x: 660, y: 452, r: 28 },
  batteryY: 424,
  battery: { x: COLLECTOR.x - 26, y: 429, align: "right", size: 15 },
  name: { x: PLATE.cx + (PLATE.r + 6) * Math.cos((145 * Math.PI) / 180) + 16, y: 410, align: "left", size: 14 },
  wavelength: { x: 300, y: 70, align: "center", size: 15 },
  says: { x: 640, y: 352 },
});

/** On a phone: the lamp above the tube on the left, the circuit under it. */
const SMALL_CELL: CellPlan = {
  k: 1.244,
  at: (x, y) => ({ x: (x - 440) * 1.244 + 6, y: (y - PLATE.cy) * 1.244 + 262 }),
  lamp: { x: 12, y: 26, w: 84, h: 58 },
  lens: { x: 96, y: 55, ry: 22 },
  source: { x: 54, y: 98, align: "center", size: 14 },
  from: (u) => ({ x: 102, y: 55 + 13 * u }),
  tube: { x: 6, y: 108, w: 448, h: 316, r: 100 },
  vacuum: { x: 380, y: 136 },
  meter: { x: 250, y: 524, r: 28 },
  batteryY: 478,
  battery: { x: 106, y: 483, align: "left", size: 15 },
  name: { x: 388, y: 448, align: "right", size: 15 },
  wavelength: { x: 300, y: 38, align: "center", size: 16 },
  says: { x: 248, y: 400 },
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A wave packet along the direction `angle`, centred on (x, y), with a wavelength of `period` scene units. */
export function wavePacket(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, period: number, colour: string, length = 38, amp = 6) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const s = -length / 2 + (length * i) / 40;
    const env = Math.sin((Math.PI * i) / 40);
    const yy = amp * env * Math.sin((2 * Math.PI * s) / period);
    if (i) ctx.lineTo(s, yy);
    else ctx.moveTo(s, yy);
  }
  ctx.stroke();
  arrowHead(ctx, length / 2 + 8, 0, 0, 8);
  ctx.restore();
}

/** The wave packet's drawn wavelength for light of this wavelength: short for UV, long for IR. */
export function packetPeriod(wavelengthNm: number): number {
  return 5 + 19 * Math.min(1, Math.max(0, (wavelengthNm - 100) / 900));
}

function electronDot(ctx: CanvasRenderingContext2D, x: number, y: number, screen: boolean, r = 6) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = screen ? "#1e88e5" : "#fff";
  ctx.fill();
  ctx.strokeStyle = screen ? "#0d47a1" : INK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = screen ? "#fff" : INK;
  ctx.lineWidth = 1.6;
  line(ctx, x - r * 0.5, y, x + r * 0.5, y);
}

/**
 * The photocell, with the photons, electrons and flashes as they are now.
 * `current` is the photocurrent as a fraction of full scale (10 µA).
 */
export function drawCell(
  ctx: CanvasRenderingContext2D,
  state: {
    wavelength: number;
    intensity: number;
    metalName: string;
    workFunction: number;
    emitted: boolean;
    current: number;
    currentText: string;
    /** The collector's potential relative to the metal, V. */
    battery: number;
    /** Emitted, but every electron turned back. */
    turnedBack: boolean;
  },
  photons: Photon[],
  electrons: Electron[],
  flashes: Flash[],
  look: CellLook,
) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const light = look.screen ? wavelengthColour(state.wavelength) : INK;
  const plan = look.small ? SMALL_CELL : bigCell();
  const { at, k, meter } = plan;

  // The beam: a soft band from the source to the metal.
  const [top, bottom] = [-1, 1].map((u) => {
    const to = photonPath(u).to;
    return { from: plan.from(u), to: at(to.x, to.y) };
  });
  ctx.beginPath();
  ctx.moveTo(top.from.x, top.from.y);
  ctx.lineTo(top.to.x, top.to.y);
  ctx.lineTo(bottom.to.x, bottom.to.y);
  ctx.lineTo(bottom.from.x, bottom.from.y);
  ctx.closePath();
  if (look.screen) {
    ctx.globalAlpha = 0.08 + 0.17 * (state.intensity / 100);
    ctx.fillStyle = light;
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = "#999";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1;
    line(ctx, top.from.x, top.from.y, top.to.x, top.to.y);
    line(ctx, bottom.from.x, bottom.from.y, bottom.to.x, bottom.to.y);
    ctx.setLineDash([]);
  }

  // The source.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  roundRect(ctx, plan.lamp.x, plan.lamp.y, plan.lamp.w, plan.lamp.h, 10);
  ctx.fillStyle = look.screen ? "#cfd8dc" : "#fff";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(plan.lens.x, plan.lens.y, 9, plan.lens.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = look.screen ? light : "#fff";
  ctx.fill();
  ctx.stroke();
  text(ctx, "light source", plan.source.x, plan.source.y, "center", plan.source.size, look.screen ? GREY : INK);

  // The evacuated tube.
  roundRect(ctx, plan.tube.x, plan.tube.y, plan.tube.w, plan.tube.h, plan.tube.r);
  ctx.fillStyle = look.screen ? "rgba(225, 240, 250, 0.45)" : "#fff";
  ctx.fill();
  ctx.strokeStyle = look.screen ? "#78909c" : INK;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, "vacuum", plan.vacuum.x, plan.vacuum.y, "center", 15, look.screen ? "#78909c" : INK);

  // The metal surface: a thick curved plate, its hollow towards the light.
  ctx.strokeStyle = look.screen ? "#8d6e63" : INK;
  ctx.lineWidth = 11;
  ctx.lineCap = "butt";
  ctx.beginPath();
  const centre = at(PLATE.cx, PLATE.cy);
  ctx.arc(centre.x, centre.y, (PLATE.r + 6) * k, (145 * Math.PI) / 180, (215 * Math.PI) / 180);
  ctx.stroke();
  ctx.lineCap = "round";
  // The collector.
  ctx.strokeStyle = look.screen ? "#607d8b" : INK;
  ctx.lineWidth = 7;
  const collector = at(COLLECTOR.x, COLLECTOR.top);
  const collectorFoot = at(COLLECTOR.x, COLLECTOR.bottom).y;
  line(ctx, collector.x, collector.y, collector.x, collectorFoot);

  // The circuit: collector → microammeter → metal.
  const plateFoot = at(PLATE.cx + (PLATE.r + 6) * Math.cos((145 * Math.PI) / 180), PLATE.cy + (PLATE.r + 6) * Math.sin((145 * Math.PI) / 180));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  // The battery, on the collector's lead: its short (−) plate towards the collector when the collector is negative.
  const cell = { y: plan.batteryY, gap: 9 };
  ctx.beginPath();
  ctx.moveTo(collector.x, collectorFoot);
  ctx.lineTo(collector.x, cell.y - cell.gap / 2);
  ctx.moveTo(collector.x, cell.y + cell.gap / 2);
  ctx.lineTo(collector.x, meter.y);
  ctx.lineTo(meter.x - meter.r, meter.y);
  ctx.moveTo(meter.x + meter.r, meter.y);
  ctx.lineTo(plateFoot.x + 4, meter.y);
  ctx.lineTo(plateFoot.x + 4, plateFoot.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(meter.x, meter.y, meter.r, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.stroke();
  const negativeUp = state.battery < 0;
  const plate = (y: number, long: boolean) => {
    ctx.lineWidth = long ? 2 : 5;
    line(ctx, collector.x - (long ? 17 : 9), y, collector.x + (long ? 17 : 9), y);
  };
  ctx.strokeStyle = INK;
  plate(cell.y - cell.gap / 2, !negativeUp);
  plate(cell.y + cell.gap / 2, negativeUp);
  ctx.lineWidth = 2;
  const sign = (v: number) => formatFixed(v, 2).replace(/^-/, "−");
  text(ctx, look.question ? "battery" : `battery ${sign(state.battery)} V`, plan.battery.x, plan.battery.y, plan.battery.align, plan.battery.size, look.screen ? GREY : INK, "700");
  text(ctx, "µA", meter.x, meter.y + 12, "center", look.small ? 14 : 13, INK, "700");
  ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const a = Math.PI + (k * Math.PI) / 4;
    line(ctx, meter.x + Math.cos(a) * 20, meter.y - 2 + Math.sin(a) * 20, meter.x + Math.cos(a) * 24, meter.y - 2 + Math.sin(a) * 24);
  }
  const needle = Math.PI + Math.min(1, Math.max(0, state.current)) * Math.PI;
  ctx.strokeStyle = look.screen ? "#c62828" : INK;
  ctx.lineWidth = 2;
  line(ctx, meter.x, meter.y - 2, meter.x + Math.cos(needle) * 21, meter.y - 2 + Math.sin(needle) * 21);
  if (!look.question) text(ctx, state.currentText, meter.x + 36, meter.y - 20, "left", 16, INK, "700");

  // Labels.
  const label = look.screen ? GREY : INK;
  text(ctx, "collector", collector.x - (look.small ? 0 : 14), collector.y - 16, "center", 15, label);
  const name = look.question ? `${state.metalName} surface` : `${state.metalName} surface (W₀ = ${formatNumber(state.workFunction, 2)} eV)`;
  text(ctx, name, plan.name.x, plan.name.y, plan.name.align, plan.name.size, label);
  if (!look.question) {
    const wl = `${sig3(state.wavelength)} nm (${colourName(state.wavelength)})`;
    text(ctx, wl, plan.wavelength.x, plan.wavelength.y, "center", plan.wavelength.size, look.screen ? GREY : INK, "700");
  }

  // Flashes where photons were absorbed without freeing an electron.
  for (const fl of flashes) {
    const k = Math.max(0, 1 - fl.age / 0.35);
    if (k <= 0) continue;
    ctx.globalAlpha = k;
    ctx.strokeStyle = look.screen ? "#ff8f00" : INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const hit = at(fl.x, fl.y);
    ctx.arc(hit.x, hit.y, 4 + 10 * (1 - k), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Photons on the way.
  const period = packetPeriod(state.wavelength);
  for (const p of photons) {
    const to = photonPath(p.u).to;
    const path = { from: plan.from(p.u), to: at(to.x, to.y) };
    const x = path.from.x + (path.to.x - path.from.x) * p.s;
    const y = path.from.y + (path.to.y - path.from.y) * p.s;
    wavePacket(ctx, x, y, Math.atan2(path.to.y - path.from.y, path.to.x - path.from.x), period, light);
  }
  for (const e of electrons) {
    const dot = at(e.x, e.y);
    electronDot(ctx, dot.x, dot.y, look.screen, look.small ? 7 : 6);
  }
  const { says } = plan;
  // In the big scene two of the lines stand a little to the left of the third.
  const left = look.small ? says.x : 632;
  if (state.turnedBack && look.screen && !look.question) text(ctx, "every electron turned back", left, says.y, "center", 16, "#c62828", "700");
  else if (state.emitted && electrons.length) text(ctx, state.battery < 0 ? "the slower electrons turn back" : "photoelectrons", state.battery < 0 ? left : says.x, says.y, "center", 15, look.screen ? "#1565c0" : INK);
  if (!state.emitted && look.screen && !look.question) text(ctx, "no electrons emitted", says.x, says.y, "center", 16, "#c62828", "700");
}

// ---------- the graphs ----------

export type GraphKind = "ek-f" | "ek-i" | "i-i";
export type EnergyUnit = "J" | "eV";

export interface GraphLook {
  screen: boolean;
  values: boolean;
  /** Extend the line back to the energy axis (dashed), to show −W₀. */
  extend: boolean;
  /** Draw a gradient triangle and say what it gives. */
  gradient: boolean;
  question: boolean;
  /** On a phone: drawn in the small scene, with the lines' names and values in a key under the graph. */
  small?: boolean;
}

const BLUE = "#1565c0";
const RED = "#c62828";

/** Eₖ(max) in the chosen unit: ×10⁻¹⁹ J or eV. */
function inUnit(j: number, unit: EnergyUnit) {
  return unit === "J" ? j / 1e-19 : j / EV;
}

export function drawGraph(
  ctx: CanvasRenderingContext2D,
  kind: GraphKind,
  s: { frequency: number; workFunction: number; intensity: number; battery: number; metalName: string; compare: { name: string; workFunction: number } | null },
  unit: EnergyUnit,
  look: GraphLook,
) {
  if (look.small) return drawSmallGraph(ctx, kind, s, unit, look);
  const eUnit = unit === "J" ? "×10⁻¹⁹ J" : "eV";
  const ek = (f: number, w: number) => Math.max(0, H * f - w * EV);
  const emitted = H * s.frequency >= s.workFunction * EV * (1 - 1e-9);
  const values = look.values && !look.question;

  if (kind !== "ek-f") {
    // Against intensity, 0–100 %.
    const isCurrent = kind === "i-i";
    // The ammeter's current, in µA: the battery turns some or all of the electrons back.
    const uA = (intensity: number) => photocurrent(intensity, emission(s.frequency, s.workFunction), s.battery) * 1e6;
    const yNow = isCurrent ? uA(s.intensity) : inUnit(ek(s.frequency, s.workFunction), unit);
    const yMax = isCurrent ? 10 : Math.max(inUnit(ek(s.frequency, s.workFunction), unit) * 1.5, unit === "J" ? 2 : 1);
    const f = frame(96, GRAPH_W - 56, 60, GRAPH_H - 70, niceScale(0, 100, true, 5), niceScale(0, yMax, true, 5));
    drawAxes(ctx, f, { xLabel: "intensity (%)", yLabel: isCurrent ? "current (µA)" : `E_{K(max)} (${eUnit})`, values, screen: look.screen });
    const colour = look.screen ? (isCurrent ? BLUE : RED) : INK;
    const pts: Array<[number, number]> = isCurrent ? [[0, 0], [100, uA(100)]] : [[0, yNow], [100, yNow]];
    plot(ctx, f, pts, colour, 3);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(f.X(s.intensity), f.Y(yNow), 7, 0, Math.PI * 2);
    ctx.fill();
    if (look.question) return;
    const note = !emitted
      ? "f < f₀: no electrons at any intensity"
      : isCurrent && uA(100) === 0
        ? "every electron is turned back: no current at any intensity"
        : isCurrent
          ? "more photons a second → more electrons a second"
          : "E_{K(max)} doesn't depend on the intensity";
    richText(ctx, note, (f.left + f.right) / 2, f.top + 16, "center", 16, look.screen ? GREY : INK, "700");
    return;
  }

  // Eₖ(max) against frequency (×10¹⁴ Hz).
  const metals = [{ name: s.metalName, w: s.workFunction, colour: look.screen ? RED : INK, dash: [] as number[] }];
  if (s.compare) metals.push({ name: s.compare.name, w: s.compare.workFunction, colour: look.screen ? "#7b8b96" : "#555", dash: [10, 6] });
  const fNow = s.frequency / 1e14;
  const f0s = metals.map((m) => thresholdFrequency(m.w) / 1e14);
  const xMax = Math.max(15, fNow * 1.15, ...f0s.map((v) => v * 1.6));
  const xs = niceScale(0, xMax, true, 8);
  const yTop = Math.max(...metals.map((m) => inUnit(ek(xs.max * 1e14, m.w), unit)), unit === "J" ? 2 : 1);
  const yBottom = look.extend ? -Math.max(...metals.map((m) => inUnit(m.w * EV, unit))) * 1.12 : 0;
  const ys = niceScale(yBottom, yTop, true, 7);
  const f = frame(110, GRAPH_W - 60, 50, GRAPH_H - 56, xs, ys);
  const names = { xLabel: "f (×10¹⁴ Hz)", yLabel: `E_{K(max)} (${eUnit})` };
  drawAxes(ctx, f, { ...names, values, screen: look.screen, xTick: () => "" });
  // Every line and point first, so that the labels can be put clear of all of them.
  const { lines, boxes } = axesInTheWay(ctx, f, names.xLabel, names.yLabel, values);
  const marks: Box[] = [];
  const taken = (x: number, y: number, r: number) => marks.push([x - r, y - r, x + r, y + r]);
  const value = (m: { w: number }, x: number) => inUnit(H * x * 1e14 - m.w * EV, unit);
  const through = (points: Array<[number, number]>) => lines.push([f.X(points[0][0]), f.Y(points[0][1]), f.X(points[1][0]), f.Y(points[1][1])]);
  metals.forEach((m, i) => {
    const up: Array<[number, number]> = [[f0s[i], 0], [xs.max, value(m, xs.max)]];
    plot(ctx, f, up, m.colour, i === 0 ? 3 : 2.4, m.dash);
    through(up);
    dot(ctx, f.X(f0s[i]), f.Y(0), 4.5, m.colour);
    taken(f.X(f0s[i]), f.Y(0), 5);
    if (!look.extend) return;
    const back: Array<[number, number]> = [[0, value(m, 0)], [f0s[i], 0]];
    plot(ctx, f, back, m.colour, 1.6, [5, 6]);
    through(back);
    dot(ctx, f.X(0), f.Y(value(m, 0)), 4.5, m.colour);
    taken(f.X(0), f.Y(value(m, 0)), 5);
  });
  const green = look.screen ? "#2e7d32" : INK;
  const a = f0s[0] + (xs.max - f0s[0]) * 0.4;
  const b = f0s[0] + (xs.max - f0s[0]) * 0.8;
  const [va, vb] = [value(metals[0], a), value(metals[0], b)];
  if (look.gradient) {
    ctx.strokeStyle = green;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    line(ctx, f.X(a), f.Y(va), f.X(b), f.Y(va));
    line(ctx, f.X(b), f.Y(va), f.X(b), f.Y(vb));
    ctx.setLineDash([]);
    through([[a, va], [b, va]]);
    through([[b, va], [b, vb]]);
  }
  // The light now.
  const blue = look.screen ? BLUE : INK;
  const yNow = emitted ? inUnit(ek(s.frequency, s.workFunction), unit) : 0;
  const now = { x: f.X(fNow), y: f.Y(yNow) };
  ctx.strokeStyle = look.screen ? "rgba(21,101,192,0.4)" : "#888";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  line(ctx, now.x, f.Y(0), now.x, now.y);
  ctx.setLineDash([]);
  lines.push([now.x, f.Y(0), now.x, now.y]);
  dot(ctx, now.x, now.y, 7, blue, !emitted);
  taken(now.x, now.y, 8);

  if (values) frequencyNumbers(ctx, f);
  // Each label at its usual place, or where that is taken at the nearest one that is free.
  const write = labeller(ctx, JSON.stringify([s, unit, look]), lines, boxes, marks, GRAPH_W, GRAPH_H);
  metals.forEach((m, i) => {
    const at = { x: f.X(f0s[i]), y: f.Y(0) };
    write(values ? `f_0 = ${formatFixed(f0s[i], 2)}` : "f_0", at, [{ x: at.x, y: at.y - 16 - i * 18, align: "center" }, { x: at.x - 6, y: at.y - 16, align: "right" }, { x: at.x, y: at.y + 34, align: "center" }], m.colour, 14);
    if (!look.extend) return;
    const foot = { x: f.X(0), y: f.Y(value(m, 0)) };
    write(values ? `−W_0 = ${formatFixed(value(m, 0), 2).replace(/^-/, "−")}` : "−W_0", foot, [{ x: foot.x + 12, y: foot.y, align: "left" }, { x: foot.x + 12, y: foot.y + 14, align: "left" }, { x: foot.x + 12, y: foot.y - 28, align: "left" }], m.colour, 14);
  });
  metals.forEach((m, i) => {
    const end = { x: f.right, y: f.Y(value(m, xs.max)) };
    const y = Math.max(f.top + 10, end.y) + (i ? 18 : -14);
    write(m.name, end, [{ x: f.right - 6, y, align: "right" }, { x: f.right - 24, y: y + (i ? 14 : 0), align: "right" }, { x: f.right - 40, y: y + (i ? 24 : 0), align: "right" }], m.colour, 15);
  });
  if (look.gradient) {
    const mid = { x: (f.X(a) + f.X(b)) / 2, y: f.Y(va) };
    write("Δf", mid, [{ x: mid.x, y: mid.y + 16, align: "center" }], green, 14);
    const side = { x: f.X(b), y: (f.Y(va) + f.Y(vb)) / 2 };
    write("ΔE_{K(max)}", side, [{ x: side.x + 8, y: side.y, align: "left" }], green, 14);
    const h = look.question ? "gradient = ?" : unit === "J" ? "gradient = h = 6,6 × 10⁻³⁴ J·s" : "gradient = h/e = 4,13 × 10⁻¹⁵ eV·s";
    write(h, side, [{ x: side.x + 8, y: side.y + 22, align: "left" }, { x: GRAPH_W - 8, y: f.Y(va) + 34, align: "right" }], green, 14);
  }
  if (!look.question) {
    write(emitted ? `${formatFixed(yNow, 2)} ${eUnit}` : "no emission", now, [{ x: now.x + 12, y: now.y - 14, align: "left" }, { x: now.x - 12, y: now.y - 14, align: "right" }], blue, 14);
  }
}

// ---------- the graphs on a phone ----------

type Box = [number, number, number, number];
type Segment = [number, number, number, number];
/** A label's anchor: where its middle height is, and which end of it x is. */
type Spot = { x: number; y: number; align: CanvasTextAlign };

/** The height of the small scene's graph: the plot, then one line of the key for each thing it names. */
export function smallGraphHeight(kind: GraphKind, compare: boolean, gradient: boolean): number {
  return 398 + 24 * (kind === "ek-f" ? 1 + Number(compare) + Number(gradient) : 2);
}

const touches = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Whether a line passes through a box. */
function crosses([x1, y1, x2, y2]: Segment, [l, t, r, b]: Box) {
  let [from, to] = [0, 1];
  for (const [at, along, low, high] of [
    [x1, x2 - x1, l, r],
    [y1, y2 - y1, t, b],
  ]) {
    if (along === 0) {
      if (at <= low || at >= high) return false;
      continue;
    }
    from = Math.max(from, Math.min((low - at) / along, (high - at) / along));
    to = Math.min(to, Math.max((low - at) / along, (high - at) / along));
  }
  return from < to;
}

/** Whether two lines cross. */
function meet([ax, ay, bx, by]: Segment, [cx, cy, dx, dy]: Segment) {
  const side = (x: number, y: number, x1: number, y1: number, x2: number, y2: number) => Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1));
  return side(ax, ay, cx, cy, dx, dy) !== side(bx, by, cx, cy, dx, dy) && side(cx, cy, ax, ay, bx, by) !== side(dx, dy, ax, ay, bx, by);
}

/** How far a point is from a box, or from a line. */
const fromBox = (at: Point, [l, t, r, b]: Box) => Math.hypot(Math.max(l - at.x, 0, at.x - r), Math.max(t - at.y, 0, at.y - b));
function fromLine(at: Point, [x1, y1, x2, y2]: Segment) {
  const [w, h] = [x2 - x1, y2 - y1];
  const k = Math.max(0, Math.min(1, ((at.x - x1) * w + (at.y - y1) * h) / (w * w + h * h || 1)));
  return Math.hypot(at.x - x1 - k * w, at.y - y1 - k * h);
}

function richWidth(ctx: CanvasRenderingContext2D, words: string, size: number) {
  return subscriptRuns(words).reduce((sum, [run, sub]) => {
    ctx.font = `700 ${sub ? Math.round(size * 0.7) : size}px ${FONT}`;
    return sum + ctx.measureText(run).width;
  }, 0);
}

/** A label's place, the thin line back to its point, and what is against it, in units of distance. */
type LabelPlace = { spot: Spot; box: Box; back: Segment | null; cost: number };
/** The places in the graph last drawn: the light has it drawn in every frame, and only a new setting moves a label. */
let kept = { graph: "", places: [] as LabelPlace[] };

/**
 * Writes a point's label where it lies on nothing: at the first of the spots asked for that is free, else at the best
 * place in the picture, near the point (further off, with a thin line back to it). What is written is in the way of
 * what comes after. `graph` says all that the graph shows.
 */
function labeller(ctx: CanvasRenderingContext2D, graph: string, lines: Segment[], boxes: Box[], marks: Box[], width: number, height: number) {
  if (kept.graph !== graph) kept = { graph, places: [] };
  let count = 0;
  const search = (words: string, point: Point, first: Spot[], size: number): LabelPlace => {
    const w = richWidth(ctx, words, size);
    /** Round the letters and any subscript under them, with room to spare: a line is wider than its middle. */
    const boxOf = ({ x, y, align }: Spot, room: number): Box => {
      const l = x - (align === "center" ? w / 2 : align === "right" ? w : 0);
      return [l - room, y - size * 0.36 - room, l + w + room, y + size * (words.includes("_") ? 0.55 : 0.36) + room];
    };
    const others = marks.filter((o) => fromBox(point, o) > 0);
    /** The thin line back to the point's dot, and what is against it. */
    const leader = ([l, t, r, b]: Box): Pick<LabelPlace, "back" | "cost"> => {
      if (fromBox(point, [l, t, r, b]) <= 25) return { back: null, cost: 0 };
      const near = { x: Math.min(r, Math.max(l, point.x)), y: Math.min(b, Math.max(t, point.y)) };
      let best: Pick<LabelPlace, "back" | "cost"> = { back: null, cost: Infinity };
      // To the nearest place on the label's edge or, past something in the way, to another on the side that faces the point.
      const ends = near.y === point.y ? [near] : [near, ...[0.5, 0.25, 0.75, 0, 1].map((k) => ({ x: l + k * (r - l), y: near.y }))];
      for (const end of ends) {
        const long = Math.hypot(end.x - point.x, end.y - point.y);
        const back: Segment = [point.x + ((end.x - point.x) * 8) / long, point.y + ((end.y - point.y) * 8) / long, end.x, end.y];
        const cost =
          1000 * boxes.filter(([x1, y1, x2, y2]) => crosses(back, [x1 - 2, y1 - 2, x2 + 2, y2 + 2])).length +
          60 * others.filter((o) => crosses(back, o)).length +
          // It isn't to be read as one of the graph's own lines: it runs along none, and crosses few.
          lines.reduce((sum, o) => sum + (fromLine(end, o) < 9 ? 100 : fromLine(point, o) > 8 && meet(back, o) ? 25 : 0), 0);
        if (cost < best.cost) best = { back, cost };
        if (cost === 0) break;
      }
      return best;
    };
    /** `place`, or this spot if it is better. `away`: how far it is from the point. */
    const better = (place: LabelPlace, spot: Spot, box: Box, away: number): LabelPlace => {
      const off = box[0] < 0 || box[1] < 0 || box[2] > width || box[3] > height;
      const lies = (o: Box) => touches(o, box);
      const under = boxes.filter(lies).length + marks.filter(lies).length + lines.filter((o) => crosses(o, box)).length;
      const least = away + 1000 * under + (off ? 1e5 : 0);
      if (least >= place.cost) return place;
      const { back, cost } = leader(box);
      return least + cost < place.cost ? { spot, box, back, cost: least + cost } : place;
    };
    const none: LabelPlace = { spot: { ...point, align: "center" }, box: boxOf({ ...point, align: "center" }, 5), back: null, cost: Infinity };
    for (const spot of first) {
      const place = better(none, spot, boxOf(spot, 5), 0);
      if (place.cost === 0) return place;
    }
    // None of those: round the point, further and further out, until nothing further out can be better.
    let best = none;
    let nearer = -1;
    for (const reach of [12, 24, 48, 96, 600]) {
      for (const [room, less] of [[5, 0], [2.5, 20]])
        for (let y = Math.max(8, point.y - size - reach); y <= Math.min(height, point.y + size + reach); y += 5)
          for (let x = Math.max(8, point.x - w / 2 - reach); x <= Math.min(width, point.x + w / 2 + reach); x += 5) {
            const spot: Spot = { x, y, align: "center" };
            const box = boxOf(spot, room);
            const away = fromBox(point, box);
            if (away > nearer && away <= reach && away + less < best.cost) best = better(best, spot, box, away + less);
          }
      if (best.cost <= reach) break;
      nearer = reach;
    }
    return best;
  };
  return (words: string, point: Point, first: Spot[], colour: string, size = 15) => {
    const { spot, box, back } = (kept.places[count++] ??= search(words, point, first, size));
    if (back) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 0.8;
      line(ctx, ...back);
      lines.push(back);
    }
    richText(ctx, words, spot.x, spot.y, spot.align, size, colour, "700");
    boxes.push(box);
  };
}

/** Where drawAxes writes its numbers and names, and its two axes: what a label must keep off. */
function axesInTheWay(ctx: CanvasRenderingContext2D, f: Frame, xLabel: string, yLabel: string, values: boolean) {
  const zeroY = f.y.min <= 0 && f.y.max >= 0 ? f.Y(0) : f.bottom;
  const zeroX = f.left;
  const lines: Segment[] = [
    [zeroX, f.bottom, zeroX, f.top - 10],
    [f.left, zeroY, f.right + 14, zeroY],
  ];
  const boxes: Box[] = [
    // The two arrowheads.
    [zeroX - 5, f.top - 11, zeroX + 5, f.top],
    [f.right + 4, zeroY - 5, f.right + 15, zeroY + 5],
    [zeroX + 8, f.top - 15, zeroX + 12 + richWidth(ctx, yLabel, 15), f.top + 5],
    [f.right + 10 - richWidth(ctx, xLabel, 15), zeroY + (values ? 25 : 9), f.right + 14, zeroY + (values ? 45 : 29)],
  ];
  if (values) {
    const number = (v: number, scale: Scale) => formatTick(v, scale.step);
    for (const v of tickValues(f.x)) {
      if (v === 0 && f.y.min < 0) continue;
      const half = widest(ctx, [number(v, f.x)], 13) / 2 + 2;
      boxes.push([f.X(v) - half, zeroY + 8, f.X(v) + half, zeroY + 22]);
    }
    for (const v of tickValues(f.y)) boxes.push([zeroX - 10 - widest(ctx, [number(v, f.y)], 13), f.Y(v) - 7, zeroX - 6, f.Y(v) + 7]);
  }
  return { lines, boxes };
}

/** The numbers along the frequency axis, each on a clear patch of its own so that no line runs through it. */
function frequencyNumbers(ctx: CanvasRenderingContext2D, f: Frame) {
  const zeroY = f.Y(0);
  for (const v of tickValues(f.x)) {
    // With the lines carried below zero, this axis's 0 would lie on the energy axis, which has its own.
    if (v === 0 && f.y.min < 0) continue;
    const words = formatTick(v, f.x.step);
    const half = widest(ctx, [words], 13) / 2 + 2;
    ctx.fillStyle = "#fff";
    ctx.fillRect(f.X(v) - half, zeroY + 8, 2 * half, 13);
    text(ctx, words, f.X(v), zeroY + 15, "center", 13, "#5f6b76");
  }
}

function smallFrame(ctx: CanvasRenderingContext2D, x: Scale, y: Scale) {
  const left = Math.max(40, 14 + widest(ctx, tickValues(y).map((v) => formatTick(v, y.step)), 13));
  return frame(left, SMALL_GRAPH_W - 24, 36, 336, x, y);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, hollow = false) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = hollow ? "#fff" : colour;
  ctx.fill();
  if (hollow) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawSmallGraph(ctx: CanvasRenderingContext2D, kind: GraphKind, s: Parameters<typeof drawGraph>[2], unit: EnergyUnit, look: GraphLook) {
  const eUnit = unit === "J" ? "×10⁻¹⁹ J" : "eV";
  const ek = (f: number, w: number) => Math.max(0, H * f - w * EV);
  const emitted = H * s.frequency >= s.workFunction * EV * (1 - 1e-9);
  const values = look.values && !look.question;
  const minus = (v: number) => formatFixed(v, 2).replace(/^-/, "−");
  const grey = look.screen ? GREY : INK;
  const keyY = (row: number) => 390 + 24 * row;

  if (kind !== "ek-f") {
    const isCurrent = kind === "i-i";
    // The ammeter's current, in µA, as in the big scene.
    const uA = (intensity: number) => photocurrent(intensity, emission(s.frequency, s.workFunction), s.battery) * 1e6;
    const yNow = isCurrent ? uA(s.intensity) : inUnit(ek(s.frequency, s.workFunction), unit);
    const yMax = isCurrent ? 10 : Math.max(inUnit(ek(s.frequency, s.workFunction), unit) * 1.5, unit === "J" ? 2 : 1);
    const f = smallFrame(ctx, niceScale(0, 100, true, 5), niceScale(0, yMax, true, 5));
    drawAxes(ctx, f, { xLabel: "intensity (%)", yLabel: isCurrent ? "current (µA)" : `E_{K(max)} (${eUnit})`, values, screen: look.screen });
    const colour = look.screen ? (isCurrent ? BLUE : RED) : INK;
    plot(ctx, f, isCurrent ? [[0, 0], [100, uA(100)]] : [[0, yNow], [100, yNow]], colour, 3);
    dot(ctx, f.X(s.intensity), f.Y(yNow), 7, colour);
    // Too long for one line of the small scene.
    if (look.question) return;
    const note = !emitted
      ? ["f < f₀: no electrons", "at any intensity"]
      : isCurrent && uA(100) === 0
        ? ["every electron is turned back:", "no current at any intensity"]
        : isCurrent
          ? ["more photons a second →", "more electrons a second"]
          : ["E_{K(max)} doesn't depend", "on the intensity"];
    note.forEach((words, i) => richText(ctx, words, SMALL_GRAPH_W / 2, keyY(i), "center", 16, grey, "700"));
    return;
  }

  const metals = [{ name: s.metalName, w: s.workFunction, colour: look.screen ? RED : INK, dash: [] as number[] }];
  if (s.compare) metals.push({ name: s.compare.name, w: s.compare.workFunction, colour: look.screen ? "#5f707c" : "#555", dash: [10, 6] });
  const fNow = s.frequency / 1e14;
  const f0s = metals.map((m) => thresholdFrequency(m.w) / 1e14);
  const xs = niceScale(0, Math.max(15, fNow * 1.15, ...f0s.map((v) => v * 1.6)), true, 6);
  const yTop = Math.max(...metals.map((m) => inUnit(ek(xs.max * 1e14, m.w), unit)), unit === "J" ? 2 : 1);
  const yBottom = look.extend ? -Math.max(...metals.map((m) => inUnit(m.w * EV, unit))) * 1.12 : 0;
  const f = smallFrame(ctx, xs, niceScale(yBottom, yTop, true, 6));
  const names = { xLabel: "f (×10¹⁴ Hz)", yLabel: `E_{K(max)} (${eUnit})` };
  // With the lines carried below zero, the frequency axis's 0 would lie on the energy axis, which has its own.
  // The frequency numbers are written further down, over the lines that pass below the axis.
  drawAxes(ctx, f, { ...names, values, screen: look.screen, xTick: () => "" });
  const { lines, boxes } = axesInTheWay(ctx, f, names.xLabel, names.yLabel, values);
  const through = (x1: number, y1: number, x2: number, y2: number) => lines.push([f.X(x1), f.Y(y1), f.X(x2), f.Y(y2)]);
  // The points' dots: no label may lie on one, though a thin line may pass it.
  const marks: Box[] = [];
  const taken = (x: number, y: number, r: number) => marks.push([x - r, y - r, x + r, y + r]);
  const value = (m: { w: number }, x: number) => inUnit(H * x * 1e14 - m.w * EV, unit);

  // Every line and point first, so that the labels can be put clear of all of them.
  metals.forEach((m, i) => {
    plot(ctx, f, [[f0s[i], 0], [xs.max, value(m, xs.max)]], m.colour, i === 0 ? 3 : 2.4, m.dash);
    through(f0s[i], 0, xs.max, value(m, xs.max));
    dot(ctx, f.X(f0s[i]), f.Y(0), 4.5, m.colour);
    taken(f.X(f0s[i]), f.Y(0), 5);
    if (!look.extend) return;
    plot(ctx, f, [[0, value(m, 0)], [f0s[i], 0]], m.colour, 1.6, [5, 6]);
    through(0, value(m, 0), f0s[i], 0);
    dot(ctx, f.X(0), f.Y(value(m, 0)), 4.5, m.colour);
    taken(f.X(0), f.Y(value(m, 0)), 5);
  });

  const green = look.screen ? "#2e7d32" : INK;
  // Further from the picture's edge than on a laptop, for the name beside its upright side.
  const a = f0s[0] + (xs.max - f0s[0]) * 0.3;
  const b = f0s[0] + (xs.max - f0s[0]) * 0.66;
  const [va, vb] = [value(metals[0], a), value(metals[0], b)];
  if (look.gradient) {
    ctx.strokeStyle = green;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    line(ctx, f.X(a), f.Y(va), f.X(b), f.Y(va));
    line(ctx, f.X(b), f.Y(va), f.X(b), f.Y(vb));
    ctx.setLineDash([]);
    through(a, va, b, va);
    through(b, va, b, vb);
  }

  const now = { x: f.X(fNow), y: f.Y(emitted ? inUnit(ek(s.frequency, s.workFunction), unit) : 0) };
  const blue = look.screen ? BLUE : INK;
  ctx.strokeStyle = look.screen ? "rgba(21,101,192,0.4)" : "#888";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  line(ctx, now.x, f.Y(0), now.x, now.y);
  ctx.setLineDash([]);
  lines.push([now.x, f.Y(0), now.x, now.y]);
  dot(ctx, now.x, now.y, 7, blue, !emitted);
  taken(now.x, now.y, 8);

  if (values) frequencyNumbers(ctx, f);

  const write = labeller(ctx, JSON.stringify([s, unit, look]), lines, boxes, marks, SMALL_GRAPH_W, 383);
  metals.forEach((m, i) => {
    const at = { x: f.X(f0s[i]), y: f.Y(0) };
    // On its left over the axis, where its own line isn't, else under the axis's numbers.
    write("f_0", at, [{ x: at.x - 4, y: at.y - 14, align: "right" }, { x: at.x, y: at.y + 33, align: "center" }], m.colour);
    if (!look.extend) return;
    const foot = { x: f.X(0), y: f.Y(value(m, 0)) };
    // Two metals' points can be close together: the upper one's name goes over its own line, the lower one's under its
    // own, where the other line never is.
    const slope = (foot.y - at.y) / (at.x - foot.x);
    const upper = metals.some((o) => o.w > m.w);
    const spots = [0, 6, 12, 18, 24, 32, 40].map((k): Spot => ({ x: foot.x + 7 + k, y: upper ? foot.y - slope * (42 + k) - 14 : foot.y - slope * (2 + k) + 13, align: "left" }));
    // Never over the axis, away from its point: the room there is for the names of the points on the axis.
    write("−W_0", foot, spots.filter((spot) => spot.y > at.y), m.colour);
  });
  if (look.gradient) {
    const along = { x: (f.X(a) + f.X(b)) / 2, y: f.Y(va) };
    write("Δf", along, [{ x: along.x, y: along.y + 14, align: "center" }, { x: along.x, y: along.y - 12, align: "center" }], green);
    const up = { x: f.X(b), y: (f.Y(va) + f.Y(vb)) / 2 };
    write("ΔE_{K(max)}", up, [{ x: up.x + 7, y: up.y, align: "left" }, { x: up.x - 7, y: (f.Y(va) + up.y) / 2, align: "right" }, { x: up.x + 4, y: f.Y(va) + 14, align: "left" }], green);
  }

  if (!look.question) {
    const words = emitted ? `${formatFixed(inUnit(ek(s.frequency, s.workFunction), unit), 2)} ${eUnit}` : "no emission";
    write(words, now, [{ x: now.x + 10, y: now.y - 14, align: "left" }, { x: now.x - 10, y: now.y - 14, align: "right" }], blue);
  }
  // The key: each line's name, and the numbers of its two points.
  metals.forEach((m, i) => {
    ctx.strokeStyle = m.colour;
    ctx.lineWidth = i === 0 ? 3 : 2.4;
    ctx.setLineDash(i === 0 ? [] : [7, 4]);
    line(ctx, 14, keyY(i), 40, keyY(i));
    ctx.setLineDash([]);
    const numbers = values ? [`f_0 = ${formatFixed(f0s[i], 2)}`, ...(look.extend ? [`−W_0 = ${minus(value(m, 0))}`] : [])] : [];
    richText(ctx, [`${m.name}${numbers.length ? ":" : ""}`, ...numbers].join("  "), 48, keyY(i), "left", 15, m.colour, "700");
  });
  if (look.gradient) {
    const h = look.question ? "gradient = ?" : unit === "J" ? "gradient = h = 6,6 × 10⁻³⁴ J·s" : "gradient = h/e = 4,13 × 10⁻¹⁵ eV·s";
    text(ctx, h, 48, keyY(metals.length), "left", 15, green, "700");
  }
}

// ---------- the energy levels ----------

/** Where each level is drawn, top to bottom fraction (0 = n = ∞, 1 = n = 1). */
const NOT_TO_SCALE = [1, 0.58, 0.4, 0.285, 0.205, 0.145];
const LEV_TOP = 70;
const LEV_BOTTOM = 500;
export const LEV_X0 = 120;
export const LEV_X1 = 560;

export function levelY(n: number, toScale: boolean): number {
  const frac = toScale ? -HYDROGEN_LEVELS[n - 1] / 13.6 : NOT_TO_SCALE[n - 1];
  return LEV_TOP + frac * (LEV_BOTTOM - LEV_TOP);
}

/** The small scene's levels: its own gaps when not to scale, wide enough for a finger. */
const SMALL_NOT_TO_SCALE = [1, 0.64, 0.44, 0.31, 0.2, 0.1];
const SMALL_LEV_TOP = 60;
const SMALL_LEV_BOTTOM = 520;
export const SMALL_LEV_X0 = 64;
export const SMALL_LEV_X1 = 362;

export function smallLevelY(n: number, toScale: boolean): number {
  const frac = toScale ? -HYDROGEN_LEVELS[n - 1] / 13.6 : SMALL_NOT_TO_SCALE[n - 1];
  return SMALL_LEV_TOP + frac * (SMALL_LEV_BOTTOM - SMALL_LEV_TOP);
}

/** Where each level's name and energy are written: at its line, or pushed down clear of the one above (to scale). */
export function smallNameY(toScale: boolean): number[] {
  const ys: number[] = [];
  let above = SMALL_LEV_TOP;
  for (let n = HYDROGEN_LEVELS.length; n >= 1; n--) above = ys[n - 1] = Math.max(smallLevelY(n, toScale), above + 19);
  return ys;
}

/** The level a tap at scene (x, y) is on, or null. In the small scene a tap on a level's name or energy counts too. */
export function levelAt(x: number, y: number, toScale: boolean, small = false): number | null {
  if (small) {
    const beside = x < SMALL_LEV_X0 || x > SMALL_LEV_X1;
    const ys = beside ? smallNameY(toScale) : HYDROGEN_LEVELS.map((_, i) => smallLevelY(i + 1, toScale));
    const nearest = ys.reduce((best, at, i) => (Math.abs(at - y) < Math.abs(ys[best] - y) ? i : best), 0);
    return Math.abs(ys[nearest] - y) < 30 ? nearest + 1 : null;
  }
  if (x < LEV_X0 - 70 || x > LEV_X1 + 90) return null;
  let best: number | null = null;
  let dist = 16;
  for (let n = 1; n <= HYDROGEN_LEVELS.length; n++) {
    const d = Math.abs(levelY(n, toScale) - y);
    if (d < dist) {
      dist = d;
      best = n;
    }
  }
  return best;
}

export interface LevelsLook {
  screen: boolean;
  toScale: boolean;
  energies: boolean;
  question: boolean;
  /** On a phone: drawn in the small scene, with the photon's numbers under the levels. */
  small?: boolean;
}

/** x of a fall's arrow: grouped by where it ends, like the series in a textbook diagram. */
function fallX(t: { from: number; to: number }, small?: boolean) {
  if (small) return 130 + (t.to - 1) * 55 + (t.from - t.to - 1) * 9;
  return 238 + (t.to - 1) * 92 + (t.from - t.to - 1) * 15;
}

export function drawLevels(
  ctx: CanvasRenderingContext2D,
  electron: number,
  falls: Transition[],
  last: Transition | null,
  excite: { from: number; to: number } | null,
  photonAge: number,
  look: LevelsLook,
) {
  ctx.lineCap = "round";
  const label = look.screen ? GREY : INK;
  const small = look.small;
  const [x0, x1, top] = small ? [SMALL_LEV_X0, SMALL_LEV_X1, SMALL_LEV_TOP] : [LEV_X0, LEV_X1, LEV_TOP];
  const Y = (n: number) => (small ? smallLevelY(n, look.toScale) : levelY(n, look.toScale));
  const names = small ? smallNameY(look.toScale) : null;
  const gap = small ? 8 : 12;
  text(ctx, look.toScale ? "Hydrogen's energy levels (to scale)" : "Hydrogen's energy levels (not to scale)", small ? SMALL_LEVELS_W / 2 : (LEV_X0 + LEV_X1) / 2, small ? 24 : 30, "center", 16, label, "700");
  // n = ∞ (0 eV), dashed.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([8, 6]);
  line(ctx, x0, top, x1, top);
  ctx.setLineDash([]);
  text(ctx, "n = ∞", x0 - gap, top, "right", 15, INK);
  if (look.energies) text(ctx, "0 eV", x1 + gap, top, "left", 15, INK);
  for (let n = 1; n <= HYDROGEN_LEVELS.length; n++) {
    const y = Y(n);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    line(ctx, x0, y, x1, y);
    const named = names ? names[n - 1] : y;
    if (named !== y) {
      // Levels too close to name in place: a thin line leads to the name.
      ctx.lineWidth = 0.8;
      line(ctx, x0 - gap + 4, named, x0, y);
      if (look.energies) line(ctx, x1, y, x1 + gap - 4, named);
    }
    text(ctx, `n = ${n}`, x0 - gap, named, "right", 15, INK, n === electron ? "700" : "400");
    if (look.energies) text(ctx, `${levelText(HYDROGEN_LEVELS[n - 1])} eV`, x1 + gap, named, "left", 15, INK);
  }
  text(ctx, "ground state", x0 + 4, Y(1) + 18, "left", small ? 14 : 13, label);

  // The falls so far, faint, each in its photon's colour; the last one bold.
  for (const t of falls) {
    if (last && t.from === last.from && t.to === last.to) continue;
    const x = fallX(t, small);
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = look.screen ? wavelengthColour(t.wavelength) : "#777";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    arrow(ctx, x, Y(t.from) + 3, x, Y(t.to) - 3, 10);
    ctx.globalAlpha = 1;
  }
  if (excite) {
    const x = fallX({ from: excite.to, to: excite.from }, small) - 8;
    ctx.strokeStyle = look.screen ? "#6d4c41" : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    arrow(ctx, x, Y(excite.from) - 3, x, Y(excite.to) + 3, 11);
    ctx.setLineDash([]);
    if (!small) text(ctx, "energy absorbed", x + 10, (Y(excite.from) + Y(excite.to)) / 2, "left", 13, ctx.fillStyle as string);
    else {
      // Beside the arrow the words would lie across the levels: under them, with the same dashed arrow.
      const brown = ctx.fillStyle as string;
      ctx.setLineDash([6, 5]);
      arrow(ctx, 30, 598, 30, 574, 11);
      ctx.setLineDash([]);
      text(ctx, "energy absorbed", 52, 586, "left", 15, brown, "700");
    }
  }
  if (last) {
    const x = fallX(last, small);
    const y1 = Y(last.from);
    const y2 = Y(last.to);
    const colour = look.screen ? wavelengthColour(last.wavelength) : INK;
    ctx.strokeStyle = look.screen ? "#263238" : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 3;
    arrow(ctx, x, y1 + 3, x, y2 - 3, 13);
    // The photon leaves to the right, then stays as a label.
    const mid = (y1 + y2) / 2;
    const go = Math.min(1, photonAge / 0.9);
    const px = x + 40 + go * ((small ? SMALL_LEVELS_W + 40 : 720) - x - 40);
    ctx.strokeStyle = look.screen ? "rgba(0,0,0,0.25)" : "#bbb";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    line(ctx, x + 6, mid, small ? Math.min(px - 24, x1) : px - 24, mid);
    ctx.setLineDash([]);
    wavePacket(ctx, px, mid, 0, packetPeriod(last.wavelength), colour, 46, 8);
    if (small) {
      // The photon leaves the picture; its numbers come to stand under the levels.
      if (go >= 1) {
        wavePacket(ctx, 30, 560, 0, packetPeriod(last.wavelength), colour, 36, 7);
        if (!look.question) text(ctx, `${ev2(last.energyEv)} eV photon · ${sig3(last.wavelength)} nm · ${colourName(last.wavelength)}`, 60, 560, "left", 15, INK, "700");
      }
    } else if (go >= 1 && !look.question) {
      text(ctx, `${ev2(last.energyEv)} eV photon`, px + 68, mid - 14, "left", 16, INK, "700");
      text(ctx, `${sig3(last.wavelength)} nm · ${colourName(last.wavelength)}`, px + 68, mid + 10, "left", 15, look.screen ? GREY : INK);
    }
  }

  // The electron on its level.
  const ey = Y(electron);
  const [ex, r] = small ? [94, 12] : [180, 9];
  ctx.beginPath();
  ctx.arc(ex, ey - r - 2, r, 0, Math.PI * 2);
  ctx.fillStyle = look.screen ? "#1e88e5" : INK;
  ctx.fill();
  // In the small scene its name is inside it: above it, the next level would run through the letters.
  if (small) text(ctx, "e⁻", ex, ey - r - 2, "center", 15, "#fff", "700");
  else text(ctx, "e⁻", 180, ey - 30, "center", 13, look.screen ? "#1565c0" : INK, "700");
  if (!look.screen) return;
  if (small) ["Tap a level: above the electron to excite it,", "below to make it fall"].forEach((words, i) => text(ctx, words, SMALL_LEVELS_W / 2, 614 + 19 * i, "center", 15, "#5f6b76"));
  else text(ctx, "Tap a level: above the electron to excite it, below to make it fall", (LEV_X0 + LEV_X1) / 2 + 40, LEVELS_H - 24, "center", 14, "#78909c");
}

// ---------- the spectra ----------

const VIS_MIN = 380;
const VIS_MAX = 750;

/** A strip of the visible spectrum with lines at these wavelengths (and brightnesses 0–1). */
function strip(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, h: number, lines: Array<[number, number]>, look: { screen: boolean; small?: boolean }, ticks: boolean, continuous = false) {
  const X = (l: number) => x0 + ((l - VIS_MIN) / (VIS_MAX - VIS_MIN)) * (x1 - x0);
  ctx.fillStyle = look.screen ? "#111" : "#fff";
  ctx.fillRect(x0, y0, x1 - x0, h);
  if (continuous) {
    // Every wavelength: an unbroken band of colour, dimmer towards the violet.
    for (let x = Math.floor(x0); x < x1; x++) {
      const l = VIS_MIN + ((x + 0.5 - x0) / (x1 - x0)) * (VIS_MAX - VIS_MIN);
      ctx.globalAlpha = look.screen ? Math.min(1, 0.25 + 0.75 * Math.sqrt(filamentBrightness(l))) : 0.15 + 0.35 * filamentBrightness(l);
      ctx.fillStyle = look.screen ? spectrumColour(l) : "#555";
      ctx.fillRect(x, y0 + 1, 1.5, h - 2);
    }
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0, y0, x1 - x0, h);
  for (const [l, s] of lines) {
    if (l < VIS_MIN || l > VIS_MAX) continue;
    ctx.globalAlpha = look.screen ? Math.min(1, 0.35 + 0.65 * s) : 1;
    ctx.strokeStyle = look.screen ? spectrumColour(l) : INK;
    ctx.lineWidth = look.screen ? 3 + 2 * s : 2;
    line(ctx, X(l), y0 + 1, X(l), y0 + h - 1);
    ctx.globalAlpha = 1;
  }
  if (ticks) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    for (let l = 400; l <= 750; l += 50) {
      line(ctx, X(l), y0 + h, X(l), y0 + h + 6);
      text(ctx, `${l}`, X(l), y0 + h + 17, "center", look.small ? 14 : 12, "#5f6b76");
    }
    text(ctx, "λ (nm)", x1, y0 + h + 34, "right", look.small ? 14 : 13, INK);
  }
}

/** The hydrogen spectrum the falls so far have made: the visible strip, and the whole range from UV to IR. */
export function drawHydrogenSpectrum(ctx: CanvasRenderingContext2D, counts: Array<{ t: Transition; n: number }>, look: { screen: boolean; small?: boolean }) {
  const label = look.screen ? GREY : INK;
  const small = look.small;
  const margin = small ? 22 : 40;
  const width = small ? SMALL_SPEC_W : SPEC_W;
  text(ctx, "What a spectroscope shows: the visible lines", margin, 22, "left", 15, label, "700");
  const max = Math.max(1, ...counts.map((c) => c.n));
  strip(ctx, margin, width - margin, small ? 44 : 38, 58, counts.map((c) => [c.t.wavelength, c.n / max]), look, true);

  // The whole range on a log scale: where the invisible lines are.
  const y0 = small ? 184 : 170;
  const x0 = margin;
  const x1 = width - margin;
  const lo = Math.log10(80);
  const hi = Math.log10(8000);
  const X = (l: number) => x0 + ((Math.log10(l) - lo) / (hi - lo)) * (x1 - x0);
  text(ctx, "All the lines, ultraviolet to infrared (log scale)", margin, y0 - (small ? 22 : 18), "left", small ? 14 : 15, label, "700");
  const regions: Array<[number, number, string, string]> = [
    [80, 400, "ultraviolet", "#ede7f6"],
    [400, 700, "visible", "#fffde7"],
    [700, 8000, "infrared", "#efebe9"],
  ];
  for (const [a, b, name, fill] of regions) {
    ctx.fillStyle = look.screen ? fill : "#fff";
    ctx.fillRect(X(a), y0, X(b) - X(a), 34);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(X(a), y0, X(b) - X(a), 34);
    text(ctx, name, (X(a) + X(b)) / 2, y0 + 50, "center", small ? 14 : 12, label);
  }
  for (const c of counts) {
    const l = c.t.wavelength;
    ctx.strokeStyle = look.screen ? (band(l) === "visible" ? wavelengthColour(l) : "#546e7a") : INK;
    ctx.lineWidth = 2.5;
    line(ctx, X(l), y0 + 2, X(l), y0 + 32);
  }
  ctx.strokeStyle = INK;
  for (const l of [100, 200, 500, 1000, 2000, 5000]) {
    line(ctx, X(l), y0 + 34, X(l), y0 + 39);
    text(ctx, formatNumber(l, 0), X(l), y0 + (small ? 68 : 66), "center", small ? 14 : 11, "#5f6b76");
  }
}

export function fingerprintsHeight(rows: number): number {
  return 46 + rows * 66 + 24;
}

export function smallFingerprintsHeight(rows: number): number {
  return 40 + rows * 72 + 38;
}

/** The discharge tubes' line spectra, one strip each, and a filament lamp's continuous one to compare; a hidden one is named "?". */
export function drawFingerprints(ctx: CanvasRenderingContext2D, rows: Array<{ el: ElementSpectrum; hidden: boolean }>, look: { screen: boolean; small?: boolean }) {
  const label = look.screen ? GREY : INK;
  const small = look.small;
  text(ctx, "Each element's own lines: its emission spectrum", small ? 22 : 40, 22, "left", small ? 14 : 15, label, "700");
  rows.forEach(({ el, hidden }, i) => {
    // In the small scene each tube is above its strip, which has the whole width.
    const y = small ? 40 + i * 72 : 46 + i * 66;
    const [left, right, top, foot] = small ? [22, 152, y, y + 26] : [40, 160, y + 8, y + 40];
    // The tube, glowing.
    ctx.beginPath();
    ctx.moveTo(left + 12, top);
    ctx.arcTo(right, top, right, foot, 12);
    ctx.arcTo(right, foot, left, foot, 12);
    ctx.arcTo(left, foot, left, top, 12);
    ctx.arcTo(left, top, right, top, 12);
    ctx.closePath();
    ctx.fillStyle = look.screen ? (hidden ? "#9e9e9e" : el.glow) : "#fff";
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, hidden ? "?" : el.name, (left + right) / 2, (top + foot) / 2, "center", small ? 15 : el.name.length > 10 ? 13 : 14, look.screen ? "#212121" : INK, "700");
    const [x0, x1, at, h] = small ? [22, SMALL_SPEC_W - 22, y + 30, 36] : [190, SPEC_W - 40, y + 4, 40];
    strip(ctx, x0, x1, at, h, el.lines, look, i === rows.length - 1, el.continuous);
  });
}
