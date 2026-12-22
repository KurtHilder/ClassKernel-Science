// Gas Laws' pictures: the apparatus (a syringe of gas in a water bath, sealed
// to a pressure sensor, with its particles moving) and the graph of the
// readings with a line of best fit. Drawn in scene units, so the same code
// paints the screen and the 300 dpi PNG.

import { formatNumber } from "../numbers";
import { niceScale } from "../scale";
import { INK, arrow, line, richText, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import { ATMOSPHERE, CAPACITY, GasParams, GasState, GraphKind, KELVIN, Law, Reading, absoluteZero, fitInverse, fitLine, graphAxes, pressureOf, volumeOf } from "./gasModel";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 460;
/** The graph in teacher mode's panel: fewer, bigger numbers. */
export const SMALL_W = 420;
export const SMALL_H = 330;

const C = { gas: "rgba(144, 202, 249, 0.35)", particle: "#323276", fit: "#2e7d32", point: "#323276", now: "#d1ad53", theory: "#b0bec5", mercury: "#d32f2f", tube: "#78909c" };

export interface Look {
  screen: boolean;
  question: boolean;
  particles: boolean;
}

/** A particle's place in the gas, as fractions of its width and height (0 to 1). */
export interface Particle {
  u: number;
  v: number;
  du: number;
  dv: number;
}

// The syringe: its barrel's inside, and 2 units a cm³ from its sealed end up.
const BARREL = { left: 255, right: 355, zero: 440 };
const PER_CM3 = 2;
const ROD = 210;
const THERMO = { x: 160, zero: 450, perDeg: 2.6 };
const BEAKER = { left: 100, right: 500, rim: 150, water: 250, bottom: 520 };

/** The plunger's face, scene y, for a volume in cm³. */
export function plungerY(V: number): number {
  return BARREL.zero - Math.min(CAPACITY, V) * PER_CM3;
}

function mix(a: string, b: string, k: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((x, i) => Math.round(x + (pb[i] - x) * k)).join(",")})`;
}

const VARIABLES: Record<Law, { changed: string; measured: string; same: string; how: string; law: string; also: string }> = {
  boyle: { changed: "volume", measured: "pressure", same: "temperature, amount of gas", how: "The water bath keeps the temperature; the sealed syringe keeps the amount.", law: "pV = constant", also: "p ∝ 1/V" },
  charles: { changed: "temperature", measured: "volume", same: "pressure, amount of gas", how: "The plunger slides freely, so the pressure stays at atmospheric.", law: "V/T = constant", also: "V ∝ T (in kelvin)" },
  pressure: { changed: "temperature", measured: "pressure", same: "volume, amount of gas", how: "The plunger is clamped, so the volume can't change.", law: "p/T = constant", also: "p ∝ T (in kelvin)" },
};

/** Wrap text to a width, line by line, at a size. */
function wrap(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, width: number, size: number, colour: string, lead = 1.3): number {
  ctx.font = `400 ${size}px Arial, Helvetica, sans-serif`;
  const words = s.split(" ");
  let lineText = "";
  let yy = y;
  for (const w of words) {
    const next = lineText ? `${lineText} ${w}` : w;
    if (ctx.measureText(next).width > width && lineText) {
      text(ctx, lineText, x, yy, "left", size, colour);
      lineText = w;
      yy += size * lead;
    } else lineText = next;
  }
  if (lineText) text(ctx, lineText, x, yy, "left", size, colour);
  return yy + size * lead;
}

export function drawApparatus(ctx: CanvasRenderingContext2D, g: GasParams, s: GasState, particles: Particle[], look: Look) {
  const ink = INK;
  const scr = look.screen;
  const warm = (s.theta - 0) / 100;

  // The hot plate, glowing as the bath warms.
  ctx.fillStyle = scr ? "#eceff1" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.fillRect(80, BEAKER.bottom + 4, 440, 40);
  ctx.strokeRect(80, BEAKER.bottom + 4, 440, 40);
  ctx.fillStyle = scr ? mix("#b0bec5", "#e64a19", Math.max(0, warm)) : "#ddd";
  ctx.fillRect(110, BEAKER.bottom + 4, 380, 7);
  ctx.beginPath();
  ctx.arc(470, BEAKER.bottom + 28, 9, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, "hot plate", 125, BEAKER.bottom + 28, "left", 14, scr ? "#455a64" : ink);

  // The bath's water. (Its temperature shows on the thermometer and in the hot plate's glow.)
  ctx.fillStyle = scr ? "#dcefff" : "#f2f2f2";
  ctx.fillRect(BEAKER.left, BEAKER.water, BEAKER.right - BEAKER.left, BEAKER.bottom - BEAKER.water);
  ctx.strokeStyle = scr ? "#64b5f6" : "#999";
  ctx.lineWidth = 1.5;
  line(ctx, BEAKER.left, BEAKER.water, BEAKER.right, BEAKER.water);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(BEAKER.left - 8, BEAKER.rim);
  ctx.lineTo(BEAKER.left, BEAKER.rim + 6);
  ctx.lineTo(BEAKER.left, BEAKER.bottom);
  ctx.lineTo(BEAKER.right, BEAKER.bottom);
  ctx.lineTo(BEAKER.right, BEAKER.rim + 6);
  ctx.lineTo(BEAKER.right + 8, BEAKER.rim);
  ctx.stroke();
  text(ctx, "water bath", BEAKER.right - 12, BEAKER.bottom - 18, "right", 14, scr ? "#455a64" : ink);

  // The thermometer.
  const tTop = THERMO.zero - 100 * THERMO.perDeg - 18;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(THERMO.x - 7, tTop, 14, 480 - tTop, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = scr ? C.mercury : "#555";
  ctx.beginPath();
  ctx.arc(THERMO.x, 484, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const colTop = THERMO.zero - s.theta * THERMO.perDeg;
  ctx.fillRect(THERMO.x - 3, colTop, 6, 484 - colTop);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  for (let d = 0; d <= 100; d += 10) {
    const y = THERMO.zero - d * THERMO.perDeg;
    line(ctx, THERMO.x - 7, y, THERMO.x - (d % 50 === 0 ? 15 : 11), y);
    if (d % 20 === 0) text(ctx, `${d}`, THERMO.x - 18, y, "right", 12, ink);
  }
  text(ctx, "°C", THERMO.x - 18, tTop - 2, "right", 12, ink);

  // The tube from the syringe's nozzle, out of the bath and to the sensor.
  ctx.strokeStyle = scr ? C.tube : "#666";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(305, 466);
  ctx.lineTo(305, 492);
  ctx.lineTo(482, 492);
  ctx.lineTo(482, 118);
  ctx.lineTo(600, 118);
  ctx.stroke();
  ctx.strokeStyle = scr ? "#cfd8dc" : "#ccc";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.lineJoin = "miter";

  // The syringe: the gas (with its particles), the barrel, its scale and the plunger.
  const yP = plungerY(s.V);
  ctx.fillStyle = scr ? C.gas : "#f4f4f4";
  ctx.fillRect(BARREL.left, yP, BARREL.right - BARREL.left, BARREL.zero - yP);
  if (look.particles) {
    const top = yP + 6;
    const h = BARREL.zero - 6 - top;
    const w = BARREL.right - BARREL.left - 12;
    ctx.fillStyle = scr ? C.particle : ink;
    for (const p of particles) {
      ctx.beginPath();
      ctx.arc(BARREL.left + 6 + p.u * w, top + p.v * h, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const barrelTop = plungerY(CAPACITY) - 12;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(BARREL.left, barrelTop);
  ctx.lineTo(BARREL.left, BARREL.zero);
  ctx.lineTo(297, BARREL.zero + 14);
  ctx.lineTo(297, 466);
  ctx.moveTo(BARREL.right, barrelTop);
  ctx.lineTo(BARREL.right, BARREL.zero);
  ctx.lineTo(313, BARREL.zero + 14);
  ctx.lineTo(313, 466);
  ctx.stroke();
  // The finger grip.
  line(ctx, BARREL.left - 22, barrelTop, BARREL.right + 22, barrelTop);
  ctx.lineWidth = 1;
  for (let v = 0; v <= CAPACITY; v += 5) {
    const y = plungerY(v);
    line(ctx, BARREL.right, y, BARREL.right - (v % 10 === 0 ? 14 : 7), y);
    if (v % 20 === 0 && v > 0) text(ctx, `${v}`, BARREL.right + 6, y, "left", 12, ink);
  }
  text(ctx, "cm³", BARREL.right + 6, barrelTop - 10, "left", 12, ink);
  // The plunger: its seal, its rod and the handle.
  ctx.fillStyle = scr ? "#37474f" : "#444";
  ctx.fillRect(BARREL.left + 1, yP - 12, BARREL.right - BARREL.left - 2, 12);
  ctx.fillStyle = scr ? "#eceff1" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  const yH = yP - ROD;
  ctx.fillRect(298, yH, 14, ROD - 12);
  ctx.strokeRect(298, yH, 14, ROD - 12);
  ctx.fillRect(245, yH - 10, 120, 10);
  ctx.strokeRect(245, yH - 10, 120, 10);

  // What holds the plunger: a hand for Boyle, free for Charles, a clamp for the pressure law.
  const tag = scr ? "#455a64" : ink;
  if (g.law === "boyle") {
    ctx.strokeStyle = scr ? "#323276" : ink;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.5;
    arrow(ctx, 390, yH + 6, 390, yH - 30, 10);
    arrow(ctx, 390, yH + 6, 390, yH + 42, 10);
    text(ctx, "push or pull", 400, yH + 6, "left", 14, tag);
  } else if (g.law === "charles") {
    text(ctx, "slides freely", 380, yH - 4, "left", 14, tag);
    text(ctx, `p = ${formatNumber(ATMOSPHERE, 1)} kPa`, 380, yH + 14, "left", 14, tag);
  } else {
    ctx.fillStyle = scr ? "#546e7a" : "#555";
    ctx.fillRect(282, yH + 40, 46, 16);
    ctx.fillRect(328, yH + 44, 72, 8);
    text(ctx, "clamped", 406, yH + 48, "left", 14, tag);
  }

  // The pressure sensor.
  ctx.fillStyle = scr ? "#263238" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(600, 70, 300, 120, 12);
  ctx.fill();
  ctx.stroke();
  text(ctx, "pressure sensor", 750, 56, "center", 15, scr ? "#455a64" : ink);
  text(ctx, formatNumber(s.p, 1), 840, 128, "right", 54, scr ? "#b9f6ca" : ink, "700");
  text(ctx, "kPa", 850, 140, "left", 20, scr ? "#b9f6ca" : ink);

  // The variables, in the practical's words, and the law (hidden in Question mode).
  const v = VARIABLES[g.law];
  let y = 236;
  const label = (k: string, val: string) => {
    richText(ctx, k, 600, y, "left", 16, scr ? "#546e7a" : ink, "700");
    y = wrap(ctx, val, 600, y + 22, 370, 17, ink) + 6;
  };
  label("Independent variable", `the ${v.changed} (you set it)`);
  label("Dependent variable", `the ${v.measured} (you read it)`);
  label("Controlled variables", v.same);
  y = wrap(ctx, v.how, 600, y, 370, 15, scr ? "#455a64" : ink);
  if (!look.question) {
    text(ctx, v.law, 600, 520, "left", 32, scr ? "#323276" : ink, "700");
    text(ctx, v.also, 600, 556, "left", 18, scr ? "#455a64" : ink);
  }
}

/** Move the particles on by `dt` seconds, faster in a warmer gas (speed ∝ √T). */
export function stepParticles(ps: Particle[], T: number, V: number, dt: number) {
  const k = Math.sqrt(T / 298);
  // The gas region is ~100 units wide and 2V units tall: a fraction of its height is a longer way in a bigger gas.
  const across = 0.9 * k * dt;
  const down = (0.9 * k * dt * 50) / Math.max(10, V);
  for (const p of ps) {
    p.u += p.du * across;
    p.v += p.dv * down;
    if (p.u < 0) (p.u = -p.u), (p.du = Math.abs(p.du));
    if (p.u > 1) (p.u = 2 - p.u), (p.du = -Math.abs(p.du));
    if (p.v < 0) (p.v = -p.v), (p.dv = Math.abs(p.dv));
    if (p.v > 1) (p.v = 2 - p.v), (p.dv = -Math.abs(p.dv));
  }
}

// ---------- the graph ----------

export interface GraphData {
  law: Law;
  kind: GraphKind;
  readings: Reading[];
  state: GasState;
  params: GasParams;
  /** The ideal gas's own line, faint. */
  theory: boolean;
}

export function drawGraph(ctx: CanvasRenderingContext2D, d: GraphData, look: Look & { values: boolean }, small = false) {
  const [W, H] = small ? [SMALL_W, SMALL_H] : [GRAPH_W, GRAPH_H];
  const ax = graphAxes(d.law, d.kind);
  const pts: Array<[number, number]> = d.readings.map((r) => [ax.x(r), ax.y(r)]);
  const nowPt: [number, number] = [ax.x(d.state), ax.y(d.state)];
  const T = d.state.T;

  // The ideal gas's line through the whole range the apparatus can reach.
  const ideal: Array<[number, number]> = [];
  if (d.law === "boyle") {
    for (let V = 10; V <= CAPACITY; V += 1) {
      const p = pressureOf(d.params.n, T, V);
      ideal.push([d.kind === "first" ? V : 1 / V, p]);
    }
  } else {
    for (let th = -273; th <= 100; th += 1) {
      const TT = th + KELVIN;
      const y = d.law === "charles" ? volumeOf(d.params.n, TT, ATMOSPHERE) : pressureOf(d.params.n, TT, d.params.volume);
      ideal.push([ax.celsius ? th : TT, y]);
    }
  }

  // Scales: from zero, with the readings and the gas now comfortably inside.
  const ys = [...pts.map((p) => p[1]), nowPt[1]];
  const yHi = Math.max(...ys) * 1.15;
  const yScale = niceScale(0, yHi, true, small ? 4 : 6);
  let xScale;
  if (d.law === "boyle") xScale = d.kind === "first" ? niceScale(0, CAPACITY, true, small ? 4 : 10) : niceScale(0, Math.max(...pts.map((p) => p[0]), nowPt[0]) * 1.1, true, small ? 4 : 8);
  else xScale = ax.celsius ? { min: -300, max: 100, step: small ? 100 : 50 } : niceScale(0, 400, true, small ? 4 : 8);

  const left = small ? 62 : 90;
  const right = W - (small ? 34 : 50);
  const top = small ? 34 : 46;
  const bottom = H - (small ? 50 : 62);
  const f = frame(left, right, top, bottom, xScale, yScale);
  drawAxes(ctx, f, { xLabel: ax.xLabel, yLabel: ax.yLabel, values: look.values, screen: look.screen });

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top - 4, right - left, bottom - top + 8);
  ctx.clip();
  if (d.theory && !look.question) plot(ctx, f, ideal.filter(([, y]) => y <= yScale.max * 1.05), look.screen ? C.theory : "#999", 2, [4, 5]);

  // The line of best fit through the readings, extended (dashed) back to the axis.
  let zero: number | null = null;
  if (!look.question) {
    const ink = look.screen ? C.fit : INK;
    if (ax.straight && pts.length >= 2) {
      const fit = fitLine(pts);
      if (fit) {
        const xs = pts.map((p) => p[0]);
        const lo = Math.min(...xs);
        const hi = Math.max(...xs);
        plot(ctx, f, [[lo, fit.m * lo + fit.c], [hi, fit.m * hi + fit.c]], ink, 2.4);
        if (ax.celsius) {
          zero = absoluteZero(pts);
          if (zero !== null && zero > xScale.min) plot(ctx, f, [[zero, 0], [lo, fit.m * lo + fit.c]], ink, 2, [7, 6]);
        } else {
          // Through the origin, as the law says (T in K, or 1/V).
          plot(ctx, f, [[0, fit.c], [lo, fit.m * lo + fit.c]], ink, 2, [7, 6]);
        }
      }
    } else if (!ax.straight && pts.length >= 2) {
      const k = fitInverse(pts);
      if (k) {
        const curve: Array<[number, number]> = [];
        for (let V = 8; V <= CAPACITY; V += 1) curve.push([V, k / V]);
        plot(ctx, f, curve.filter(([, y]) => y <= yScale.max * 1.05), ink, 2.4);
      }
    }
  }


  ctx.restore();

  // The readings as crosses, and the gas now as a gold dot (outside the clip, so a point on the edge shows whole).
  ctx.strokeStyle = look.screen ? C.point : INK;
  ctx.lineWidth = 2.2;
  const cross = small ? 5 : 6;
  for (const [x, y] of pts) {
    line(ctx, f.X(x) - cross, f.Y(y) - cross, f.X(x) + cross, f.Y(y) + cross);
    line(ctx, f.X(x) - cross, f.Y(y) + cross, f.X(x) + cross, f.Y(y) - cross);
  }
  if (look.screen) {
    ctx.fillStyle = C.now;
    ctx.strokeStyle = "#263238";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(f.X(nowPt[0]), f.Y(nowPt[1]), small ? 6 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Where the line meets the temperature axis: absolute zero.
  if (zero !== null && zero > xScale.min) {
    const ink = look.screen ? C.fit : INK;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(f.X(zero), f.Y(0), 5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `${formatNumber(zero, 0).replace("-", "−")} °C`, f.X(zero), f.Y(0) - (small ? 16 : 20), "center", small ? 14 : 16, ink, "700");
  }
  // On the small graph, to the left of the vertical axis when that stands at 0 °C.
  const middle = small && f.X(0) > left + 1 ? (left + f.X(0)) / 2 : (left + right) / 2;
  if (!pts.length) text(ctx, "Press Record a reading to plot it.", middle, top + 20, "center", small ? 14 : 16, look.screen ? "#607d8b" : INK);
}
