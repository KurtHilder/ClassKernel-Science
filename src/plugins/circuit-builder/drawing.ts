// Drawing the circuit on a canvas, the way an exam paper draws it: black on
// white, IEC symbols (a lamp is a circle with a cross, a resistor a plain
// rectangle, a cell a long thin and a short thick plate), labels in Arial with
// subscript numbers. On screen it adds the editing aids (grid dots, the
// selection, loose ends), the meter readouts, the lamps' and LEDs' glow, the
// resistors' heat colours and the moving current; the saved picture leaves
// all of that out unless asked for the readings.
//
// Everything is drawn in scene units — G per grid step — and the caller sets
// the transform, so the same code fills the screen and a 300 dpi PNG.

import { formatNumber } from "../numbers";
import {
  COLS,
  Circuit,
  LedColour,
  Part,
  PartType,
  Pt,
  ROWS,
  edgeEnds,
  isHorizontal,
  junctions,
  labelRuns,
  terminals,
} from "./circuit";
import { Box, Placed, Words, boxAt, layOut } from "./phone";
import { PartReading, RATED_TEMP, ROOM, SHORT_CURRENT, Solution, meterValue } from "./solve";

/** Scene units per grid step. */
export const G = 40;
export const SCENE_W = COLS * G;
export const SCENE_H = ROWS * G;

const INK = "#000";
const PAPER = "#fff";
const FONT = "Arial, Helvetica, sans-serif";
const LABEL_SIZE = 17;
const LINE = 2.2;

export type Precision = "dp2" | "sf3";

export interface Look {
  /** On screen (editing aids, colour), or the plain picture for a paper. */
  screen: boolean;
  grid: boolean;
  junctionDots: boolean;
  /** Meter readouts: shown, shown as "?" for the class to predict, or not drawn. */
  readings: "show" | "hide" | "none";
  /** Lamps glow with their power, and LEDs with their current. */
  glow: boolean;
  /** Resistors and rheostats are filled with their temperature's colour (see heatColour). */
  heat?: boolean;
  precision: Precision;
  selectedPart?: string | null;
  selectedWires?: Set<string>;
  /** A part drawn where it would go (placing or moving one), green if it fits there, red if not. */
  ghost?: { part: Part; ok: boolean } | null;
  /** The part being dragged, drawn faint where it was. */
  moving?: string | null;
  /** A wire being drawn. */
  wirePath?: Pt[] | null;
  /** Wire ends and terminals joined to nothing. */
  looseEnds?: Pt[];
  /** The current, as moving dots. */
  flow?: { phase: Map<string, number>; electrons: boolean } | null;
  /**
   * On a phone: the writing is a set size on the screen and finds its own
   * places (phone.ts). `unit` is the scene units in one pixel, `frame` the part
   * of the scene on the screen.
   */
  small?: { unit: number; frame: { x: number; y: number; w: number; h: number } };
}

/** The extent of everything drawn, for cropping the saved picture. */
export class Bounds {
  x0 = Infinity;
  y0 = Infinity;
  x1 = -Infinity;
  y1 = -Infinity;
  add(x: number, y: number, pad = 0) {
    this.x0 = Math.min(this.x0, x - pad);
    this.y0 = Math.min(this.y0, y - pad);
    this.x1 = Math.max(this.x1, x + pad);
    this.y1 = Math.max(this.y1, y + pad);
  }
  get empty() {
    return this.x0 > this.x1;
  }
}

const px = (p: Pt) => ({ x: p.x * G, y: p.y * G });

// ---------- numbers ----------

/** A meter's figure: two decimal places, or three significant figures with the trailing zeros kept. */
export function readingText(value: number, precision: Precision, more = 0): string {
  if (!Number.isFinite(value) || Math.abs(value) >= SHORT_CURRENT) return "∞";
  if (precision === "dp2") return formatFixedComma(value, 2 + more);
  const a = Math.abs(value);
  if (a < 5e-5) return "0,00";
  const decimals = Math.max(0, 2 - Math.floor(Math.log10(a)));
  return formatFixedComma(value, decimals + more);
}

function formatFixedComma(n: number, decimals: number): string {
  const s = Math.abs(n).toFixed(decimals);
  const [whole, fraction] = s.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const sign = n < 0 && Number(s) !== 0 ? "−" : "";
  return sign + (fraction ? `${grouped},${fraction}` : grouped);
}

/** A value as it is printed beside a symbol: "12 Ω", "emf = 12 V; r = 1 Ω", "2 A". */
export function valueText(p: Part, nonOhmic = false): string {
  const n = (v: number) => formatNumber(v, 3);
  switch (p.type) {
    case "cell":
      return p.r > 0 ? `emf = ${n(p.emf)} V; r = ${n(p.r)} Ω` : `${n(p.emf)} V`;
    case "resistor":
      return `${n(p.R)} Ω`;
    case "lamp":
      // In a non-ohmic circuit a lamp is a filament lamp, labelled the way a bulb is sold: its rated pd.
      return nonOhmic ? `${n(p.ratedV)} V` : `${n(p.R)} Ω`;
    case "led":
      return p.colour;
    case "rheostat":
      return `${n(Math.min(p.R, p.Rmax))} Ω`;
    case "fuse":
      return `${n(p.rating)} A`;
    default:
      return "";
  }
}

/** How far a symbol reaches either side of its line, in scene units. */
function halfHeight(type: PartType): number {
  switch (type) {
    case "resistor":
    case "fuse":
      return 9;
    case "lamp":
      return 16;
    case "ammeter":
    case "voltmeter":
      return 18;
    case "cell":
      return 17;
    case "switch":
      return 16;
    case "rheostat":
      return 18;
    case "diode":
      return 11;
    case "led":
      return 22;
  }
}

// ---------- colour ----------

/**
 * The thermal-camera colours a resistor goes through as it warms, from room
 * temperature (0) to the 150 °C it settles at converting its rated power (1).
 */
export const HEAT_STOPS: Array<[number, string]> = [
  [0, "#64b5f6"],
  [0.2, "#4dd0e1"],
  [0.4, "#81c784"],
  [0.6, "#fff176"],
  [0.8, "#ffb74d"],
  [1, "#e53935"],
];

/** A temperature's colour (°C): light blue at room temperature, through green, yellow and orange, to red at 150 °C and above. */
export function heatColour(T: number): string {
  const f = Math.min(1, Math.max(0, (T - ROOM) / (RATED_TEMP - ROOM)));
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [f1, c1] = HEAT_STOPS[i];
    if (f > f1) continue;
    const [f0, c0] = HEAT_STOPS[i - 1];
    const k = (f - f0) / (f1 - f0);
    const rgb = [1, 3, 5].map((j) => {
      const a = parseInt(c0.slice(j, j + 2), 16);
      const b = parseInt(c1.slice(j, j + 2), 16);
      return Math.round(a + (b - a) * k);
    });
    return `rgb(${rgb.join(", ")})`;
  }
  return HEAT_STOPS[HEAT_STOPS.length - 1][1];
}

/** Each LED colour's light (r, g, b). A white LED's is drawn a cool blue-white, so it shows on white paper. */
const LED_RGB: Record<LedColour, [number, number, number]> = {
  red: [244, 46, 46],
  yellow: [255, 193, 7],
  green: [0, 200, 83],
  blue: [41, 98, 255],
  white: [130, 177, 255],
};

// ---------- text ----------

/** Text with subscript numbers ("R1" → R₁), aligned on (x, y); returns its width. */
function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { align: CanvasTextAlign; baseline: "top" | "middle" | "bottom"; size?: number; subSize?: number; subs?: boolean; weight?: string; colour?: string; box?: Bounds },
): number {
  const size = opts.size ?? LABEL_SIZE;
  const sub = opts.subSize ?? Math.round(size * 0.68);
  const runs = opts.subs === false ? ([[text, false]] as Array<[string, boolean]>) : labelRuns(text);
  const weight = opts.weight ?? "400";
  const fontFor = (isSub: boolean) => `${weight} ${isSub ? sub : size}px ${FONT}`;
  const widths = runs.map(([t, isSub]) => {
    ctx.font = fontFor(isSub);
    return ctx.measureText(t).width;
  });
  const total = widths.reduce((s, w) => s + w, 0);
  let left = opts.align === "left" ? x : opts.align === "right" ? x - total : x - total / 2;
  const mid = opts.baseline === "top" ? y + size * 0.55 : opts.baseline === "bottom" ? y - size * 0.45 : y;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = opts.colour ?? INK;
  runs.forEach(([t, isSub], i) => {
    ctx.font = fontFor(isSub);
    ctx.fillText(t, left, isSub ? mid + size * 0.3 : mid);
    left += widths[i];
  });
  const leftEdge = opts.align === "left" ? x : opts.align === "right" ? x - total : x - total / 2;
  opts.box?.add(leftEdge, mid - size * 0.6);
  opts.box?.add(leftEdge + total, mid + size * 0.75);
  return total;
}

// ---------- symbols ----------

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.stroke();
}

/** A lamp's fill for a brightness (fraction of full glow): white when out, warm yellow when lit. */
function lampFill(glow: number): string {
  if (glow < 0.005) return PAPER;
  // In proportion to the power, so a lamp at a quarter of full glow looks a quarter as bright.
  const g = Math.min(1, glow);
  return `rgba(255, 205, 40, ${(0.12 + 0.88 * g).toFixed(3)})`;
}

/**
 * One part's symbol, in its own frame: centre at the origin, terminal a at
 * (−G, 0), terminal b at (G, 0). The caller rotates the frame.
 */
function drawSymbol(ctx: CanvasRenderingContext2D, p: Part, ink: string, reading: PartReading | undefined, look: Look) {
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = LINE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const leads = (half: number) => {
    line(ctx, -G, 0, -half, 0);
    line(ctx, half, 0, G, 0);
  };
  switch (p.type) {
    case "resistor": {
      leads(23);
      ctx.fillStyle = look.heat && reading ? heatColour(reading.T) : PAPER;
      ctx.fillRect(-23, -9, 46, 18);
      ctx.strokeRect(-23, -9, 46, 18);
      break;
    }
    case "rheostat": {
      leads(23);
      ctx.fillStyle = look.heat && reading ? heatColour(reading.T) : PAPER;
      ctx.fillRect(-23, -9, 46, 18);
      ctx.strokeRect(-23, -9, 46, 18);
      // The IEC variable arrow, corner to corner and out past the box.
      line(ctx, -18, 16, 18, -16);
      ctx.beginPath();
      ctx.moveTo(22, -19.5);
      ctx.lineTo(11.5, -15);
      ctx.lineTo(18, -9);
      ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      break;
    }
    case "fuse": {
      ctx.strokeRect(-21, -8, 42, 16);
      if (p.blown) {
        line(ctx, -G, 0, -6, 0);
        line(ctx, 6, 0, G, 0);
        if (look.screen) {
          ctx.strokeStyle = "#c62828";
          line(ctx, -5, -6, 5, 6);
          line(ctx, -5, 6, 5, -6);
        }
      } else line(ctx, -G, 0, G, 0);
      break;
    }
    case "lamp": {
      leads(16);
      circle(ctx, 0, 0, 16, look.glow ? lampFill(reading?.glow ?? 0) : PAPER);
      const d = 16 / Math.SQRT2;
      line(ctx, -d, -d, d, d);
      line(ctx, -d, d, d, -d);
      break;
    }
    case "ammeter":
    case "voltmeter": {
      const radius = look.small ? phoneMeter(ctx, p, look.small.unit).radius : 18;
      leads(radius);
      circle(ctx, 0, 0, radius, PAPER);
      break; // the letter goes on upright, after the frame is restored
    }
    case "cell": {
      const n = Math.max(1, Math.min(4, Math.round(p.cells)));
      const plate = 8;
      const between = 10;
      const width = n * plate + (n - 1) * between;
      const x0 = -width / 2;
      line(ctx, -G, 0, x0, 0);
      line(ctx, x0 + width, 0, G, 0);
      for (let k = 0; k < n; k++) {
        const xs = x0 + k * (plate + between);
        // − plate: short and thick; + plate: long and thin.
        ctx.lineWidth = 5;
        ctx.lineCap = "butt";
        line(ctx, xs, -8, xs, 8);
        ctx.lineWidth = LINE;
        ctx.lineCap = "round";
        line(ctx, xs + plate, -17, xs + plate, 17);
        if (k < n - 1) line(ctx, xs + plate, 0, xs + plate + between, 0);
      }
      break;
    }
    case "switch": {
      line(ctx, -G, 0, -14, 0);
      line(ctx, 14, 0, G, 0);
      if (p.closed) line(ctx, -14, 0, 14, 0);
      else line(ctx, -14, 0, 11, -14);
      circle(ctx, -14, 0, 3.4, ink);
      circle(ctx, 14, 0, 3.4, ink);
      break;
    }
    case "diode": {
      leads(10);
      ctx.beginPath();
      ctx.moveTo(-10, -11);
      ctx.lineTo(-10, 11);
      ctx.lineTo(10, 0);
      ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.stroke();
      line(ctx, 10, -11, 10, 11);
      break;
    }
    case "led": {
      // A diode with two arrows for the light coming out of it. On paper, filled
      // black like any diode; on screen, with its colour: pale while dark,
      // strong when lit, grey and crossed out once burnt out.
      leads(10);
      const [r, g, b] = LED_RGB[p.colour];
      const lit = look.glow && reading ? Math.min(1, reading.glow) : 0;
      ctx.beginPath();
      ctx.moveTo(-10, -11);
      ctx.lineTo(-10, 11);
      ctx.lineTo(10, 0);
      ctx.closePath();
      ctx.fillStyle = !look.screen ? ink : p.blown ? "#9e9e9e" : `rgba(${r}, ${g}, ${b}, ${(lit > 0.01 ? 0.45 + 0.55 * lit : 0.22).toFixed(3)})`;
      ctx.fill();
      ctx.stroke();
      line(ctx, 10, -11, 10, 11);
      // The arrows go above it (to the right, standing up), whichever way round it is turned.
      const side = p.rot >= 2 ? 1 : -1;
      ctx.lineWidth = 1.6;
      for (const x0 of [-5, 3]) {
        const x1 = x0 + 9;
        const y1 = 22 * side;
        line(ctx, x0, 13 * side, x1, y1);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - 5.5, y1 - 1.2 * side);
        ctx.lineTo(x1 - 1.2, y1 - 5.5 * side);
        ctx.closePath();
        ctx.fillStyle = ink;
        ctx.fill();
      }
      if (p.blown && look.screen) {
        ctx.strokeStyle = "#c62828";
        ctx.lineWidth = LINE;
        line(ctx, -7, -7, 7, 7);
        line(ctx, -7, 7, 7, -7);
      }
      break;
    }
  }
}

/** Where a part's label (side "label") and its value and reading (side "value") go. */
function sides(p: Part) {
  const h = isHorizontal(p.rot);
  const d = halfHeight(p.type) + 7;
  const above = { x: p.x * G, y: p.y * G - d, align: "center" as CanvasTextAlign, baseline: "bottom" as const, dx: 0, dy: -1 };
  const below = { x: p.x * G, y: p.y * G + d, align: "center" as CanvasTextAlign, baseline: "top" as const, dx: 0, dy: 1 };
  const left = { x: p.x * G - d, y: p.y * G, align: "right" as CanvasTextAlign, baseline: "middle" as const, dx: -1, dy: 0 };
  const right = { x: p.x * G + d, y: p.y * G, align: "left" as CanvasTextAlign, baseline: "middle" as const, dx: 1, dy: 0 };
  const [first, second] = h ? [above, below] : [left, right];
  return p.flip ? { label: second, value: first } : { label: first, value: second };
}

/** A meter's readout box beside it. */
function drawReadout(ctx: CanvasRenderingContext2D, p: Part, text: string, look: Look, box?: Bounds) {
  const s = sides(p).value;
  const size = 15;
  ctx.font = `700 ${size}px ${FONT}`;
  const w = Math.max(46, ctx.measureText(text).width + 14);
  const h = 22;
  const cx = s.dx < 0 ? s.x - w / 2 : s.dx > 0 ? s.x + w / 2 : s.x;
  const cy = s.dy < 0 ? s.y - h / 2 : s.dy > 0 ? s.y + h / 2 : s.y;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fillStyle = look.screen ? "#1d2733" : PAPER;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = look.screen ? "#1d2733" : INK;
  ctx.stroke();
  ctx.fillStyle = look.screen ? "#b9f6ca" : INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + 1);
  box?.add(x, y);
  box?.add(x + w, y + h);
}

// ---------- the whole circuit ----------

/** How far a lamp's or an LED's glow reaches from its middle, at a brightness (1 is full). */
export const glowRadius = (led: boolean, strength: number) => (led ? 12 + 26 * Math.sqrt(strength) : 18 + 34 * Math.sqrt(strength));

const SELECTED_FILL = "rgba(21, 101, 192, 0.12)";

/** The tinted frame round the selected part. */
function selectionBox(ctx: CanvasRenderingContext2D, p: Part, look: Look): Box {
  const h = isHorizontal(p.rot);
  const meter = look.small && (p.type === "ammeter" || p.type === "voltmeter");
  const half = (meter ? phoneMeter(ctx, p, look.small!.unit).radius : halfHeight(p.type)) + 8;
  return boxAt(p.x * G, p.y * G, h ? 2 * G - 8 : 2 * half, h ? 2 * half : 2 * G - 8);
}

/** Where the dots are along one straight run of current (scene units), for a phase. */
function dotsAlong(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, phase: number, spacing: number) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  for (let t = ((phase % spacing) + spacing) % spacing; t < len; t += spacing) {
    ctx.beginPath();
    ctx.arc(a.x + ux * t, a.y + uy * t, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Parts that carry current along their own line (a voltmeter, an open switch and a blocking diode don't). */
function carries(r: PartReading | undefined): boolean {
  return !!r && Math.abs(r.I) > 1e-9 && Math.abs(r.I) < SHORT_CURRENT;
}

export const DOT_SPACING = 26;

/**
 * Draw the circuit. `solution` gives the readings and the glow; `box`, when
 * passed, collects the extent of everything drawn.
 */
export function drawCircuit(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution | null, look: Look, box?: Bounds) {
  if (look.screen) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, SCENE_W, SCENE_H);
  }
  if (look.screen && look.grid) {
    ctx.fillStyle = "#c3c9d2";
    for (let x = 1; x < COLS; x++)
      for (let y = 1; y < ROWS; y++) {
        ctx.beginPath();
        ctx.arc(x * G, y * G, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
  }

  // The lamps' and LEDs' glow, under everything.
  if (look.glow && solution) {
    for (const p of c.parts) {
      if (p.type !== "lamp" && p.type !== "led") continue;
      const g = solution.parts[p.id]?.glow ?? 0;
      if (g < 0.005) continue;
      const strength = Math.min(1.5, g);
      const led = p.type === "led";
      const radius = glowRadius(led, strength);
      const [r, gr, b] = led ? LED_RGB[p.colour] : [255, 214, 51];
      const halo = ctx.createRadialGradient(p.x * G, p.y * G, led ? 6 : 10, p.x * G, p.y * G, radius);
      halo.addColorStop(0, `rgba(${r}, ${gr}, ${b}, ${(0.8 * Math.min(1, g)).toFixed(3)})`);
      halo.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x * G, p.y * G, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Selection, under the wire it highlights.
  const selectedWires = look.selectedWires ?? new Set<string>();
  if (look.screen && selectedWires.size) {
    ctx.strokeStyle = "rgba(21, 101, 192, 0.35)";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    for (const w of selectedWires) {
      const [p, q] = edgeEnds(w).map(px);
      line(ctx, p.x, p.y, q.x, q.y);
    }
  }
  if (look.screen && look.selectedPart) {
    const p = c.parts.find((q) => q.id === look.selectedPart);
    if (p) {
      const b = selectionBox(ctx, p, look);
      ctx.fillStyle = SELECTED_FILL;
      ctx.strokeStyle = "rgba(21, 101, 192, 0.8)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 8);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Wires, as one path: stroked step by step, the anti-aliased ends would overlap into bumps at every grid point.
  ctx.strokeStyle = INK;
  ctx.lineWidth = LINE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const w of c.wires) {
    const [p, q] = edgeEnds(w).map(px);
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    box?.add(p.x, p.y, LINE);
    box?.add(q.x, q.y, LINE);
  }
  ctx.stroke();

  // The current, between the wires and the parts' bodies so it seems to pass through them.
  if (look.flow && solution) {
    ctx.fillStyle = look.flow.electrons ? "#1565c0" : "#d84315";
    for (const w of c.wires) {
      const I = solution.wires[w] ?? 0;
      if (Math.abs(I) < 1e-9 || Math.abs(I) >= SHORT_CURRENT) continue;
      const [p, q] = edgeEnds(w).map(px);
      dotsAlong(ctx, p, q, look.flow.phase.get(w) ?? 0, DOT_SPACING);
    }
    for (const p of c.parts) {
      const r = solution.parts[p.id];
      if (!carries(r)) continue;
      const t = terminals(p);
      dotsAlong(ctx, px(t.a), px(t.b), look.flow.phase.get(p.id) ?? 0, DOT_SPACING);
    }
  }

  // Parts.
  const ghost = look.ghost;
  for (const p of c.parts) {
    const faint = look.moving === p.id;
    drawPart(ctx, p, solution?.parts[p.id], look, faint ? "rgba(0,0,0,0.25)" : INK, faint ? undefined : box, c.nonOhmic);
  }
  if (ghost) drawPart(ctx, ghost.part, undefined, { ...look, glow: false, heat: false }, ghost.ok ? "rgba(46, 125, 50, 0.85)" : "rgba(198, 40, 40, 0.85)", undefined, c.nonOhmic);

  // Junction dots, loose ends, a wire being drawn.
  if (look.junctionDots) {
    ctx.fillStyle = INK;
    for (const j of junctions(c)) {
      ctx.beginPath();
      ctx.arc(j.x * G, j.y * G, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (look.screen && look.looseEnds?.length) {
    ctx.strokeStyle = "#c62828";
    ctx.lineWidth = 2;
    for (const e of look.looseEnds) circle(ctx, e.x * G, e.y * G, 5.5, null);
  }
  if (look.screen && look.wirePath && look.wirePath.length > 1) {
    ctx.strokeStyle = "#1565c0";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    look.wirePath.forEach((p, i) => (i ? ctx.lineTo(p.x * G, p.y * G) : ctx.moveTo(p.x * G, p.y * G)));
    ctx.stroke();
  }

  // Readouts last, so nothing covers them.
  if (look.small) drawPhoneWriting(ctx, c, solution, look);
  else if (look.readings !== "none" && solution) {
    for (const p of c.parts) {
      if (p.type !== "ammeter" && p.type !== "voltmeter") continue;
      const unit = p.type === "ammeter" ? "A" : "V";
      const text = look.readings === "hide" ? "?" : `${readingText(meterValue(p, solution.parts[p.id]), look.precision)} ${unit}`;
      drawReadout(ctx, p, text, look, box);
    }
  }
}

/** One part: its symbol in its rotated frame, then its upright letter, label and value. */
function drawPart(ctx: CanvasRenderingContext2D, p: Part, reading: PartReading | undefined, look: Look, ink: string, box?: Bounds, nonOhmic = false) {
  ctx.save();
  ctx.translate(p.x * G, p.y * G);
  ctx.rotate((p.rot * Math.PI) / 2);
  drawSymbol(ctx, p, ink, reading, look);
  ctx.restore();
  const t = terminals(p);
  box?.add(t.a.x * G, t.a.y * G, LINE);
  box?.add(t.b.x * G, t.b.y * G, LINE);
  const half = halfHeight(p.type);
  box?.add(p.x * G, p.y * G, half + 2);

  const s = sides(p);
  if (look.small) {
    // Only the meter's letter here: the rest is placed once everything is drawn.
    if (p.type === "ammeter" || p.type === "voltmeter") {
      const { letter, size, subSize } = phoneMeter(ctx, p, look.small.unit);
      drawText(ctx, letter, p.x * G, p.y * G, { align: "center", baseline: "middle", size, subSize, colour: ink });
    }
    return;
  }
  if (p.type === "ammeter" || p.type === "voltmeter") {
    const letter = p.label || (p.type === "ammeter" ? "A" : "V");
    drawText(ctx, letter, p.x * G, p.y * G, { align: "center", baseline: "middle", size: letter.length > 2 ? 14 : 18, colour: ink });
  } else if (p.label) {
    drawText(ctx, p.label, s.label.x, s.label.y, { align: s.label.align, baseline: s.label.baseline, colour: ink, box });
  }
  if (p.showValue) {
    const v = valueText(p, nonOhmic);
    if (v) drawText(ctx, v, s.value.x, s.value.y, { align: s.value.align, baseline: s.value.baseline, subs: false, colour: ink, box });
  }
}

// ---------- on a phone ----------

/** The writing's size on a phone, in px of the screen; where there is no room it may go down to the last. */
const PHONE_PX = [11, 10, 9];
/** A subscript is never smaller than this on the screen, px. */
const PHONE_SUB_PX = 7;
/** The biggest a meter's circle may grow to hold its letters, in scene units. */
const PHONE_METER = 27;

/** A text's width as drawText writes it. */
function textWidth(ctx: CanvasRenderingContext2D, text: string, size: number, subSize: number, subs: boolean, weight = "400"): number {
  return (subs ? labelRuns(text) : ([[text, false]] as Array<[string, boolean]>)).reduce((sum, [t, sub]) => {
    ctx.font = `${weight} ${sub ? subSize : size}px ${FONT}`;
    return sum + ctx.measureText(t).width;
  }, 0);
}

const subSizeFor = (size: number, unit: number) => Math.max(size * 0.68, PHONE_SUB_PX * unit);

/**
 * A meter's letters and circle on a phone. The circle grows with the writing;
 * a name too long for it goes beside the meter, which then shows A or V.
 */
function phoneMeter(ctx: CanvasRenderingContext2D, p: Part, unit: number) {
  const plain = p.type === "ammeter" ? "A" : "V";
  const fits = (letter: string) => {
    for (const px of PHONE_PX) {
      const size = px * unit;
      const subSize = subSizeFor(size, unit);
      const half = textWidth(ctx, letter, size, subSize, true) / 2;
      const radius = Math.max(18, Math.hypot(half, 0.4 * size) + unit);
      if (radius <= PHONE_METER) return { letter, size, subSize, radius };
    }
    return null;
  };
  const own = p.label && p.label.length <= 3 ? fits(p.label) : null;
  const letters = own ?? fits(plain) ?? { letter: plain, size: PHONE_PX[2] * unit, subSize: PHONE_PX[2] * unit, radius: PHONE_METER };
  return { ...letters, named: !!p.label && letters.letter !== p.label };
}

/** A part's symbol as a box on the sheet, without its leads. */
function bodyOf(ctx: CanvasRenderingContext2D, p: Part, unit: number): Box {
  let along = 23;
  let across = halfHeight(p.type);
  if (p.type === "ammeter" || p.type === "voltmeter") along = across = phoneMeter(ctx, p, unit).radius;
  else if (p.type === "lamp") along = 16;
  else if (p.type === "diode") along = 11;
  else if (p.type === "led") [along, across] = [11, 23];
  else if (p.type === "cell") along = (Math.max(1, Math.min(4, Math.round(p.cells))) * 18 - 10) / 2 + 3;
  else if (p.type === "switch") along = 18;
  else if (p.type === "rheostat") across = 20;
  const h = isHorizontal(p.rot);
  return boxAt(p.x * G, p.y * G, 2 * (h ? along : across), 2 * (h ? across : along));
}

/** The width kept for a reading, so that it doesn't move as the figure changes. */
const ROOM_FOR = "00,00 V";

function readoutText(p: Part, solution: Solution, look: Look): string {
  const unit = p.type === "ammeter" ? "A" : "V";
  return look.readings === "hide" ? "?" : `${readingText(meterValue(p, solution.parts[p.id]), look.precision)} ${unit}`;
}

/** Everything written beside the parts, with the ways each may be written. */
function phoneWords(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution | null, look: Look, unit: number): Words[] {
  const names: Words[] = [];
  const readings: Words[] = [];
  const values: Words[] = [];
  const ways = (forms: string[][], subs: boolean) =>
    PHONE_PX.flatMap((px) => {
      const size = px * unit;
      return forms.map((lines) => ({
        lines,
        px,
        w: Math.max(...lines.map((t) => textWidth(ctx, t, size, subSizeFor(size, unit), subs))),
        h: size * (lines.length + 0.05),
      }));
    });
  for (const p of c.parts) {
    const s = sides(p);
    const meter = p.type === "ammeter" || p.type === "voltmeter";
    if (p.label && (!meter || phoneMeter(ctx, p, unit).named))
      names.push({ part: p.id, kind: "name", side: { x: s.label.dx, y: s.label.dy }, ways: ways([[p.label]], true) });
    const v = p.showValue ? valueText(p, c.nonOhmic) : "";
    // A cell's two figures may go on two lines.
    const forms = v.includes("; ") ? [[v], v.replace("; ", ";\n").split("\n")] : [[v]];
    if (v) values.push({ part: p.id, kind: "value", side: { x: s.value.dx, y: s.value.dy }, ways: ways(forms, false) });
    if (meter && look.readings !== "none" && solution) {
      const text = readoutText(p, solution, look);
      readings.push({
        part: p.id,
        kind: "reading",
        side: { x: s.value.dx, y: s.value.dy },
        ways: PHONE_PX.map((px) => {
          const size = px * unit;
          const w = Math.max(textWidth(ctx, text, size, size, false, "700"), textWidth(ctx, ROOM_FOR, size, size, false, "700"));
          return { lines: [text], px, w: w + 0.6 * size, h: 1.35 * size };
        }),
      });
    }
  }
  return [...names, ...readings, ...values];
}

/** Where everything written goes on a phone. */
export function phoneLayout(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution | null, look: Look): Placed[] {
  const { unit, frame } = look.small!;
  const words = phoneWords(ctx, c, solution, look, unit);
  const bodies = new Map(c.parts.map((p) => [p.id, bodyOf(ctx, p, unit)]));
  const lines: Box[] = [];
  const stroke = (a: Pt, b: Pt) => lines.push({ x0: Math.min(a.x, b.x) * G - 3, y0: Math.min(a.y, b.y) * G - 3, x1: Math.max(a.x, b.x) * G + 3, y1: Math.max(a.y, b.y) * G + 3 });
  for (const w of c.wires) stroke(...edgeEnds(w));
  for (const p of c.parts) {
    const t = terminals(p);
    stroke(t.a.x + t.a.y < t.b.x + t.b.y ? t.a : t.b, t.a.x + t.a.y < t.b.x + t.b.y ? t.b : t.a);
  }
  if (look.junctionDots) for (const j of junctions(c)) lines.push(boxAt(j.x * G, j.y * G, 11, 11));
  for (const e of look.looseEnds ?? []) lines.push(boxAt(e.x * G, e.y * G, 14, 14));
  // The same question gets the same answer, and is asked at every frame while the current moves. A reading's
  // figures don't matter to the places, only the room it takes.
  const key = JSON.stringify([words.map((w) => (w.kind === "reading" ? { ...w, ways: w.ways.map((way) => way.w) } : w)), [...bodies], lines, frame, unit]);
  let placed = remembered.get(key);
  if (!placed) {
    placed = layOut(words, { bodies, lines, unit, frame: { x0: frame.x, y0: frame.y, x1: frame.x + frame.w, y1: frame.y + frame.h } });
    if (remembered.size > 40) remembered.clear();
    remembered.set(key, placed);
  }
  // Today's figures in yesterday's places.
  return placed.map((p) => (p.kind === "reading" ? { ...p, lines: words.find((w) => w.part === p.part && w.kind === "reading")!.ways[0].lines } : p));
}

const remembered = new Map<string, Placed[]>();

function drawPhoneWriting(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution | null, look: Look) {
  // A part being dragged takes its writing with it.
  const ghost = look.moving ? look.ghost?.part : undefined;
  const moved = ghost ? { ...c, parts: c.parts.map((p) => (p.id === ghost.id ? ghost : p)) } : c;
  const unit = look.small!.unit;
  const selected = look.screen ? moved.parts.find((p) => p.id === look.selectedPart) : undefined;
  const chosen = selected && selectionBox(ctx, selected, look);
  for (const w of phoneLayout(ctx, moved, solution, look)) {
    const size = w.px * unit;
    const x = (w.box.x0 + w.box.x1) / 2;
    const y = (w.box.y0 + w.box.y1) / 2;
    if (w.kind === "reading") {
      ctx.font = `700 ${size}px ${FONT}`;
      const width = ctx.measureText(w.lines[0]).width + 0.6 * size;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, w.box.y0, width, w.box.y1 - w.box.y0, 0.3 * size);
      ctx.fillStyle = look.screen ? "#1d2733" : PAPER;
      ctx.fill();
      ctx.fillStyle = look.screen ? "#b9f6ca" : INK;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(w.lines[0], x, y + 0.05 * size);
    } else {
      // Over the grid's dots while building, and over the selection's frame.
      const b = w.box;
      const framed = !!chosen && b.x0 < chosen.x1 && b.x1 > chosen.x0 && b.y0 < chosen.y1 && b.y1 > chosen.y0;
      if (look.grid || framed) {
        ctx.fillStyle = PAPER;
        ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      }
      w.lines.forEach((t, i) =>
        drawText(ctx, t, x, y + (i - (w.lines.length - 1) / 2) * size - (w.kind === "name" ? 0.08 * size : 0), {
          align: "center",
          baseline: "middle",
          size,
          subSize: subSizeFor(size, unit),
          subs: w.kind === "name",
          colour: ghost && w.part === ghost.id ? (look.ghost!.ok ? "#2e7d32" : "#c62828") : INK,
        }),
      );
    }
  }
}

const views = new Map<string, { x: number; y: number; w: number; h: number }>();

/** The view of a running circuit on a phone: as close as its drawing and writing allow, in a box of its own shape. */
export function phoneView(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution, look: Look, width: number, tallest: number) {
  // A slider moves a value many times a second: only what takes up room can change the view.
  const takes = c.parts.map((p) => [p.type, p.x, p.y, p.rot, p.label, p.flip, p.cells, p.showValue ? valueText(p, c.nonOhmic).length : 0]);
  const key = JSON.stringify([c.wires, takes, width, tallest]);
  const known = views.get(key);
  if (known) return known;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of [...c.wires.flatMap(edgeEnds), ...c.parts.flatMap((q) => Object.values(terminals(q)) as Pt[])]) {
    xs.push(p.x * G);
    ys.push(p.y * G);
  }
  const drawn: Box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  // The glow reaches the edge and no further. Its room is that of full brightness, lit or not, so that the view
  // doesn't jump as a lamp gets brighter or dimmer.
  const glows = c.parts
    .filter((p) => p.type === "lamp" || p.type === "led")
    .map((p) => {
      const across = 2 * glowRadius(p.type === "led", 1);
      return boxAt(p.x * G, p.y * G, across, across);
    });
  let view = { x: 0, y: 0, w: SCENE_W, h: SCENE_H };
  let w = Math.max(SCENE_W / 3, drawn.x1 - drawn.x0);
  // The writing's size follows the view, and the view must hold the writing: a few goes settle it.
  for (let go = 0; go < 4; go++) {
    const unit = w / width;
    const room = { x: drawn.x0 - 3 * G, y: drawn.y0 - 3 * G, w: drawn.x1 - drawn.x0 + 6 * G, h: drawn.y1 - drawn.y0 + 6 * G };
    const all = [...c.parts.map((p) => bodyOf(ctx, p, unit)), ...phoneLayout(ctx, c, solution, { ...look, small: { unit, frame: room } }).map((p) => p.box), drawn];
    const pad = 6 * unit;
    const x0 = Math.min(...all.map((b) => b.x0 - pad), ...glows.map((b) => b.x0));
    const y0 = Math.min(...all.map((b) => b.y0 - pad), ...glows.map((b) => b.y0));
    const x1 = Math.max(...all.map((b) => b.x1 + pad), ...glows.map((b) => b.x1));
    const y1 = Math.max(...all.map((b) => b.y1 + pad), ...glows.map((b) => b.y1));
    const shape = Math.min(tallest, Math.max(SCENE_H / SCENE_W, (y1 - y0) / Math.max(SCENE_W / 3, x1 - x0)));
    w = Math.max(SCENE_W / 3, x1 - x0, (y1 - y0) / shape);
    const settled = Math.abs(w - view.w) < 1;
    view = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - (w * shape) / 2, w, h: w * shape };
    if (settled) break;
  }
  if (views.size > 40) views.clear();
  views.set(key, view);
  return view;
}

/** Advance each wire's and part's dots by its current over `dt` seconds; the biggest current moves at `speed` units a second. */
export function advanceFlow(phase: Map<string, number>, c: Circuit, solution: Solution, dt: number, electrons: boolean, speed = 70) {
  const currents: Array<[string, number]> = [
    ...c.wires.map((w): [string, number] => [w, solution.wires[w] ?? 0]),
    ...c.parts.map((p): [string, number] => [p.id, solution.parts[p.id]?.I ?? 0]),
  ].filter(([, I]) => Math.abs(I) < SHORT_CURRENT);
  const biggest = Math.max(0, ...currents.map(([, I]) => Math.abs(I)));
  if (biggest < 1e-9) return;
  const k = (speed / biggest) * (electrons ? -1 : 1);
  for (const [key, I] of currents) {
    // Ends the dots along whichever way the edge or part is drawn: first point to second.
    phase.set(key, ((phase.get(key) ?? 0) + I * k * dt) % (DOT_SPACING * 1000));
  }
}

/** The extent of the drawing (empty circuit: null), measured by a dry run on a scratch canvas. */
export function measure(ctx: CanvasRenderingContext2D, c: Circuit, solution: Solution | null, look: Look): Bounds | null {
  const box = new Bounds();
  ctx.save();
  drawCircuit(ctx, c, solution, { ...look, screen: false, grid: false }, box);
  ctx.restore();
  return box.empty ? null : box;
}

/** A part's symbol on its own, for the palette buttons: centred and scaled to a w × h canvas. */
export function drawPaletteIcon(ctx: CanvasRenderingContext2D, type: PartType | "wire", w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (type === "wire") {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(w * 0.12, h * 0.75);
    ctx.lineTo(w * 0.5, h * 0.75);
    ctx.lineTo(w * 0.5, h * 0.25);
    ctx.lineTo(w * 0.88, h * 0.25);
    ctx.stroke();
    ctx.fillStyle = INK;
    for (const [x, y] of [
      [0.12, 0.75],
      [0.88, 0.25],
    ]) {
      ctx.beginPath();
      ctx.arc(w * x, h * y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  const p: Part = {
    id: "icon",
    type,
    x: 0,
    y: 0,
    rot: 0,
    label: "",
    emf: 0,
    r: 0,
    cells: 2,
    R: 1,
    ratedV: 2.5,
    watts: 10,
    colour: "red",
    Rmax: 1,
    closed: false,
    rating: 1,
    blown: false,
    showValue: false,
    flip: false,
  };
  const scale = Math.min(w / (2 * G + 6), h / (2 * halfHeight(type) + 10));
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);
  drawSymbol(ctx, p, INK, undefined, { screen: false, grid: false, junctionDots: false, readings: "none", glow: false, precision: "dp2" });
  if (type === "ammeter" || type === "voltmeter") {
    drawText(ctx, type === "ammeter" ? "A" : "V", 0, 0, { align: "center", baseline: "middle", size: 18 });
  }
  ctx.restore();
}
