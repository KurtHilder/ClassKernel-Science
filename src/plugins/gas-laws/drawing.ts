// Gas Laws' pictures: the apparatus (a syringe of gas in a water bath, sealed
// to a pressure sensor, with its particles moving) and the graph of the
// readings with a line of best fit. Drawn in scene units, so the same code
// paints the screen and the 300 dpi PNG.

import { formatNumber } from "../numbers";
import { formatTick, niceScale } from "../scale";
import { INK, arrow, line, richText, text } from "../shared/canvas";
import { drawAxes, frame, plot } from "../shared/graph";
import { ATMOSPHERE, CAPACITY, GasParams, GasState, GraphKind, KELVIN, Law, Reading, absoluteZero, fitInverse, fitLine, graphAxes, pressureOf, volumeOf } from "./gasModel";

export const APP_W = 1000;
export const APP_H = 600;
export const GRAPH_W = 1000;
export const GRAPH_H = 460;
/** The apparatus on a phone: the sensor over the bath's edge, and the variables and the law under the hot plate. */
export const SMALL_APP_W = 450;
export const SMALL_APP_H = 762;
/** The graph in teacher mode's panel: fewer, bigger numbers. */
export const SMALL_W = 420;
export const SMALL_H = 330;

const C = { gas: "rgba(144, 202, 249, 0.35)", particle: "#323276", fit: "#2e7d32", point: "#323276", now: "#d1ad53", theory: "#b0bec5", mercury: "#d32f2f", tube: "#78909c" };

export interface Look {
  screen: boolean;
  question: boolean;
  particles: boolean;
  /** The apparatus laid out for a phone. */
  small?: boolean;
}

/** A particle's place in the gas, as fractions of its width and height (0 to 1). */
export interface Particle {
  u: number;
  v: number;
  du: number;
  dv: number;
}

// The syringe has 2 units a cm³ from its sealed end up.
const PER_CM3 = 2;
const ROD = 210;
const PER_DEGREE = 2.6;

/** Where the things stand. */
interface Layout {
  /** The barrel's inside; `zero` is its sealed end. */
  barrel: { left: number; right: number; zero: number };
  thermometer: { x: number; zero: number };
  beaker: { left: number; right: number; rim: number; water: number; bottom: number };
  /** How far the hot plate reaches past the bath. */
  plate: number;
  waterBath: { x: number; y: number; align: CanvasTextAlign };
}

const WIDE: Layout = {
  barrel: { left: 255, right: 355, zero: 440 },
  thermometer: { x: 160, zero: 450 },
  beaker: { left: 100, right: 500, rim: 150, water: 250, bottom: 520 },
  plate: 20,
  waterBath: { x: 488, y: 502, align: "right" },
};
const SMALL: Layout = {
  barrel: { left: 195, right: 295, zero: 452 },
  thermometer: { x: 62, zero: 462 },
  beaker: { left: 14, right: 436, rim: 162, water: 266, bottom: 532 },
  plate: 10,
  waterBath: { x: 356, y: 400, align: "center" },
};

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

/** The plunger's face, scene y, for a volume in cm³. */
const plungerY = (at: Layout, V: number) => at.barrel.zero - Math.min(CAPACITY, V) * PER_CM3;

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
  const small = !!look.small;
  const at = small ? SMALL : WIDE;
  const { barrel, thermometer, beaker } = at;
  const middle = (barrel.left + barrel.right) / 2;
  const warm = (s.theta - 0) / 100;

  // The hot plate, glowing as the bath warms.
  ctx.fillStyle = scr ? "#eceff1" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  const plate = { left: beaker.left - at.plate, right: beaker.right + at.plate };
  ctx.fillRect(plate.left, beaker.bottom + 4, plate.right - plate.left, 40);
  ctx.strokeRect(plate.left, beaker.bottom + 4, plate.right - plate.left, 40);
  ctx.fillStyle = scr ? mix("#b0bec5", "#e64a19", Math.max(0, warm)) : "#ddd";
  ctx.fillRect(plate.left + 30, beaker.bottom + 4, plate.right - plate.left - 60, 7);
  ctx.beginPath();
  ctx.arc(plate.right - 50, beaker.bottom + 28, 9, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, "hot plate", plate.left + 45, beaker.bottom + 28, "left", small ? 15 : 14, scr ? "#455a64" : ink);

  // The bath's water. (Its temperature shows on the thermometer and in the hot plate's glow.)
  ctx.fillStyle = scr ? "#dcefff" : "#f2f2f2";
  ctx.fillRect(beaker.left, beaker.water, beaker.right - beaker.left, beaker.bottom - beaker.water);
  ctx.strokeStyle = scr ? "#64b5f6" : "#999";
  ctx.lineWidth = 1.5;
  line(ctx, beaker.left, beaker.water, beaker.right, beaker.water);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(beaker.left - 8, beaker.rim);
  ctx.lineTo(beaker.left, beaker.rim + 6);
  ctx.lineTo(beaker.left, beaker.bottom);
  ctx.lineTo(beaker.right, beaker.bottom);
  ctx.lineTo(beaker.right, beaker.rim + 6);
  ctx.lineTo(beaker.right + 8, beaker.rim);
  ctx.stroke();
  text(ctx, "water bath", at.waterBath.x, at.waterBath.y, at.waterBath.align, small ? 15 : 14, scr ? "#455a64" : ink);

  // The thermometer.
  const tTop = thermometer.zero - 100 * PER_DEGREE - 18;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(thermometer.x - 7, tTop, 14, thermometer.zero + 30 - tTop, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = scr ? C.mercury : "#555";
  ctx.beginPath();
  ctx.arc(thermometer.x, thermometer.zero + 34, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const colTop = thermometer.zero - s.theta * PER_DEGREE;
  ctx.fillRect(thermometer.x - 3, colTop, 6, thermometer.zero + 34 - colTop);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  for (let d = 0; d <= 100; d += 10) {
    const y = thermometer.zero - d * PER_DEGREE;
    line(ctx, thermometer.x - 7, y, thermometer.x - (d % 50 === 0 ? 15 : 11), y);
    if (d % 20 === 0) text(ctx, `${d}`, thermometer.x - 18, y, "right", small ? 14 : 12, ink);
  }
  text(ctx, "°C", thermometer.x - 18, tTop - 2, "right", small ? 14 : 12, ink);

  // The tube from the syringe's nozzle, out of the bath and to the sensor.
  ctx.strokeStyle = scr ? C.tube : "#666";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(middle, barrel.zero + 26);
  ctx.lineTo(middle, barrel.zero + 52);
  ctx.lineTo(beaker.right - 18, barrel.zero + 52);
  if (small) ctx.lineTo(beaker.right - 18, 110);
  else {
    ctx.lineTo(482, 118);
    ctx.lineTo(600, 118);
  }
  ctx.stroke();
  ctx.strokeStyle = scr ? "#cfd8dc" : "#ccc";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.lineJoin = "miter";

  // The syringe: the gas (with its particles), the barrel, its scale and the plunger.
  const yP = plungerY(at, s.V);
  ctx.fillStyle = scr ? C.gas : "#f4f4f4";
  ctx.fillRect(barrel.left, yP, barrel.right - barrel.left, barrel.zero - yP);
  if (look.particles) {
    const top = yP + 6;
    const h = barrel.zero - 6 - top;
    const w = barrel.right - barrel.left - 12;
    ctx.fillStyle = scr ? C.particle : ink;
    for (const p of particles) {
      ctx.beginPath();
      ctx.arc(barrel.left + 6 + p.u * w, top + p.v * h, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const barrelTop = plungerY(at, CAPACITY) - 12;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(barrel.left, barrelTop);
  ctx.lineTo(barrel.left, barrel.zero);
  ctx.lineTo(middle - 8, barrel.zero + 14);
  ctx.lineTo(middle - 8, barrel.zero + 26);
  ctx.moveTo(barrel.right, barrelTop);
  ctx.lineTo(barrel.right, barrel.zero);
  ctx.lineTo(middle + 8, barrel.zero + 14);
  ctx.lineTo(middle + 8, barrel.zero + 26);
  ctx.stroke();
  // The finger grip.
  line(ctx, barrel.left - 22, barrelTop, barrel.right + 22, barrelTop);
  ctx.lineWidth = 1;
  for (let v = 0; v <= CAPACITY; v += 5) {
    const y = plungerY(at, v);
    line(ctx, barrel.right, y, barrel.right - (v % 10 === 0 ? 14 : 7), y);
    if (v % 20 === 0 && v > 0) text(ctx, `${v}`, barrel.right + 6, y, "left", small ? 14 : 12, ink);
  }
  text(ctx, "cm³", barrel.right + (small ? 16 : 6), barrelTop - (small ? 13 : 10), "left", small ? 14 : 12, ink);
  // The plunger: its seal, its rod and the handle.
  ctx.fillStyle = scr ? "#37474f" : "#444";
  ctx.fillRect(barrel.left + 1, yP - 12, barrel.right - barrel.left - 2, 12);
  ctx.fillStyle = scr ? "#eceff1" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  const yH = yP - ROD;
  ctx.fillRect(middle - 7, yH, 14, ROD - 12);
  ctx.strokeRect(middle - 7, yH, 14, ROD - 12);
  ctx.fillRect(middle - 60, yH - 10, 120, 10);
  ctx.strokeRect(middle - 60, yH - 10, 120, 10);

  // What holds the plunger: a hand for Boyle, free for Charles, a clamp for the pressure law.
  const tag = scr ? "#455a64" : ink;
  // On a phone the words stand on the left, clear of the sensor.
  const side = small ? -1 : 1;
  const words = (s: string, x: number, y: number) => text(ctx, s, middle + side * x, y, small ? "right" : "left", small ? 15 : 14, tag);
  if (g.law === "boyle") {
    ctx.strokeStyle = scr ? "#323276" : ink;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.5;
    const x = middle + side * (small ? 78 : 85);
    arrow(ctx, x, yH + 6, x, yH - 30, 10);
    arrow(ctx, x, yH + 6, x, yH + 42, 10);
    words("push or pull", small ? 87 : 95, yH + 6);
  } else if (g.law === "charles") {
    words("slides freely", small ? 70 : 75, yH - 4);
    words(`p = ${formatNumber(ATMOSPHERE, 1)} kPa`, small ? 70 : 75, yH + 14);
  } else {
    ctx.fillStyle = scr ? "#546e7a" : "#555";
    ctx.fillRect(middle - 23, yH + 40, 46, 16);
    ctx.fillRect(small ? middle - 95 : middle + 23, yH + 44, 72, 8);
    // On a phone, never on the water's edge.
    const y = yH + 48;
    const edge = small && Math.abs(y - beaker.water) < 12;
    words("clamped", 101, edge ? beaker.water + (y < beaker.water ? -12 : 12) : y);
  }

  if (small) drawSmallNotes(ctx, g, s, look);
  else drawNotes(ctx, g, s, look);
}

/** The pressure sensor, and beside the bath the variables and the law. */
function drawNotes(ctx: CanvasRenderingContext2D, g: GasParams, s: GasState, look: Look) {
  const ink = INK;
  const scr = look.screen;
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

/** The same on a phone: the sensor over the bath's edge, the rest under the hot plate. */
function drawSmallNotes(ctx: CanvasRenderingContext2D, g: GasParams, s: GasState, look: Look) {
  const ink = INK;
  const scr = look.screen;
  ctx.fillStyle = scr ? "#263238" : "#fff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(314, 42, 132, 68, 10);
  ctx.fill();
  ctx.stroke();
  text(ctx, "pressure sensor", 380, 26, "center", 15, scr ? "#455a64" : ink);
  text(ctx, formatNumber(s.p, 1), 404, 76, "right", 30, scr ? "#b9f6ca" : ink, "700");
  text(ctx, "kPa", 408, 81, "left", 15, scr ? "#b9f6ca" : ink);

  const v = VARIABLES[g.law];
  let y = 602;
  const label = (k: string, val: string) => {
    const w = richText(ctx, `${k}: `, 14, y, "left", 15, scr ? "#546e7a" : ink, "700");
    text(ctx, val, 14 + w, y, "left", 15, ink);
    y += 23;
  };
  label("Independent variable", `the ${v.changed} (you set it)`);
  label("Dependent variable", `the ${v.measured} (you read it)`);
  label("Controlled variables", v.same);
  wrap(ctx, v.how, 14, y + 3, 422, 14, scr ? "#455a64" : ink);
  if (!look.question) {
    text(ctx, v.law, 14, 736, "left", 26, scr ? "#323276" : ink, "700");
    text(ctx, v.also, 436, 738, "right", 17, scr ? "#455a64" : ink);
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
  // On a phone, the 0 of a vertical axis inside the graph stands under it, clear of the other axis.
  const zeroUnder = !!look.small && look.values && f.X(0) > left + 1;
  const yTick = zeroUnder ? (v: number) => (v === 0 ? "" : formatTick(v, yScale.step)) : undefined;
  drawAxes(ctx, f, { xLabel: ax.xLabel, yLabel: ax.yLabel, values: look.values, screen: look.screen, yTick });
  if (zeroUnder) text(ctx, "0", f.X(0), bottom + 15, "center", 13, "#5f6b76");

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top - 4, right - left, bottom - top + 8);
  ctx.clip();
  if (d.theory && !look.question) plot(ctx, f, ideal.filter(([, y]) => y <= yScale.max * 1.05), look.screen ? C.theory : "#999", 2, [4, 5]);

  // The line of best fit through the readings, extended (dashed) back to the axis.
  let zero: number | null = null;
  /** How steep the line is in the picture: units up for one to the right. */
  let steep = 1;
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
          steep = (f.Y(0) - f.Y(fit.m)) / (f.X(1) - f.X(0));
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
    const where = `${formatNumber(zero, 0).replace("-", "−")} °C`;
    // On a phone, beside the point and under the dashed line and the ideal gas's, which would run through it above.
    if (look.small) text(ctx, where, f.X(Math.max(zero, -KELVIN)) + Math.max(28, 21 / steep), f.Y(0) - 11, "left", 14, ink, "700");
    else text(ctx, where, f.X(zero), f.Y(0) - (small ? 16 : 20), "center", small ? 14 : 16, ink, "700");
  }
  // On the small graph, to the left of the vertical axis when that stands at 0 °C.
  const middle = small && f.X(0) > left + 1 ? (left + f.X(0)) / 2 : (left + right) / 2;
  if (!pts.length) text(ctx, "Press Record a reading to plot it.", middle, top + 20, "center", small ? 14 : 16, look.screen ? "#607d8b" : INK);
}
