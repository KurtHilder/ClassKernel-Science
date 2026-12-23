// Drawing the particle model: each tab's picture and its graph, in scene units
// (shared/canvas.ts), so the same code paints the screen and the 300 dpi PNG.
// On screen the particles are coloured; saved, they are black, grey and white.

import { FONT, INK, line, text } from "../shared/canvas";
import { Frame, drawAxes, frame, plot } from "../shared/graph";
import { Area, Point, labeller } from "../shared/labels";
import { niceScale, tickValues } from "../scale";
import { formatNumber } from "../numbers";
import { Box, neighbours } from "./particles";
import { SUBSTANCES, HeatRun, MatterState, SubstanceId, boils, deg, phaseName, stages } from "./matter";
import { STATE_BOX, STATE_KELVIN, STATE_NAMES, States } from "./states";
import { DiffusionSim, WOOL, ringAt } from "./diffusion";
import { GAUGE_MAX, HEIGHT as GAS_H, LENGTH as GAS_L, PressureSim, RADIUS as GAS_R, V_FULL, lengthFor } from "./pressure";

export const PIC_W = 1000;
export const PIC_H = 460;
export const GRAPH_W = 1000;
export const GRAPH_H = 400;
/** A phone's graph: narrower, so its writing is bigger. */
export const NARROW_GRAPH_W = 620;
export const NARROW_GRAPH_H = 440;
/** Below this board width (px), the writing on the pictures is bigger and the graphs narrower. */
export const NARROW_BELOW = 560;
/** A phone's own pictures and graphs: one width, and each picture as tall as its parts need one under another. */
export const SMALL_PIC_W = 480;
export const SMALL_PIC_H = { states: 672, heating: 500, gases: 290, ink: 400, tube: 325, pressure: 430 };
export const SMALL_GRAPH_W = 440;
export const SMALL_GRAPH_H = 450;

export interface Look {
  /** Colours on screen; black, grey and white for printing. */
  screen: boolean;
  question: boolean;
  /** Bigger writing, for a phone. */
  big?: boolean;
  /** A phone's own layout, in place of `big`. */
  small?: boolean;
}

/** The writing's scale: 1, or bigger on a phone. Set by each drawing. */
let U = 1;

const DIM = "#5f6b76";
const WALL = "#455a64";

/** The colours of a substance's particles: fill and outline. */
const SUBSTANCE_COLOURS: Record<SubstanceId, [string, string]> = {
  water: ["#6aa9ea", "#2f6fb3"],
  ethanol: ["#b9a3e0", "#6a4fa3"],
  stearic: ["#f2c46d", "#a8761a"],
};

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke: string, width = 1.2) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** A container's walls: sides and a floor (and a top when it is sealed). */
function walls(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, look: Look, top: boolean) {
  ctx.fillStyle = look.screen ? "#f7fafc" : "#fff";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (top) ctx.rect(x - 2, y - 2, w + 4, h + 4);
  else {
    ctx.moveTo(x - 2, y - 10);
    ctx.lineTo(x - 2, y + h + 2);
    ctx.lineTo(x + w + 2, y + h + 2);
    ctx.lineTo(x + w + 2, y - 10);
  }
  ctx.stroke();
}

function particles(ctx: CanvasRenderingContext2D, box: Box, ox: number, oy: number, colours: [string, string], look: Look) {
  const [fill, stroke] = look.screen ? colours : ["#bbb", INK];
  for (const d of box.dots) dot(ctx, ox + d.x, oy + d.y, box.r, fill, stroke);
}

// ---------- States ----------

const STATE_LABEL: Record<string, string> = { solid: "Solid", liquid: "Liquid", gas: "Gas" };
const STATE_SUB: Record<string, string> = {
  solid: `ice at ${deg(STATE_KELVIN.solid - 273)} °C`,
  liquid: `water at ${deg(STATE_KELVIN.liquid - 273)} °C`,
  gas: `steam at ${deg(STATE_KELVIN.gas - 273)} °C`,
};

export interface StatesLook extends Look {
  trace: boolean;
  forces: boolean;
}

export function drawStates(ctx: CanvasRenderingContext2D, st: States, look: StatesLook) {
  if (look.small) return smallStates(ctx, st, look);
  U = look.big ? 1.8 : 1;
  // Room above each box for its label and the lid's handle.
  const top = 128;
  STATE_NAMES.forEach((name, i) => {
    const box = st.boxes[name];
    const x = 50 + i * 320;
    walls(ctx, x, top, STATE_BOX.w, STATE_BOX.h, look, false);
    text(ctx, look.question ? String.fromCharCode(65 + i) : STATE_LABEL[name], x + STATE_BOX.w / 2, top - 94, "center", 22 * U, INK, "700");
    if (!look.question && !look.big) text(ctx, STATE_SUB[name], x + STATE_BOX.w / 2, top - 66, "center", 15, DIM);
    stateContents(ctx, box, name, x, top, look);
  });
  const notes = [look.forces ? "Lines: forces between neighbours, thick where strong" : "", look.trace ? "Red: one particle's path" : ""].filter(Boolean).join(" · ");
  text(ctx, notes || "The same particles: a solid, a liquid and a gas", PIC_W / 2, PIC_H - 28, "center", 15 * U, DIM);
}

/** What is in one state's box: its particles, the forces, the traced path and the lid. */
function stateContents(ctx: CanvasRenderingContext2D, box: Box, name: string, x: number, top: number, look: StatesLook) {
  particles(ctx, box, x, top, SUBSTANCE_COLOURS.water, look);
  // The forces between neighbours, over the particles: strong (thick) in the solid, weaker (thin) in the liquid.
  if (look.forces) {
    ctx.strokeStyle = look.screen ? (name === "solid" ? "#263238" : "#37474f") : INK;
    ctx.lineWidth = name === "solid" ? 3.5 : 1.4;
    for (const [a, b] of neighbours(box)) line(ctx, x + box.dots[a].x, top + box.dots[a].y, x + box.dots[b].x, top + box.dots[b].y);
  }
  if (look.trace && box.trail.length > 1) {
    ctx.strokeStyle = look.screen ? "#e53935" : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    box.trail.forEach(([tx, ty], k) => (k ? ctx.lineTo(x + tx, top + ty) : ctx.moveTo(x + tx, top + ty)));
    ctx.stroke();
    const d = box.dots[0];
    dot(ctx, x + d.x, top + d.y, box.r, look.screen ? "#e53935" : INK, look.screen ? "#8e0000" : INK);
  }
  lid(ctx, x, top, STATE_BOX.w, box.lid, look);
}

/** A phone: solid and liquid side by side, the gas under them with the key beside it. */
function smallStates(ctx: CanvasRenderingContext2D, st: States, look: StatesLook) {
  const k = 216 / STATE_BOX.w;
  STATE_NAMES.forEach((name, i) => {
    const x = 12 + (i % 2) * 240;
    const y = Math.floor(i / 2) * 340;
    const mid = x + 108;
    text(ctx, look.question ? String.fromCharCode(65 + i) : STATE_LABEL[name], mid, y + 18, "center", 21, INK, "700");
    if (!look.question) text(ctx, STATE_SUB[name], mid, y + 42, "center", 16, DIM);
    ctx.save();
    ctx.translate(x, y + 88);
    ctx.scale(k, k);
    walls(ctx, 0, 0, STATE_BOX.w, STATE_BOX.h, look, false);
    stateContents(ctx, st.boxes[name], name, 0, 0, look);
    ctx.restore();
  });
  const notes = [look.forces ? "Lines: forces between neighbours, thick where strong" : "", look.trace ? "Red: one particle's path" : ""].filter(Boolean);
  const said = notes.length ? notes : ["The same particles: a solid, a liquid and a gas"];
  // A gap between the two notes.
  const lines = said.flatMap((n, i) => [...(i ? [""] : []), ...wrap(ctx, n, 16, 190)]);
  lines.forEach((l, i) => text(ctx, l, 360, 544 + (i - (lines.length - 1) / 2) * 22, "center", 16, DIM));
}

/** The words in lines no wider than this. */
function wrap(ctx: CanvasRenderingContext2D, s: string, size: number, wide: number): string[] {
  ctx.font = `400 ${size}px ${FONT}`;
  const lines: string[] = [];
  for (const word of s.split(" ")) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(longer).width <= wide) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** A lid that slides down inside the box, with its handle. */
function lid(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, at: number, look: Look) {
  const y = top + at;
  ctx.fillStyle = look.screen ? "#90a4ae" : "#ddd";
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 1.5;
  ctx.fillRect(x, y - 8, w, 8);
  ctx.strokeRect(x, y - 8, w, 8);
  ctx.lineWidth = 5;
  line(ctx, x + w / 2, y - 8, x + w / 2, y - 26);
  ctx.lineWidth = 6;
  line(ctx, x + w / 2 - 26, y - 28, x + w / 2 + 26, y - 28);
}

// ---------- Heating and cooling ----------

/** Where the box is drawn on the Heating picture. */
export const HEAT_BOX = { x: 380, y: 60, w: 240, h: 320, r: 10, cols: 7, rows: 7 };

export function drawHeating(ctx: CanvasRenderingContext2D, box: Box, run: HeatRun, state: MatterState, look: Look) {
  if (look.small) return smallHeating(ctx, box, run, state, look);
  U = look.big ? 1.6 : 1;
  const s = SUBSTANCES[run.substance];
  const { x, y, w, h } = HEAT_BOX;
  walls(ctx, x, y, w, h, look, true);
  heatContents(ctx, box, run, look);

  thermometer(ctx, run, state.T, { x: 730, top: 70, bottom: 360 }, look);

  // What it is, on the left.
  const left = 60;
  text(ctx, s.name, left, 80, "left", 22 * U, INK, "700");
  text(ctx, "100 g in a sealed box", left, 80 + 28 * U, "left", 15 * U, DIM);
  const name = phaseName(state.phase, run.heater);
  text(ctx, look.question ? "?" : name[0].toUpperCase() + name.slice(1), left, 200, "left", 26 * U, look.screen ? "#1e5a96" : INK, "700");
  if (!look.question && !look.big) {
    text(ctx, `Melting point: ${deg(s.mp)} °C`, left, 250, "left", 15, DIM);
    text(ctx, boils(s) ? `Boiling point: ${deg(s.bp)} °C` : "It doesn't boil below 100 °C", left, 274, "left", 15, DIM);
  }
}

/** The sealed box with what is in it, and the heater or cooler under it. */
function heatContents(ctx: CanvasRenderingContext2D, box: Box, run: HeatRun, look: Look) {
  const s = SUBSTANCES[run.substance];
  const { x, y, w, h } = HEAT_BOX;
  // Bubbles in the boiling liquid.
  ctx.strokeStyle = look.screen ? "#1e5a96" : INK;
  ctx.lineWidth = 1.4;
  for (const b of box.bubbles) {
    ctx.beginPath();
    ctx.arc(x + b.x, y + b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  particles(ctx, box, x, y, SUBSTANCE_COLOURS[run.substance], look);

  // The heater (or cooler) under it.
  const plate = { x: x - 30, y: y + h + 8, w: w + 60, h: 22 };
  const heating = run.heater === "heat";
  const cooling = run.heater === "cool";
  ctx.fillStyle = look.screen ? (heating ? "#ff7043" : cooling ? "#64b5f6" : "#b0bec5") : heating ? "#555" : cooling ? "#ccc" : "#fff";
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(plate.x, plate.y, plate.w, plate.h);
  ctx.strokeRect(plate.x, plate.y, plate.w, plate.h);
  const plateText = heating ? `Heating: ${s.power} W` : cooling ? `Cooling: ${s.power} W` : "Off";
  text(ctx, plateText, plate.x + plate.w / 2, plate.y + plate.h / 2 + 1, "center", look.small ? 17 : 14 * U, look.screen && (heating || cooling) ? "#fff" : INK, "700");
}

function thermometer(ctx: CanvasRenderingContext2D, run: HeatRun, T: number, th: { x: number; top: number; bottom: number }, look: Look) {
  const s = SUBSTANCES[run.substance];
  const scale = niceScale(s.tMin, s.tMax, false, 7);
  const Y = (T: number) => th.bottom - ((T - scale.min) / (scale.max - scale.min)) * (th.bottom - th.top);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(th.x - 8, th.top - 12, 16, th.bottom - th.top + 22, 8);
  ctx.fill();
  ctx.stroke();
  const red = look.screen ? "#e53935" : INK;
  ctx.fillStyle = red;
  ctx.fillRect(th.x - 4, Y(T), 8, th.bottom + 12 - Y(T));
  dot(ctx, th.x, th.bottom + 22, 15, red, look.screen ? WALL : INK, 2);
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 1.2;
  for (const v of tickValues(scale)) {
    line(ctx, th.x + 10, Y(v), th.x + 20, Y(v));
    if (!look.big) text(ctx, `${deg(v)}`, th.x + 26, Y(v), "left", look.small ? 16 : 13, DIM);
  }
  text(ctx, `${deg(T)} °C`, th.x + 26, th.bottom + 22, "left", look.small ? 22 : 20 * U, INK, "700");
}

/** A phone: the name above, the box and the thermometer side by side, the two points under them. */
function smallHeating(ctx: CanvasRenderingContext2D, box: Box, run: HeatRun, state: MatterState, look: Look) {
  const s = SUBSTANCES[run.substance];
  ctx.save();
  ctx.translate(36 - HEAT_BOX.x, 72 - HEAT_BOX.y);
  walls(ctx, HEAT_BOX.x, HEAT_BOX.y, HEAT_BOX.w, HEAT_BOX.h, look, true);
  heatContents(ctx, box, run, look);
  ctx.restore();
  thermometer(ctx, run, state.T, { x: 338, top: 82, bottom: 372 }, look);
  text(ctx, s.name, 16, 20, "left", 22, INK, "700");
  text(ctx, "100 g in a sealed box", 16, 46, "left", 16, DIM);
  const name = phaseName(state.phase, run.heater);
  text(ctx, look.question ? "?" : name[0].toUpperCase() + name.slice(1), 464, 24, "right", 24, look.screen ? "#1e5a96" : INK, "700");
  if (!look.question) {
    text(ctx, `Melting point: ${deg(s.mp)} °C`, 240, 456, "center", 16, DIM);
    text(ctx, boils(s) ? `Boiling point: ${deg(s.bp)} °C` : "It doesn't boil below 100 °C", 240, 482, "center", 16, DIM);
  }
}

/** The temperature against time, with its flat parts labelled. */
export function drawHeatGraph(ctx: CanvasRenderingContext2D, run: HeatRun, look: Look & { values: boolean }, narrow = false) {
  U = 1;
  const s = SUBSTANCES[run.substance];
  if (look.small) narrow = true;
  const [W, H] = graphSize(look, narrow);
  const expected = stages(s).top / s.power;
  const xs = niceScale(0, Math.max(expected, run.t) / 60, true, narrow ? 5 : 8);
  const ys = niceScale(s.tMin, s.tMax, false, 7);
  const f = look.small ? frame(54, W - 28, 56, H - 64, xs, ys) : frame(narrow ? 78 : 96, W - 60, 56, H - 64, xs, ys);
  drawAxes(ctx, f, { xLabel: "time (min)", yLabel: "temperature (°C)", values: look.values, screen: look.screen, xAxisAtBottom: true });
  text(ctx, `Heating and cooling ${s.name.toLowerCase()}`, (f.left + f.right) / 2, 22, "center", 16, INK, "700");
  // The melting and boiling points, dashed.
  ctx.strokeStyle = look.screen ? "#b0bec5" : "#999";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 5]);
  const points = [s.mp, ...(boils(s) ? [s.bp] : [])];
  for (const T of points) line(ctx, f.left, f.Y(T), f.right, f.Y(T));
  ctx.setLineDash([]);
  if (!look.question && !look.small) {
    text(ctx, `melting point ${deg(s.mp)} °C`, f.right, f.Y(s.mp) + 14, "right", 13, DIM);
    if (boils(s)) text(ctx, `boiling point ${deg(s.bp)} °C`, f.right, f.Y(s.bp) + 14, "right", 13, DIM);
  }
  const pts = run.history.map(([t, T]) => [t / 60, T] as [number, number]);
  plot(ctx, f, pts, look.screen ? "#c62828" : INK, 2.8);
  // Each stretch named at its middle: solid, melting at 0 °C, liquid …
  if (!look.question && !look.small) {
    const span = xs.max - xs.min;
    let start = 0;
    for (let i = 1; i <= run.history.length; i++) {
      if (i < run.history.length && run.history[i][2] === run.history[start][2]) continue;
      const a = run.history[start];
      const b = run.history[i - 1];
      const name = a[2];
      if ((b[0] - a[0]) / 60 > span * 0.07) {
        const flat = name === "melting" || name === "freezing" || name === "boiling" || name === "condensing";
        const mid = (a[0] + b[0]) / 2 / 60;
        const T = (a[1] + b[1]) / 2;
        const label = flat ? `${name} at ${deg(T)} °C` : name;
        // A sloping stretch's name goes above it, on the side away from the line: left of a rise, right of a fall.
        const falling = b[1] < a[1];
        const align = flat ? "center" : falling ? "left" : "right";
        text(ctx, label, f.X(mid) + (flat ? 0 : falling ? 8 : -4), f.Y(T) - (flat ? 14 : 18), align, 14, look.screen ? "#8e0000" : INK, "700");
      }
      start = i;
    }
  }
  const last = run.history[run.history.length - 1];
  if (last) dot(ctx, f.X(last[0] / 60), f.Y(last[1]), 5, look.screen ? "#c62828" : INK, look.screen ? "#8e0000" : INK);
  if (look.small && !look.question) smallHeatNames(ctx, f, run, look);
}

function graphSize(look: Look, narrow: boolean): [number, number] {
  if (look.small) return [SMALL_GRAPH_W, SMALL_GRAPH_H];
  return narrow ? [NARROW_GRAPH_W, NARROW_GRAPH_H] : [GRAPH_W, GRAPH_H];
}

/** Where a phone's graph may write names: inside the plot. */
const plotArea = (f: Frame): Area => [f.left + 4, f.top + 4, f.right, f.bottom - 4];

/** The outline of the dot at a curve's end, for the names to keep clear of. */
const around = ([x, y]: Point): Point[] => [[x - 6, y - 6], [x + 6, y - 6], [x + 6, y + 6], [x - 6, y + 6], [x - 6, y - 6]];

/** Points along a level line across the plot, at these shares of its width. */
const across = (f: Frame, y: number, shares: number[]) => shares.map((u): Point => [f.left + u * (f.right - f.left), y]);

/** A phone: the stretches and the two points, named where the curve leaves room. */
function smallHeatNames(ctx: CanvasRenderingContext2D, f: Frame, run: HeatRun, look: Look) {
  const s = SUBSTANCES[run.substance];
  const curve = run.history.map(([t, T]): Point => [f.X(t / 60), f.Y(T)]);
  const points: Array<[string, number]> = [["melting", s.mp], ...(boils(s) ? [["boiling", s.bp] as [string, number]] : [])];
  const write = labeller(ctx, plotArea(f), [curve, ...points.map(([, T]) => across(f, f.Y(T), [0, 1])), ...curve.slice(-1).map(around)]);
  // Heating and cooling by turns would cover the graph with names: each is written once, at its first stretch.
  const named = new Set<string>();
  let start = 0;
  for (let i = 1; i <= run.history.length; i++) {
    if (i < run.history.length && run.history[i][2] === run.history[start][2]) continue;
    const first = start;
    const last = i - 1;
    start = i;
    const name = run.history[first][2];
    if (named.has(name) || curve[last][0] - curve[first][0] <= (f.right - f.left) * 0.07) continue;
    named.add(name);
    const at = [0.5, 0.3, 0.7].map((u) => curve[Math.round(first + u * (last - first))]);
    const flat = ["melting", "freezing", "boiling", "condensing"].includes(name);
    write(flat ? `${name} at ${deg(run.history[first][1])} °C` : name, at, 15, look.screen ? "#8e0000" : INK, "700");
  }
  for (const [what, T] of points) write(`${what} point ${deg(T)} °C`, across(f, f.Y(T), [0.85, 0.65, 0.45, 0.25, 0.1]), 14, DIM);
}

// ---------- Diffusion ----------

const BROMINE = ["#a0522d", "#5d2a10"] as [string, string];
const AIR = ["#cfe0ee", "#7f9db6"] as [string, string];
const INK_DOT = ["#6a1b9a", "#3a0a5a"] as [string, string];
const NH3 = ["#1e88e5", "#0d47a1"] as [string, string];
const HCL = ["#43a047", "#1b5e20"] as [string, string];

/** Where each set-up's container is drawn. */
const GASES_AT = { x: 120, y: 100 };
const INK_AT = { x: 300, y: 70 };
const TUBE_AT = { x: 100, y: 190 };

export function drawDiffusion(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look & { clock: number }) {
  U = look.big ? 1.7 : 1;
  if (look.small) {
    if (sim.setup === "gases") smallGases(ctx, sim, look);
    else if (sim.setup === "ink") smallInk(ctx, sim, look);
    else smallTube(ctx, sim, look);
  } else if (sim.setup === "gases") drawGases(ctx, sim, look);
  else if (sim.setup === "ink") drawInk(ctx, sim, look);
  else drawTube(ctx, sim, look);
}

function kinds(look: Look, a: [string, string], b: [string, string]): [[string, string], [string, string]] {
  return look.screen ? [a, b] : [["#444", INK], ["#fff", INK]];
}

function drawGases(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look) {
  const { x, y } = GASES_AT;
  gasContents(ctx, sim, x, y, look);
  if (!sim.open) {
    text(ctx, "partition", x + sim.w / 2, y - 30, "center", 14 * U, DIM);
  }
  text(ctx, "Bromine (brown)", x + sim.w / 4, y - 30, "center", 17 * U, INK, "700");
  text(ctx, look.screen ? "Air (pale blue)" : "Air (white)", x + (3 * sim.w) / 4, y - 30, "center", 17 * U, INK, "700");
  text(ctx, sim.open ? `t = ${formatNumber(sim.t, 0)} s` : "Lift the partition to start", PIC_W / 2, y + sim.h + 32, "center", 16 * U, DIM);
}

function gasContents(ctx: CanvasRenderingContext2D, sim: DiffusionSim, x: number, y: number, look: Look) {
  walls(ctx, x, y, sim.w, sim.h, look, true);
  const [br, air] = kinds(look, BROMINE, AIR);
  for (const p of sim.movers) dot(ctx, x + p.x, y + p.y, sim.r, p.kind === 0 ? br[0] : air[0], p.kind === 0 ? br[1] : air[1]);
  if (!sim.open) {
    ctx.strokeStyle = look.screen ? "#263238" : INK;
    ctx.lineWidth = 6;
    line(ctx, x + sim.w / 2, y - 18, x + sim.w / 2, y + sim.h + 2);
  }
}

function smallGases(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look) {
  const k = 456 / sim.w;
  const bottom = 66 + sim.h * k;
  ctx.save();
  ctx.translate(12, 66);
  ctx.scale(k, k);
  gasContents(ctx, sim, 0, 0, look);
  ctx.restore();
  if (!sim.open) text(ctx, "partition", 240, 43, "center", 15, DIM);
  text(ctx, "Bromine (brown)", 126, 18, "center", 18, INK, "700");
  text(ctx, look.screen ? "Air (pale blue)" : "Air (white)", 354, 18, "center", 18, INK, "700");
  text(ctx, sim.open ? `t = ${formatNumber(sim.t, 0)} s` : "Lift the partition to start", 240, bottom + 25, "center", 17, DIM);
}

function smallInk(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look & { clock: number }) {
  const k = 368 / sim.w;
  const bottom = 56 + sim.h * k;
  const middle = 56 + (sim.h / 2) * k;
  ctx.save();
  ctx.translate(14, 56);
  ctx.scale(k, k);
  inkContents(ctx, sim, 0, 0, look);
  ctx.restore();
  text(ctx, "Ink in water", 14, 24, "left", 19, INK, "700");
  text(ctx, `${formatNumber(sim.temperature, 0)} °C`, 382, 24, "right", 18, DIM);
  text(ctx, "halfway", 402, middle - 9, "left", 15, DIM);
  text(ctx, "down", 402, middle + 9, "left", 15, DIM);
  text(ctx, `t = ${formatNumber(sim.t, 0)} s`, 198, bottom + 26, "center", 17, DIM);
}

function inkContents(ctx: CanvasRenderingContext2D, sim: DiffusionSim, x: number, y: number, look: Look & { clock: number }) {
  walls(ctx, x, y, sim.w, sim.h, look, false);
  // The water's particles, close together and jostling (drawn behind the ink).
  const gap = 17;
  ctx.fillStyle = look.screen ? "#d9e9f7" : "#eee";
  ctx.strokeStyle = look.screen ? "#a9c6e0" : "#bbb";
  ctx.lineWidth = 1;
  let k = 0;
  for (let row = 0; row * gap * 0.87 < sim.h - 6; row++) {
    for (let col = 0; col * gap < sim.w - 6; col++) {
      k++;
      const px = 8 + col * gap + (row % 2) * (gap / 2) + 2.4 * Math.sin(look.clock * 5.3 + k * 1.7);
      const py = 8 + row * gap * 0.87 + 2.4 * Math.sin(look.clock * 4.1 + k * 2.3);
      if (px > sim.w - 6) continue;
      ctx.beginPath();
      ctx.arc(x + px, y + py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  const [ink] = kinds(look, INK_DOT, AIR);
  for (const p of sim.movers) dot(ctx, x + p.x, y + p.y, sim.r + 1, ink[0], ink[1]);
  ctx.strokeStyle = look.screen ? "#90a4ae" : "#999";
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.2;
  line(ctx, x - 14, y + sim.h / 2, x + sim.w + 14, y + sim.h / 2);
  ctx.setLineDash([]);
}

function drawInk(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look & { clock: number }) {
  const { x, y } = INK_AT;
  inkContents(ctx, sim, x, y, look);
  if (!look.big) text(ctx, "halfway down", x + sim.w + 20, y + sim.h / 2, "left", 13, DIM);
  text(ctx, "Ink in water", x - 30, y + 20, "right", 17 * U, INK, "700");
  text(ctx, `${formatNumber(sim.temperature, 0)} °C`, x - 30, y + 20 + 26 * U, "right", 15 * U, DIM);
  text(ctx, `t = ${formatNumber(sim.t, 0)} s`, PIC_W / 2, y + sim.h + 32, "center", 16 * U, DIM);
}

function drawTube(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look) {
  const { x, y } = TUBE_AT;
  // The glass tube.
  ctx.fillStyle = look.screen ? "#f4f8fb" : "#fff";
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 3, sim.w + 12, sim.h + 6, 10);
  ctx.fill();
  ctx.stroke();
  // The cotton wool at each end.
  for (const end of [0, 1]) {
    const cx = end === 0 ? x + WOOL / 2 - 2 : x + sim.w - WOOL / 2 + 2;
    for (let i = 0; i < 5; i++) dot(ctx, cx + Math.sin(i * 2.1) * 5, y + 7 + i * 7.5, 8, "#fff", look.screen ? "#b0bec5" : INK, 1);
  }
  const [nh3, hcl] = kinds(look, NH3, HCL);
  const airColour = look.screen ? ["#e3e9ee", "#b8c4ce"] : ["#fff", "#999"];
  for (const p of sim.movers) {
    if (p.kind === 2) dot(ctx, x + p.x, y + p.y, sim.r - 1, airColour[0], airColour[1], 0.8);
  }
  for (const p of sim.movers) {
    if (p.kind === 2) continue;
    const c = p.kind === 0 ? nh3 : hcl;
    dot(ctx, x + p.x, y + p.y, sim.r, c[0], c[1]);
  }
  // NH₄Cl on the walls: a white solid.
  for (const d of sim.deposits) dot(ctx, x + d.x, d.top ? y + 4 : y + sim.h - 4, 4.5, "#fff", look.screen ? "#78909c" : INK, 1);
  // A ruler under the tube: 1 m, every 10 cm.
  const ry = y + sim.h + 22;
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 1.2;
  line(ctx, x, ry, x + sim.w, ry);
  for (let cm = 0; cm <= 100; cm += 10) {
    const tx = x + (cm / 100) * sim.w;
    line(ctx, tx, ry, tx, ry + 8);
    if (cm % (look.big ? 50 : 20) === 0) text(ctx, `${cm} cm`, tx, ry + 22 * U, "center", 13 * U, DIM);
  }
  text(ctx, "NH₃", x, y - 60, "left", 20 * U, look.screen ? NH3[1] : INK, "700");
  text(ctx, "HCl", x + sim.w, y - 60, "right", 20 * U, look.screen ? HCL[1] : INK, "700");
  if (!look.big) {
    text(ctx, "cotton wool soaked in ammonia solution", x, y - 32, "left", 14, DIM);
    text(ctx, "cotton wool soaked in concentrated hydrochloric acid", x + sim.w, y - 32, "right", 14, DIM);
  }
  const ring = ringAt(sim);
  if (ring !== null && !look.question) {
    const rx = x + ring * sim.w;
    ctx.strokeStyle = look.screen ? "#37474f" : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1.5;
    line(ctx, rx, ry + 34 * U, rx, y + sim.h + 6);
    text(ctx, `the white ring of NH₄Cl, ${formatNumber(ring * 100, 0)} cm from the NH₃ end`, rx, ry + 50 * U, "center", 15 * U, INK, "700");
  }
  // The key.
  const ky = PIC_H - 34;
  const key: Array<[string, [string, string]]> = [
    ["ammonia, NH₃", nh3],
    ["hydrogen chloride, HCl", hcl],
    ["air", airColour as [string, string]],
    ["ammonium chloride, NH₄Cl", ["#fff", look.screen ? "#78909c" : INK]],
  ];
  if (!look.big) {
    let kx = 160;
    for (const [label, c] of key) {
      dot(ctx, kx, ky, 6, c[0], c[1]);
      text(ctx, label, kx + 12, ky, "left", 14, DIM);
      kx += 52 + label.length * 7.2;
    }
  }
  text(ctx, `t = ${formatNumber(sim.t, 0)} s`, x + sim.w, ry + 50 * U + (ring !== null && !look.question ? 26 * U : 0), "right", 15 * U, DIM);
}

function smallTube(ctx: CanvasRenderingContext2D, sim: DiffusionSim, look: Look) {
  // The tube is drawn taller for its length than a laptop's, so that its particles can be seen.
  const x = 16;
  const y = 134;
  const w = 448;
  const kx = w / sim.w;
  const ky = 48 / sim.h;
  const k = 0.75;
  const at = (p: { x: number; y: number }): [number, number] => [x + p.x * kx, y + p.y * ky];
  ctx.fillStyle = look.screen ? "#f4f8fb" : "#fff";
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x - 5, y - 3, w + 10, sim.h * ky + 6, 10);
  ctx.fill();
  ctx.stroke();
  for (const cx of [x + (WOOL / 2 - 2) * kx, x + w - (WOOL / 2 - 2) * kx])
    for (let i = 0; i < 5; i++) dot(ctx, cx + Math.sin(i * 2.1) * 3, y + (7 + i * 7.5) * ky, 6, "#fff", look.screen ? "#b0bec5" : INK, 1);
  const [nh3, hcl] = kinds(look, NH3, HCL);
  const airColour: [string, string] = look.screen ? ["#e3e9ee", "#b8c4ce"] : ["#fff", "#999"];
  for (const p of sim.movers) if (p.kind === 2) dot(ctx, ...at(p), (sim.r - 1) * k, airColour[0], airColour[1], 0.8);
  for (const p of sim.movers) {
    if (p.kind === 2) continue;
    const c = p.kind === 0 ? nh3 : hcl;
    dot(ctx, ...at(p), sim.r * k, c[0], c[1]);
  }
  for (const d of sim.deposits) dot(ctx, x + d.x * kx, d.top ? y + 4 : y + sim.h * ky - 4, 4, "#fff", look.screen ? "#78909c" : INK, 1);
  const ry = y + sim.h * ky + 14;
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 1.2;
  line(ctx, x, ry, x + w, ry);
  for (let cm = 0; cm <= 100; cm += 10) {
    const tx = x + (cm / 100) * w;
    line(ctx, tx, ry, tx, ry + 8);
    if (cm % 20 === 0) text(ctx, `${cm} cm`, tx, ry + 22, cm === 0 ? "left" : cm === 100 ? "right" : "center", 15, DIM);
  }
  text(ctx, "NH₃", x, 18, "left", 21, look.screen ? NH3[1] : INK, "700");
  text(ctx, "HCl", x + w, 18, "right", 21, look.screen ? HCL[1] : INK, "700");
  ["cotton wool soaked in", "ammonia solution"].forEach((l, i) => text(ctx, l, x, 44 + i * 19, "left", 15, DIM));
  ["cotton wool soaked in", "concentrated hydrochloric acid"].forEach((l, i) => text(ctx, l, x + w, 44 + i * 19, "right", 15, DIM));
  const ring = ringAt(sim);
  if (ring !== null && !look.question) {
    const rx = x + ring * w;
    ctx.strokeStyle = look.screen ? "#37474f" : INK;
    ctx.lineWidth = 1.5;
    line(ctx, rx, 118, rx, y - 4);
    const mid = Math.min(x + w - 100, Math.max(x + 100, rx));
    text(ctx, "the white ring of NH₄Cl,", mid, 90, "center", 16, INK, "700");
    text(ctx, `${formatNumber(ring * 100, 0)} cm from the NH₃ end`, mid, 109, "center", 16, INK, "700");
  }
  // The key, two by two.
  const key: Array<[string, [string, string]]> = [
    ["ammonia, NH₃", nh3],
    ["hydrogen chloride, HCl", hcl],
    ["air", airColour],
    ["ammonium chloride, NH₄Cl", ["#fff", look.screen ? "#78909c" : INK]],
  ];
  key.forEach(([label, c], i) => {
    const kxAt = 22 + (i % 2) * 222;
    const kyAt = ry + 50 + Math.floor(i / 2) * 24;
    dot(ctx, kxAt, kyAt, 6, c[0], c[1]);
    text(ctx, label, kxAt + 13, kyAt, "left", 15, DIM);
  });
  text(ctx, `t = ${formatNumber(sim.t, 0)} s`, x + w, ry + 108, "right", 16, DIM);
}

/** The share on the far side against time: rising to half as it mixes. */
export function drawDiffusionGraph(
  ctx: CanvasRenderingContext2D,
  sim: DiffusionSim,
  held: { history: Array<[number, number]>; label: string } | null,
  look: Look & { values: boolean },
  narrow = false,
) {
  U = 1;
  if (look.small) narrow = true;
  const [W, H] = graphSize(look, narrow);
  const longest = Math.max(30, sim.t, held?.history[held.history.length - 1]?.[0] ?? 0);
  const xs = niceScale(0, longest, true, narrow ? 5 : 8);
  // Evenly mixed is 50 %, and by chance more: on a phone the highest readings stay clear of the axis's name too.
  const ys = { min: 0, max: look.small ? 70 : 60, step: 10 };
  const f = look.small ? frame(54, W - 52, 32, H - 64, xs, ys) : frame(narrow ? 78 : 96, W - 60, 56, H - 64, xs, ys);
  const what = sim.setup === "gases" ? "bromine particles on the right (%)" : "ink particles in the bottom half (%)";
  drawAxes(ctx, f, { xLabel: "time (s)", yLabel: what, values: look.values, screen: look.screen });
  ctx.strokeStyle = look.screen ? "#b0bec5" : "#999";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 5]);
  line(ctx, f.left, f.Y(50), f.right, f.Y(50));
  ctx.setLineDash([]);
  // At the left, where the curves are still low: the end labels sit at the right.
  if (!look.small) text(ctx, "evenly mixed", f.left + 10, f.Y(50) - 12, "left", 13, DIM);
  if (look.small) ctx.lineJoin = "round"; // a sharp corner would stick out far past its reading
  if (held) {
    plot(ctx, f, held.history.map(([t, s]) => [t, s * 100] as [number, number]), look.screen ? "#90a4ae" : "#777", 2.2, [7, 5]);
    const last = held.history[held.history.length - 1];
    if (last && !look.small) text(ctx, held.label, f.X(Math.min(last[0], xs.max)) - 4, f.Y(last[1] * 100) + 16, "right", 13, DIM);
  }
  if (sim.open) {
    const colour = look.screen ? (sim.setup === "gases" ? BROMINE[0] : INK_DOT[0]) : INK;
    plot(ctx, f, sim.history.map(([t, s]) => [t, s * 100] as [number, number]), colour, 2.6);
    const last = sim.history[sim.history.length - 1];
    if (last) {
      dot(ctx, f.X(last[0]), f.Y(last[1] * 100), 5, colour, look.screen ? "#333" : INK);
      if (held && !look.small) text(ctx, `now (${formatNumber(sim.temperature, 0)} °C)`, f.X(last[0]) + 8, f.Y(last[1] * 100) - 14, "left", 13, DIM);
    }
  }
  if (!look.small) return;
  ctx.lineJoin = "miter";
  // A phone: the names stand still outside the plot. Beside a jagged curve they would hop about as it grows.
  text(ctx, "evenly", f.right + 6, f.Y(50) - 8, "left", 14, DIM);
  text(ctx, "mixed", f.right + 6, f.Y(50) + 8, "left", 14, DIM);
  if (!held) return;
  const y = f.bottom + 34;
  ctx.strokeStyle = look.screen ? "#90a4ae" : "#777";
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 5]);
  line(ctx, 8, y, 34, y);
  ctx.setLineDash([]);
  text(ctx, held.label, 40, y, "left", 14, INK);
  if (!sim.open || !sim.history.length) return;
  ctx.font = `400 14px ${FONT}`;
  const x = 40 + ctx.measureText(held.label).width + 16;
  ctx.strokeStyle = look.screen ? (sim.setup === "gases" ? BROMINE[0] : INK_DOT[0]) : INK;
  ctx.lineWidth = 2.6;
  line(ctx, x, y, x + 24, y);
  text(ctx, `now (${formatNumber(sim.temperature, 0)} °C)`, x + 30, y, "left", 14, INK);
}

// ---------- Gas pressure ----------

/** The syringe's drawing scale and place. */
const S = 0.85;
const BARREL = { x: 230, y: 150 };

/** A phone's: the same syringe, shorter, with the gauge under it. */
const SMALL_S = 0.62;
const SMALL_BARREL = { x: 30, y: 56 };
const syringe = (small: boolean) => (small ? { s: SMALL_S, ...SMALL_BARREL } : { s: S, ...BARREL });

/** The plunger's x on the picture, for this volume (cm³). */
export function plungerX(volume: number, small = false): number {
  const at = syringe(small);
  return at.x + lengthFor(volume) * at.s;
}

/** The volume (cm³) with the plunger at x on the picture. */
export function volumeAtX(x: number, small = false): number {
  const at = syringe(small);
  return ((x - at.x) / (GAS_L * at.s)) * V_FULL;
}

/** Is (x, y) on the plunger or its rod, where it can be dragged? */
export function onPlunger(x: number, y: number, volume: number, small = false): boolean {
  const at = syringe(small);
  // A finger needs more room than a mouse.
  return x > plungerX(volume, small) - (small ? 34 : 24) && y > at.y - 40 && y < at.y + GAS_H * at.s + 40;
}

export function drawPressure(ctx: CanvasRenderingContext2D, sim: PressureSim, look: Look) {
  U = look.big ? 1.6 : 1;
  const small = !!look.small;
  const { x, y, s: k } = syringe(small);
  const bw = GAS_L * k;
  const bh = GAS_H * k;
  const inside = lengthFor(sim.volume) * k;
  // The barrel, with its scale in cm³.
  const warm = (sim.temperature - 25) / 75;
  ctx.fillStyle = look.screen ? (warm > 0 ? `rgba(255, 112, 67, ${0.12 * warm})` : `rgba(100, 181, 246, ${-0.16 * warm})`) : "#fff";
  ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = look.screen ? "#fafcfd" : "#fff";
  ctx.fillRect(x, y, inside, bh);
  ctx.strokeStyle = look.screen ? WALL : INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x - 1.5, y - 1.5, bw + 3, bh + 3);
  ctx.lineWidth = 1.2;
  for (let v = 0; v <= V_FULL; v += 10) {
    const tx = x + (v / V_FULL) * bw;
    line(ctx, tx, y - 1, tx, y - (v % 50 === 0 ? 14 : 8));
    if (v % (look.big ? 50 : 20) === 0) text(ctx, `${v}`, tx, y - (small ? 28 : 26 * U), "center", small ? 16 : 13 * U, DIM);
  }
  if (!look.big) text(ctx, "cm³", x + bw + (small ? 22 : 14), y - (small ? 28 : 26), "left", small ? 16 : 13, DIM);
  // The particles.
  const fill = look.screen ? ["#ff8a3d", "#b34a00"] : ["#bbb", INK];
  for (const d of sim.dots) dot(ctx, x + d.x * k, y + d.y * k, GAS_R * k + 0.5, fill[0], fill[1]);
  // The plunger and its rod.
  const px = x + inside;
  ctx.fillStyle = look.screen ? "#78909c" : "#ddd";
  ctx.strokeStyle = look.screen ? "#37474f" : INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(px, y, 12, bh);
  ctx.strokeRect(px, y, 12, bh);
  const end = small ? Math.min(SMALL_PIC_W - 22, px + 155) : Math.min(PIC_W - 24, px + 250);
  ctx.fillStyle = look.screen ? "#b0bec5" : "#eee";
  ctx.fillRect(px + 12, y + bh / 2 - 7, end - px - 12, 14);
  ctx.strokeRect(px + 12, y + bh / 2 - 7, end - px - 12, 14);
  const grip = small ? 80 : 92;
  ctx.fillRect(end, y + bh / 2 - grip / 2, 12, grip);
  ctx.strokeRect(end, y + bh / 2 - grip / 2, 12, grip);
  if (small) return smallGauge(ctx, sim, y + bh / 2, look);
  // The nozzle, to the gauge.
  const gauge = { x: 110, y: y + bh / 2, r: 78 };
  ctx.fillStyle = look.screen ? "#cfd8dc" : "#eee";
  ctx.fillRect(gauge.x + gauge.r - 4, y + bh / 2 - 6, x - gauge.x - gauge.r + 4, 12);
  ctx.strokeRect(gauge.x + gauge.r - 4, y + bh / 2 - 6, x - gauge.x - gauge.r + 4, 12);
  drawGauge(ctx, gauge.x, gauge.y, gauge.r, sim.reading, look);
  text(ctx, `${formatNumber(sim.temperature, 0)} °C`, x + bw / 2, y + bh + 34 * U, "center", 18 * U, INK, "700");
  if (!look.big) text(ctx, `${sim.dots.length} particles`, x + bw / 2, y + bh + 60, "center", 14, DIM);
}

/** A phone: a tube from the nozzle down to the gauge, with the temperature and the number of particles beside it. */
function smallGauge(ctx: CanvasRenderingContext2D, sim: PressureSim, from: number, look: Look) {
  const gauge = { x: 130, y: 320, r: 90 };
  ctx.lineJoin = "round";
  const tube: Array<[string, number]> = [
    [look.screen ? "#37474f" : INK, 13],
    [look.screen ? "#cfd8dc" : "#eee", 10],
  ];
  for (const [colour, width] of tube) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(SMALL_BARREL.x - 2, from);
    ctx.lineTo(14, from);
    ctx.lineTo(14, gauge.y);
    ctx.lineTo(gauge.x - gauge.r, gauge.y);
    ctx.stroke();
  }
  ctx.lineJoin = "miter";
  drawGauge(ctx, gauge.x, gauge.y, gauge.r, sim.reading, look);
  text(ctx, `${formatNumber(sim.temperature, 0)} °C`, 350, gauge.y - 18, "center", 24, INK, "700");
  text(ctx, `${sim.dots.length} particles`, 350, gauge.y + 18, "center", 17, DIM);
}

/** Writing with a white edge, readable over a line. */
function haloText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number) {
  ctx.font = `400 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fff";
  ctx.strokeText(s, x, y);
  text(ctx, s, x, y, "center", size, DIM);
}

function drawGauge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kPa: number, look: Look) {
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = look.screen ? "#37474f" : INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // From 225° (0 kPa) round clockwise to −45° (the top of the scale).
  const angle = (v: number) => ((225 - (270 * Math.min(v, GAUGE_MAX * 1.04)) / GAUGE_MAX) * Math.PI) / 180;
  ctx.lineWidth = 1.4;
  for (let v = 0; v <= GAUGE_MAX; v += 20) {
    const a = angle(v);
    const long = v % 100 === 0;
    line(ctx, cx + Math.cos(a) * (r - 6), cy - Math.sin(a) * (r - 6), cx + Math.cos(a) * (r - (long ? 18 : 11)), cy - Math.sin(a) * (r - (long ? 18 : 11)));
  }
  if (!look.question) {
    const a = angle(kPa);
    ctx.strokeStyle = look.screen ? "#c62828" : INK;
    ctx.lineWidth = 3;
    line(ctx, cx, cy, cx + Math.cos(a) * (r - 14), cy - Math.sin(a) * (r - 14));
  }
  // The numbers over the needle, each with a white edge, so the needle never hides one.
  const size = look.small ? 15 : 12 * (look.big ? 1.3 : 1);
  for (let v = 0; v <= GAUGE_MAX; v += look.big ? 200 : 100) {
    const a = angle(v);
    haloText(ctx, `${v}`, cx + Math.cos(a) * (r - 32), cy - Math.sin(a) * (r - 32), size);
  }
  haloText(ctx, "kPa", cx, cy + r * 0.42, look.small ? 15 : 13 * (look.big ? 1.3 : 1));
  dot(ctx, cx, cy, 6, look.screen ? "#37474f" : INK, look.screen ? "#37474f" : INK);
}

/** The pressure against time: each change a step. */
export function drawPressureGraph(ctx: CanvasRenderingContext2D, sim: PressureSim, look: Look & { values: boolean }, narrow = false) {
  U = 1;
  if (look.small) narrow = true;
  const [W, H] = graphSize(look, narrow);
  const from = Math.max(0, sim.t - 60);
  const xs = niceScale(from, Math.max(from + 60, sim.t), false, narrow ? 5 : 8);
  const top = Math.max(150, ...sim.history.map((h) => h[1]));
  const ys = niceScale(0, top * 1.1, true, 6);
  const f = look.small ? frame(54, W - 28, 32, H - 64, xs, ys) : frame(narrow ? 78 : 96, W - 60, 56, H - 64, xs, ys);
  drawAxes(ctx, f, { xLabel: "time (s)", yLabel: "pressure (kPa)", values: look.values, screen: look.screen });
  if (look.question) return;
  const colour = look.screen ? "#e65100" : INK;
  plot(ctx, f, sim.history.filter((h) => h[0] >= xs.min), colour, 2.6);
  const last = sim.history[sim.history.length - 1];
  if (last) dot(ctx, f.X(last[0]), f.Y(last[1]), 5, colour, look.screen ? "#333" : INK);
}
