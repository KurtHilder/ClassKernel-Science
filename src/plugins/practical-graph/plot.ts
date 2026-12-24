// Practical graph engine: readings in, a plotted graph out.
//
// The point of a physics practical graph is the gradient, so everything here
// serves that: a least-squares fit, axes on sensible round values, and the
// option to force the line through the origin when the theory says it must be
// proportional. Free of React and of the canvas element so the arithmetic can be
// tested without a browser.

import { MAX_CANVAS_PX, mm } from "../png";
import { formatFixed, formatSigFigs, superscript } from "../numbers";
import { Scale, formatTick, niceScale, tickValues } from "../scale";

export interface Reading {
  x: number;
  y: number;
}

export interface PlotSettings {
  title: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  /** Sheet size in millimetres. */
  widthMm: number;
  heightMm: number;
  showFit: boolean;
  /** Force the fit through (0, 0) — a directly proportional relationship. */
  throughOrigin: boolean;
  /** Include zero on both axes, so proportionality can be read off. */
  startAtZero: boolean;
  showGrid: boolean;
  /** Print the gradient, intercept and R² under the graph. */
  showStats: boolean;
  pointColor: string;
  lineColor: string;
}

export const DEFAULT_PLOT: PlotSettings = {
  title: "",
  xLabel: "",
  xUnit: "",
  yLabel: "",
  yUnit: "",
  widthMm: 160,
  heightMm: 115,
  showFit: true,
  throughOrigin: false,
  startAtZero: true,
  showGrid: true,
  showStats: true,
  pointColor: "#1b2733",
  lineColor: "#c0392b",
};

// ---------- the fit ----------

export interface FitResult {
  gradient: number;
  intercept: number;
  /**
   * How much of the spread the line accounts for. Measured about the mean for
   * an ordinary fit; about zero when the line is forced through the origin,
   * which is the convention for a no-intercept regression.
   */
  r2: number;
  n: number;
  throughOrigin: boolean;
}

/**
 * Least-squares straight line through the readings, or null when there isn't
 * one: fewer than two points, or every reading at the same x (a vertical line
 * has no gradient).
 */
export function fitLine(points: Reading[], throughOrigin = false): FitResult | null {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = pts.length;
  if (n < 2) return null;
  if (pts.every((p) => p.x === pts[0].x)) return null;

  if (throughOrigin) {
    const sumXY = pts.reduce((s, p) => s + p.x * p.y, 0);
    const sumXX = pts.reduce((s, p) => s + p.x * p.x, 0);
    if (sumXX === 0) return null;
    const gradient = sumXY / sumXX;
    const ssRes = pts.reduce((s, p) => s + (p.y - gradient * p.x) ** 2, 0);
    const ssTot = pts.reduce((s, p) => s + p.y * p.y, 0);
    return { gradient, intercept: 0, r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot, n, throughOrigin };
  }

  const meanX = pts.reduce((s, p) => s + p.x, 0) / n;
  const meanY = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of pts) {
    sxy += (p.x - meanX) * (p.y - meanY);
    sxx += (p.x - meanX) ** 2;
    syy += (p.y - meanY) ** 2;
  }
  if (sxx === 0) return null;
  const gradient = sxy / sxx;
  // Readings on a line through the origin leave an intercept of about 10⁻¹⁶
  // behind in floating point, which would print as "−4,44 × 10⁻¹⁶ V". Anything
  // under a billionth of the spread of the readings is that residue: zero.
  const ys = pts.map((p) => p.y);
  const residue = 1e-9 * (Math.max(...ys) - Math.min(...ys));
  const intercept = meanY - gradient * meanX;
  return {
    gradient,
    intercept: Math.abs(intercept) < residue ? 0 : intercept,
    r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy),
    n,
    throughOrigin,
  };
}

// ---------- layout ----------

/** Text sizes and spacings, in millimetres — a printed graph, so mm not px. */
const TITLE_MM = 4.6;
const LABEL_MM = 3.8;
const TICK_MM = 3.1;
const STATS_MM = 3.4;
const MARKER_MM = 2.6;

export type { Scale };

export interface PlotLayout {
  width: number;
  height: number;
  /** The plotting area, inside the axes. */
  left: number;
  top: number;
  plotW: number;
  plotH: number;
  xScale: Scale;
  yScale: Scale;
  xTicks: number[];
  yTicks: number[];
  fit: FitResult | null;
  tooLarge: boolean;
  /** No readings to draw yet. */
  empty: boolean;
}

const minus = (s: string) => s.replace(/^-/, "−");

/** A number on an axis, with a true minus sign. */
export const tickText = (value: number, scale: Scale) => minus(formatTick(value, scale.step));

/** Where a data value lands on the canvas. */
export function project(layout: PlotLayout, point: Reading): { x: number; y: number } {
  const { xScale: xs, yScale: ys } = layout;
  return {
    x: layout.left + ((point.x - xs.min) / (xs.max - xs.min)) * layout.plotW,
    y: layout.top + layout.plotH - ((point.y - ys.min) / (ys.max - ys.min)) * layout.plotH,
  };
}

export function computePlotLayout(readings: Reading[], v: PlotSettings): PlotLayout {
  const points = readings.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const width = Math.round(mm(v.widthMm));
  const height = Math.round(mm(v.heightMm));

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xScale = niceScale(Math.min(...xs), Math.max(...xs), v.startAtZero || v.throughOrigin);
  const yScale = niceScale(Math.min(...ys), Math.max(...ys), v.startAtZero || v.throughOrigin);
  const xTicks = tickValues(xScale);
  const yTicks = tickValues(yScale);

  // Margins are estimated from the text rather than measured, so the layout
  // stays pure: a digit is about 0.6 of the font size at this size.
  const widestYTick = Math.max(...yTicks.map((t) => formatTick(t, yScale.step).length), 1);
  const left = mm(3 + widestYTick * TICK_MM * 0.62 + (v.yLabel ? LABEL_MM + 2 : 0));
  const right = mm(4 + (xTicks.length ? formatTick(xScale.max, xScale.step).length * TICK_MM * 0.31 : 0));
  const top = mm(v.title ? TITLE_MM + 5 : 4);
  const bottom = mm(
    TICK_MM + 4 + (v.xLabel ? LABEL_MM + 2 : 0) + (v.showStats && v.showFit ? STATS_MM + 3 : 0),
  );

  return {
    width,
    height,
    left,
    top,
    plotW: Math.max(10, width - left - right),
    plotH: Math.max(10, height - top - bottom),
    xScale,
    yScale,
    xTicks,
    yTicks,
    fit: v.showFit ? fitLine(points, v.throughOrigin) : null,
    tooLarge: width > MAX_CANVAS_PX || height > MAX_CANVAS_PX,
    empty: points.length === 0,
  };
}

// ---------- painting ----------

/** The slice of a 2D context the painter uses (so tests can stand in for one). */
export interface PlotContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  measureText(text: string): { width: number };
}

export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** The pieces joined by `between` into lines that each fit; a piece that is too wide itself is broken at its spaces, or cut. */
export function wrap(pieces: string[], between: string, fits: (s: string) => boolean): string[] {
  const lines: string[] = [];
  for (const piece of pieces) {
    const joined = lines.length ? `${lines[lines.length - 1]}${between}${piece}` : piece;
    if (lines.length && fits(joined)) lines[lines.length - 1] = joined;
    else if (fits(piece)) lines.push(piece);
    else if (piece.includes(" ")) lines.push(...wrap(piece.split(" "), " ", fits));
    else {
      let rest = piece;
      while (!fits(rest) && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && !fits(rest.slice(0, n))) n--;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      lines.push(rest);
    }
  }
  return lines;
}

const font = (sizeMm: number, weight = "") => `${weight} ${Math.round(mm(sizeMm))}px "Segoe UI", Arial, sans-serif`.trim();

/** Is zero inside the axis, away from its ends? */
export function crossesZero(scale: { min: number; max: number }): boolean {
  return scale.min < 0 && scale.max > 0;
}

/** An axis title with its unit in brackets, e.g. "Extension (m)". */
export function axisCaption(label: string, unit: string): string {
  if (!label) return unit ? `(${unit})` : "";
  return unit ? `${label} (${unit})` : label;
}

type UnitFactor = [symbol: string, power: number];

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** "⁻²" → −2: superscript() from numbers.ts, the other way round. */
function fromSuperscript(text: string): number {
  return Number([...text].map((c) => (c === "⁻" ? "-" : SUPERSCRIPT_DIGITS.indexOf(c))).join(""));
}

/**
 * A unit written the IUPAP way — symbols joined by a middle dot, each with an
 * optional superscript power, "kg·m·s⁻²" — as its factors. Null for a unit
 * written any other way ("m/s", "s^2").
 */
function unitFactors(unit: string): UnitFactor[] | null {
  const factors: UnitFactor[] = [];
  for (const part of unit.split(/\s*[·⋅]\s*/)) {
    const match = /^([\p{L}\p{M}°%]+)(⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?$/u.exec(part);
    if (!match) return null;
    factors.push([match[1], match[2] ? fromSuperscript(match[2]) : 1]);
  }
  return factors;
}

function writeUnit(factors: UnitFactor[]): string {
  return factors.map(([symbol, power]) => (power === 1 ? symbol : symbol + superscript(power))).join("·");
}

/**
 * The gradient's unit, the y unit over the x unit, in IUPAP notation: "V·A⁻¹",
 * "N·m⁻¹", and "m·s⁻²" for metres against seconds squared. Each factor of a
 * compound x unit is inverted ("N" against "m·s⁻²" is "N·m⁻¹·s²"), a symbol on
 * both axes is gathered into one ("m·s⁻¹" against "s" is "m·s⁻²"), and a unit
 * against itself leaves none. A unit written another way is kept whole, in
 * brackets: "J·(m/s)⁻¹". An axis without a unit is a pure number, so the other's
 * unit stands alone ("m") or inverted ("s⁻¹").
 */
export function gradientUnit(yUnit: string, xUnit: string): string {
  const y = yUnit.trim();
  const x = xUnit.trim();
  if (!x) return y;
  const over = y ? unitFactors(y) : [];
  const under = unitFactors(x)?.map(([symbol, power]): UnitFactor => [symbol, -power]);
  if (over && under) {
    // Each symbol's powers added up, in the order the symbols first appear.
    const powers = new Map<string, number>();
    for (const [symbol, power] of [...over, ...under]) powers.set(symbol, (powers.get(symbol) ?? 0) + power);
    return writeUnit([...powers].filter(([, power]) => power !== 0));
  }
  const inverse = under ? writeUnit(under) : `(${x})⁻¹`;
  return y ? `${over ? y : `(${y})`}·${inverse}` : inverse;
}

/** What is written about the line: "gradient = 2,45 N·m⁻¹", "intercept = 0,10 N", "R² = 0,998", "n = 6". */
export function fitParts(fit: FitResult, v: PlotSettings): string[] {
  const unit = gradientUnit(v.yUnit, v.xUnit);
  const parts = [`gradient = ${minus(formatSigFigs(fit.gradient))}${unit ? ` ${unit}` : ""}`];
  if (!fit.throughOrigin) {
    parts.push(`intercept = ${minus(formatSigFigs(fit.intercept))}${v.yUnit ? ` ${v.yUnit}` : ""}`);
  } else {
    parts.push("through the origin");
  }
  parts.push(`R² = ${formatFixed(fit.r2, 4)}`);
  parts.push(`n = ${fit.n}`);
  return parts;
}

/** "gradient = 2,45 N·m⁻¹ · intercept = 0,10 N · R² = 0,998" */
export function describeFit(fit: FitResult, v: PlotSettings): string {
  return fitParts(fit, v).join("   ·   ");
}

/** Clip the fitted line to the plot area, or null if it never crosses it. */
export function fitSegment(layout: PlotLayout, fit: FitResult): [Reading, Reading] | null {
  const { xScale: xs, yScale: ys } = layout;
  const at = (x: number) => fit.gradient * x + fit.intercept;
  let x1 = xs.min;
  let x2 = xs.max;
  let y1 = at(x1);
  let y2 = at(x2);

  // Walk the ends in until both sit inside the y range.
  const clipEnd = (x: number, y: number): [number, number] | null => {
    if (y >= ys.min && y <= ys.max) return [x, y];
    if (fit.gradient === 0) return null;
    const bound = y < ys.min ? ys.min : ys.max;
    const cx = (bound - fit.intercept) / fit.gradient;
    if (cx < xs.min || cx > xs.max) return null;
    return [cx, bound];
  };

  const start = clipEnd(x1, y1);
  const end = clipEnd(x2, y2);
  if (!start || !end) return null;
  [x1, y1] = start;
  [x2, y2] = end;
  if (x1 === x2) return null;
  return [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ];
}

/** Which ticks get a number, where there isn't room for all: every so many, 0 among them. */
export function numbered(ticks: number[], every: number): number[] {
  const zero = Math.max(0, ticks.indexOf(0));
  return ticks.filter((_, i) => (i - zero) % every === 0);
}

/** The writing round the graph, in lines that fit the sheet, and how big it is: 1, or less where a small sheet needs that. */
export interface PlotText {
  title: string[];
  x: string[];
  y: string[];
  stats: string[];
  size: number;
}

/** From one line of writing to the next, as a share of its size. */
const LEAD = 1.25;
/** What the writing keeps clear of the sheet's edges. */
const EDGE_MM = 2;

/**
 * The layout with the writing measured: a title or a name that is too long for one line gets more, and the graph is that
 * much smaller. Where everything has room already, the layout stays as computePlotLayout() makes it.
 */
export function fitText(ctx: PlotContext, v: PlotSettings, base: PlotLayout): { layout: PlotLayout; writing: PlotText } {
  const { width, height } = base;
  const measured = (some: string[], sizeMm: number, weight = "") => {
    ctx.font = font(sizeMm, weight);
    return Math.max(0, ...some.map((s) => ctx.measureText(s).width));
  };
  const across = width - 2 * mm(EDGE_MM);
  const [xName, yName] = [words(axisCaption(v.xLabel, v.xUnit)), words(axisCaption(v.yLabel, v.yUnit))];
  const numbers = measured(base.yTicks.map((t) => tickText(t, base.yScale)), TICK_MM) + mm(2.4);
  const place = (size: number, most = Infinity) => {
    const lines = (some: string[], between: string, max: number, sizeMm: number, weight = "") => {
      const fits = (s: string) => measured([s], sizeMm * size, weight) <= max;
      const all = wrap(some, between, fits);
      if (all.length <= most) return all;
      let last = all[most - 1];
      while (last.length > 1 && !fits(`${last}…`)) last = last.slice(0, -1);
      return [...all.slice(0, most - 1), `${last}…`];
    };
    /** What the lines after the first take. */
    const more = (some: string[], sizeMm: number) => mm(Math.max(0, some.length - 1) * sizeMm * size * LEAD);
    const title = lines(words(v.title), " ", across, TITLE_MM, "600");
    const x = lines(xName, " ", across, LABEL_MM);
    const stats = v.showStats && v.showFit && base.fit ? lines(fitParts(base.fit, v), "   ·   ", across, STATS_MM) : [];
    const top = base.top + more(title, TITLE_MM);
    // A unit without a name has a place under the axis too.
    const alone = xName.length && !v.xLabel ? mm(LABEL_MM + 2) : 0;
    const bottom = height - base.top - base.plotH + alone + more(x, LABEL_MM) + more(stats, STATS_MM);
    const plotH = Math.max(10, height - top - bottom);
    const y = lines(yName, " ", Math.max(plotH, mm(10)), LABEL_MM);
    // The turned name's first line begins this far in, and the letters are about as wide as they are high.
    const left = Math.max(base.left, y.length ? mm(LABEL_MM + LABEL_MM * size + 1) + more(y, LABEL_MM) + numbers : 0);
    const plotW = Math.max(10, width - left - (width - base.left - base.plotW));
    return { layout: { ...base, left, top, plotW, plotH }, writing: { title, x, y, stats, size } };
  };
  // Smaller letters where the graph itself would get too little of a small sheet.
  const roomy = ({ layout }: ReturnType<typeof place>) => layout.plotH >= 0.8 * Math.min(0.5 * height, base.plotH) && layout.plotW >= 0.8 * Math.min(0.5 * width, base.plotW);
  for (const size of [1, 0.85, 0.7, 0.6]) {
    const placed = place(size);
    if (roomy(placed)) return placed;
  }
  // Whole sentences round a graph as small as a stamp: two lines of each.
  return place(0.6, 2);
}

export function paintPlot(ctx: PlotContext, readings: Reading[], v: PlotSettings, base: PlotLayout): void {
  const { layout, writing } = fitText(ctx, v, base);
  const points = readings.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const { left, top, plotW, plotH } = layout;
  const bottom = top + plotH;
  const right = left + plotW;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, layout.width, layout.height);

  // Gridlines first, so everything else sits on top of them.
  if (v.showGrid) {
    ctx.strokeStyle = "#d7dee6";
    ctx.lineWidth = Math.max(1, mm(0.18));
    ctx.beginPath();
    for (const t of layout.xTicks) {
      const { x } = project(layout, { x: t, y: layout.yScale.min });
      ctx.moveTo(Math.round(x) + 0.5, top);
      ctx.lineTo(Math.round(x) + 0.5, bottom);
    }
    for (const t of layout.yTicks) {
      const { y } = project(layout, { x: layout.xScale.min, y: t });
      ctx.moveTo(left, Math.round(y) + 0.5);
      ctx.lineTo(right, Math.round(y) + 0.5);
    }
    ctx.stroke();
  }

  // Axes.
  ctx.strokeStyle = "#1b2733";
  ctx.lineWidth = Math.max(1, mm(0.45));
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.stroke();

  // With negative readings the axes don't cross at zero: a thinner line marks it.
  const zeroX = crossesZero(layout.xScale);
  const zeroY = crossesZero(layout.yScale);
  if (zeroX || zeroY) {
    const zero = project(layout, { x: 0, y: 0 });
    ctx.lineWidth = Math.max(1, mm(0.25));
    ctx.beginPath();
    if (zeroX) {
      ctx.moveTo(Math.round(zero.x) + 0.5, top);
      ctx.lineTo(Math.round(zero.x) + 0.5, bottom);
    }
    if (zeroY) {
      ctx.moveTo(left, Math.round(zero.y) + 0.5);
      ctx.lineTo(right, Math.round(zero.y) + 0.5);
    }
    ctx.stroke();
  }

  // Tick marks and their numbers.
  ctx.fillStyle = "#1b2733";
  ctx.font = font(TICK_MM);
  ctx.lineWidth = Math.max(1, mm(0.35));
  const tickLen = mm(1.4);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.beginPath();
  for (const t of layout.xTicks) {
    const { x } = project(layout, { x: t, y: layout.yScale.min });
    ctx.moveTo(Math.round(x) + 0.5, bottom);
    ctx.lineTo(Math.round(x) + 0.5, bottom + tickLen);
  }
  ctx.stroke();
  const widest = Math.max(...layout.xTicks.map((t) => ctx.measureText(tickText(t, layout.xScale)).width));
  const every = Math.max(1, Math.ceil(((widest + mm(0.6)) * (layout.xTicks.length - 1)) / plotW));
  for (const t of numbered(layout.xTicks, every)) {
    const { x } = project(layout, { x: t, y: layout.yScale.min });
    ctx.fillText(tickText(t, layout.xScale), x, bottom + tickLen + mm(1));
  }

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  for (const t of layout.yTicks) {
    const { y } = project(layout, { x: layout.xScale.min, y: t });
    ctx.moveTo(left - tickLen, Math.round(y) + 0.5);
    ctx.lineTo(left, Math.round(y) + 0.5);
  }
  ctx.stroke();
  const everyRow = Math.max(1, Math.ceil((mm(TICK_MM * 0.9) * (layout.yTicks.length - 1)) / plotH));
  for (const t of numbered(layout.yTicks, everyRow)) {
    const { y } = project(layout, { x: layout.xScale.min, y: t });
    ctx.fillText(tickText(t, layout.yScale), left - tickLen - mm(1), y);
  }

  // The title and the names, each line under the middle of the graph unless that would take it past the sheet's edge.
  const row = (sizeMm: number) => mm(sizeMm * writing.size * LEAD);
  const centred = (lines: string[], y: number, sizeMm: number) =>
    lines.forEach((s, i) => {
      const half = ctx.measureText(s).width / 2;
      const x = Math.max(mm(EDGE_MM) + half, Math.min(layout.width - mm(EDGE_MM) - half, left + plotW / 2));
      ctx.fillText(s, x, y + i * row(sizeMm));
    });
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = font(TITLE_MM * writing.size, "600");
  centred(writing.title, mm(2), TITLE_MM);
  ctx.font = font(LABEL_MM * writing.size);
  centred(writing.x, bottom + tickLen + mm(1) + mm(TICK_MM + 1.5), LABEL_MM);
  if (writing.y.length) {
    // Rotated up the left-hand side, the way it is written on paper.
    ctx.save();
    ctx.translate(mm(LABEL_MM), top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = font(LABEL_MM * writing.size);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    writing.y.forEach((s, i) => ctx.fillText(s, 0, i * row(LABEL_MM)));
    ctx.restore();
  }

  // The fitted line, under the points so the readings stay readable.
  if (v.showFit && layout.fit) {
    const segment = fitSegment(layout, layout.fit);
    if (segment) {
      const a = project(layout, segment[0]);
      const b = project(layout, segment[1]);
      ctx.strokeStyle = v.lineColor;
      ctx.lineWidth = Math.max(1, mm(0.4));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // Readings as crosses — the convention on a practical graph, and easier to
  // read a value off than a filled dot.
  ctx.strokeStyle = v.pointColor;
  ctx.lineWidth = Math.max(1, mm(0.4));
  const arm = mm(MARKER_MM) / 2;
  ctx.beginPath();
  for (const p of points) {
    const { x, y } = project(layout, p);
    ctx.moveTo(x - arm, y - arm);
    ctx.lineTo(x + arm, y + arm);
    ctx.moveTo(x - arm, y + arm);
    ctx.lineTo(x + arm, y - arm);
  }
  ctx.stroke();

  if (writing.stats.length) {
    ctx.fillStyle = "#1b2733";
    ctx.font = font(STATS_MM * writing.size);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    centred(writing.stats, layout.height - mm(1.5) - (writing.stats.length - 1) * row(STATS_MM), STATS_MM);
  }
}

/** Size the canvas from the settings and draw. Returns the layout used. */
export function drawPlot(canvas: HTMLCanvasElement, readings: Reading[], v: PlotSettings): PlotLayout {
  const layout = computePlotLayout(readings, v);
  if (layout.tooLarge) return layout;
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (ctx) paintPlot(ctx, readings, v, layout);
  return layout;
}

// ---------- readings in ----------

/**
 * One reading, as typed or pasted: "0,55", "0.55", "1 200" (any kind of space), "−5", "1,2E-3".
 * Null when it isn't a number.
 */
export function parseReading(text: string): number | null {
  const s = text
    .trim()
    .replace(/^[−–]\s?/, "-")
    .replace(/(e)[−–]/i, "$1-")
    // A space only where it sets off thousands: "1 200", but not "1 200 5" or "0,5 200".
    .replace(/^[+-]?\d{1,3}(\s\d{3})+(?!\d)/, (thousands) => thousands.replace(/\s/g, ""))
    .replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Readings pasted from a spreadsheet or typed by hand: one pair per line,
 * separated by a tab, semicolon, spaces or a comma. A header row is skipped,
 * and "1,5" is read as a decimal comma unless the comma is doing the splitting.
 */
export function parseReadings(text: string): Reading[] {
  const out: Reading[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line.includes("\t")
      ? line.split("\t")
      : line.includes(";")
        ? line.split(";")
        : /\s/.test(line.trim())
          ? line.trim().split(/\s+/)
          : line.split(",");
    if (fields.length < 2) continue;
    // Split on spaces, "1 200 5" could be (1; 200) or (1 200; 5): leave it out rather than guess.
    if (fields.length > 2 && !/[\t;]/.test(line) && /\s/.test(line.trim())) continue;
    const x = parseReading(fields[0]);
    const y = parseReading(fields[1]);
    if (x !== null && y !== null) out.push({ x, y });
  }
  return out;
}

/**
 * Whether a paste holds pairs at all, or a single cell or column copied from a spreadsheet. "0,55" and "1 200" are
 * one number each; read as pairs they would be (0; 55) and (1; 200). So some line must be readable only as a pair.
 */
export function hasPairs(text: string): boolean {
  return text.split(/\r?\n/).some((line) => parseReading(line) === null && parseReadings(line).length > 0);
}

/** File name for a saved graph, from its title. */
export function fileNameFor(v: PlotSettings): string {
  const stem = v.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `${stem || "practical_graph"}.png`;
}
