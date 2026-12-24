// Graph paper drawing engine: settings in, pixels out.
//
// Everything is worked out in real-world millimetres and rendered at 300 dpi, so
// a saved PNG prints — and inserts into Word — at exactly the size shown on
// screen. Kept free of React and of the canvas element itself so the geometry
// can be tested without a browser. The PNG encoding and the number formatting
// are shared with the other plugins (../png, ../numbers).

import { MAX_CANVAS_PX, PX_PER_MM } from "../png";
import { formatNumber } from "../numbers";
import { sizePreview } from "../shared/canvas";

// Automatic line weights are anchored to a 10 mm block and scale from there.
const MINOR_W = 2;
const MAJOR_W = 4;
const AXIS_W = 7;
const BASE_MM = 10;
/** Arrowhead width ÷ length — keeps the head's shape at any size. */
const ARROW_RATIO = 22 / 55;

/**
 * Which quadrants the sheet shows, and so where the axes cross:
 * "first" — origin bottom-left; "top" — quadrants 1 & 2, the y-axis up the middle;
 * "right" — quadrants 1 & 4, the x-axis across the middle; "all" — both in the middle.
 */
export type Quadrants = "first" | "top" | "right" | "all";

export interface GraphPaperSettings {
  /** Major blocks across and up. */
  xMajor: number;
  yMajor: number;
  /** Minor squares inside each block. */
  xMinor: number;
  yMinor: number;
  /** Block size in millimetres. */
  xMm: number;
  yMm: number;

  /** Scale the line weights with the block size instead of setting them by hand. */
  autoWeights: boolean;
  /** Manual line weights, in millimetres. */
  xMajorW: number;
  xMinorW: number;
  yMajorW: number;
  yMinorW: number;
  axisW: number;

  yAxisLine: boolean;
  yArrowTop: boolean;
  yArrowBottom: boolean;
  xAxisLine: boolean;
  xArrowRight: boolean;
  xArrowLeft: boolean;
  quadrants: Quadrants;
  /** Arrowhead length in millimetres. */
  arrowSize: number;

  xTicks: boolean;
  yTicks: boolean;
  xTickLen: number;
  xTickW: number;
  yTickLen: number;
  yTickW: number;

  majorColor: string;
  minorColor: string;
  xAxisColor: string;
  yAxisColor: string;
  tickColor: string;
}

export const DEFAULT_GRAPH_PAPER: GraphPaperSettings = {
  xMajor: 10,
  yMajor: 8,
  xMinor: 5,
  yMinor: 5,
  xMm: 10,
  yMm: 10,

  autoWeights: false,
  xMajorW: 0.2,
  xMinorW: 0.1,
  yMajorW: 0.2,
  yMinorW: 0.1,
  axisW: 0.3,

  yAxisLine: true,
  yArrowTop: true,
  yArrowBottom: false,
  xAxisLine: true,
  xArrowRight: true,
  xArrowLeft: false,
  quadrants: "first",
  arrowSize: 2,

  xTicks: true,
  yTicks: true,
  xTickLen: 1,
  xTickW: 0.3,
  yTickLen: 1,
  yTickW: 0.3,

  majorColor: "#8ba4c7",
  minorColor: "#a8bedd",
  xAxisColor: "#1b2733",
  yAxisColor: "#1b2733",
  tickColor: "#1b2733",
};

/** Everything the painter needs, in device pixels. */
export interface GraphPaperLayout {
  /** Full canvas, grid plus the padding that arrows and ticks need. */
  width: number;
  height: number;
  /** The grid itself. */
  gridW: number;
  gridH: number;
  padLeft: number;
  padTop: number;
  /** Pixels per major block. */
  pxX: number;
  pxY: number;
  minorWv: number;
  minorWh: number;
  majorWv: number;
  majorWh: number;
  axisWx: number;
  axisWy: number;
  arrowLen: number;
  arrowHalf: number;
  xTickHalf: number;
  yTickHalf: number;
  xTickWpx: number;
  yTickWpx: number;
  /** Outer major gridlines are inset by half their width so they aren't clipped. */
  edgeV: number;
  edgeH: number;
  /** The major gridlines the axes sit on: column from the left, row from the top. */
  originI: number;
  originJ: number;
  /** Axis positions, sitting exactly on those gridlines. */
  yAxisX: number;
  xAxisY: number;
  /** An axis on the outer edge needs room outside the grid for its arrows and ticks. */
  yAxisLeft: boolean;
  xAxisBottom: boolean;
  /** True when the drawing would exceed what a canvas can hold. */
  tooLarge: boolean;
}

export function computeLayout(v: GraphPaperSettings): GraphPaperLayout {
  const pxX = v.xMm * PX_PER_MM;
  const pxY = v.yMm * PX_PER_MM;
  const gridW = Math.round(v.xMajor * pxX);
  const gridH = Math.round(v.yMajor * pxY);

  // Automatic weights scale with the block size — vertical lines follow x,
  // horizontal lines follow y. Manual weights are millimetres, straight to px.
  const sx = v.xMm / BASE_MM;
  const sy = v.yMm / BASE_MM;
  const minorWv = v.autoWeights ? Math.max(1, MINOR_W * sx) : Math.max(1, v.xMinorW * PX_PER_MM);
  const minorWh = v.autoWeights ? Math.max(1, MINOR_W * sy) : Math.max(1, v.yMinorW * PX_PER_MM);
  const majorWv = v.autoWeights ? Math.max(1, MAJOR_W * sx) : Math.max(1, v.xMajorW * PX_PER_MM);
  const majorWh = v.autoWeights ? Math.max(1, MAJOR_W * sy) : Math.max(1, v.yMajorW * PX_PER_MM);
  const axisWy = v.autoWeights ? Math.max(1.5, AXIS_W * sx) : Math.max(1, v.axisW * PX_PER_MM);
  const axisWx = v.autoWeights ? Math.max(1.5, AXIS_W * sy) : Math.max(1, v.axisW * PX_PER_MM);

  const arrowLen = v.arrowSize * PX_PER_MM;
  const arrowHalf = arrowLen * ARROW_RATIO;

  // Tick lengths are distances; their weights follow the axis in automatic mode.
  const xTickHalf = (v.xTickLen * PX_PER_MM) / 2;
  const yTickHalf = (v.yTickLen * PX_PER_MM) / 2;
  const xTickWpx = v.autoWeights ? axisWx : Math.max(1, v.xTickW * PX_PER_MM);
  const yTickWpx = v.autoWeights ? axisWy : Math.max(1, v.yTickW * PX_PER_MM);

  const edgeV = Math.ceil(majorWv / 2);
  const edgeH = Math.ceil(majorWh / 2);
  // A centred axis sits on the middle major gridline. With an odd number of
  // blocks the spare one goes to the positive side: right of the y-axis, above
  // the x-axis.
  const yAxisMiddle = v.quadrants === "top" || v.quadrants === "all";
  const xAxisMiddle = v.quadrants === "right" || v.quadrants === "all";
  const originI = yAxisMiddle ? Math.floor(v.xMajor / 2) : 0;
  const originJ = xAxisMiddle ? Math.round(v.yMajor / 2) : v.yMajor;
  const yAxisLeft = originI === 0;
  const xAxisBottom = originJ === v.yMajor;
  // Placed exactly where paint() draws that major gridline.
  const yAxisX = Math.min(Math.max(Math.round(originI * pxX), edgeV), gridW - edgeV);
  const xAxisY = Math.min(Math.max(Math.round(originJ * pxY), edgeH), gridH - edgeH);

  // Padding so axis lines, arrowheads and ticks sit outside the grid uncut.
  const padLeft = Math.max(
    v.yAxisLine && yAxisLeft ? Math.ceil(Math.max(arrowHalf, axisWy / 2)) + 2 : 0,
    v.yTicks && yAxisLeft ? Math.ceil(yTickHalf + yTickWpx / 2) + 2 : 0,
    v.xAxisLine && v.xArrowLeft ? Math.ceil(arrowLen) + 2 : 0,
    // With the y-axis off the edge, the x-axis has a tick on the left edge too.
    v.xTicks && !yAxisLeft ? Math.ceil(xTickWpx / 2) + 1 : 0,
  );
  const padTop = Math.max(
    v.yAxisLine && v.yArrowTop ? Math.ceil(arrowLen) + 2 : 0,
    v.yTicks ? Math.ceil(yTickWpx / 2) + 1 : 0,
  );
  const padBottom = Math.max(
    v.yAxisLine && v.yArrowBottom ? Math.ceil(arrowLen) + 2 : 0,
    v.xAxisLine && xAxisBottom
      ? Math.ceil(v.xArrowRight || v.xArrowLeft ? Math.max(arrowHalf, axisWx / 2) : axisWx / 2) + 2
      : 0,
    v.xTicks && xAxisBottom ? Math.ceil(xTickHalf + xTickWpx / 2) + 2 : 0,
    v.yTicks ? Math.ceil(yTickWpx / 2) + 1 : 0,
  );
  const padRight = Math.max(
    v.xAxisLine && v.xArrowRight ? Math.ceil(arrowLen) + 2 : 0,
    v.xTicks ? Math.ceil(xTickWpx / 2) + 1 : 0,
  );

  const width = gridW + padLeft + padRight;
  const height = gridH + padTop + padBottom;

  return {
    width,
    height,
    gridW,
    gridH,
    padLeft,
    padTop,
    pxX,
    pxY,
    minorWv,
    minorWh,
    majorWv,
    majorWh,
    axisWx,
    axisWy,
    arrowLen,
    arrowHalf,
    xTickHalf,
    yTickHalf,
    xTickWpx,
    yTickWpx,
    edgeV,
    edgeH,
    originI,
    originJ,
    yAxisX,
    xAxisY,
    yAxisLeft,
    xAxisBottom,
    tooLarge: width > MAX_CANVAS_PX || height > MAX_CANVAS_PX,
  };
}

/** The slice of a 2D context the painter uses (so tests can stand in for one). */
export interface PaintContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  translate(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  stroke(): void;
  fill(): void;
}

function arrowhead(
  ctx: PaintContext,
  tipX: number,
  tipY: number,
  dir: "up" | "down" | "left" | "right",
  len: number,
  half: number,
): void {
  ctx.beginPath();
  if (dir === "up") {
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - half, tipY + len);
    ctx.lineTo(tipX + half, tipY + len);
  } else if (dir === "down") {
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - half, tipY - len);
    ctx.lineTo(tipX + half, tipY - len);
  } else if (dir === "left") {
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX + len, tipY - half);
    ctx.lineTo(tipX + len, tipY + half);
  } else {
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - len, tipY - half);
    ctx.lineTo(tipX - len, tipY + half);
  }
  ctx.closePath();
  ctx.fill();
}

/** Paint one sheet onto a context already sized to `layout`. */
export function paint(ctx: PaintContext, v: GraphPaperSettings, layout: GraphPaperLayout): void {
  const { gridW: w, gridH: h } = layout;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.translate(layout.padLeft, layout.padTop); // from here on, grid coordinates

  const minorStepX = layout.pxX / v.xMinor;
  const minorStepY = layout.pxY / v.yMinor;

  // Minor gridlines: vertical first (their weight follows x), then horizontal.
  ctx.strokeStyle = v.minorColor;
  ctx.lineWidth = layout.minorWv;
  ctx.beginPath();
  for (let i = 0; i <= v.xMajor * v.xMinor; i++) {
    if (i % v.xMinor === 0) continue; // a major line goes here instead
    const px = Math.round(i * minorStepX) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  ctx.stroke();

  ctx.lineWidth = layout.minorWh;
  ctx.beginPath();
  for (let j = 0; j <= v.yMajor * v.yMinor; j++) {
    if (j % v.yMinor === 0) continue;
    const py = Math.round(j * minorStepY) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
  }
  ctx.stroke();

  // Major gridlines, the outermost ones nudged inside the canvas.
  ctx.strokeStyle = v.majorColor;
  ctx.lineWidth = layout.majorWv;
  ctx.beginPath();
  for (let i = 0; i <= v.xMajor; i++) {
    const px = Math.min(Math.max(Math.round(i * layout.pxX), layout.edgeV), w - layout.edgeV);
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  ctx.stroke();

  ctx.lineWidth = layout.majorWh;
  ctx.beginPath();
  for (let j = 0; j <= v.yMajor; j++) {
    const py = Math.min(Math.max(Math.round(j * layout.pxY), layout.edgeH), h - layout.edgeH);
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
  }
  ctx.stroke();

  // Axis lines and their arrowheads (each axis carries its own colour).
  if (v.yAxisLine) {
    ctx.strokeStyle = v.yAxisColor;
    ctx.fillStyle = v.yAxisColor;
    ctx.lineWidth = layout.axisWy;
    ctx.beginPath();
    ctx.moveTo(layout.yAxisX, 0);
    ctx.lineTo(layout.yAxisX, h);
    ctx.stroke();
    if (v.yArrowTop) arrowhead(ctx, layout.yAxisX, -layout.arrowLen, "up", layout.arrowLen, layout.arrowHalf);
    if (v.yArrowBottom) {
      arrowhead(ctx, layout.yAxisX, h + layout.arrowLen, "down", layout.arrowLen, layout.arrowHalf);
    }
  }

  if (v.xAxisLine) {
    ctx.strokeStyle = v.xAxisColor;
    ctx.fillStyle = v.xAxisColor;
    ctx.lineWidth = layout.axisWx;
    ctx.beginPath();
    ctx.moveTo(0, layout.xAxisY);
    ctx.lineTo(w, layout.xAxisY);
    ctx.stroke();
    if (v.xArrowRight) {
      arrowhead(ctx, w + layout.arrowLen, layout.xAxisY, "right", layout.arrowLen, layout.arrowHalf);
    }
    if (v.xArrowLeft) {
      arrowhead(ctx, -layout.arrowLen, layout.xAxisY, "left", layout.arrowLen, layout.arrowHalf);
    }
  }

  // Ticks straddle their axis, and the one at the origin is left out.
  ctx.strokeStyle = v.tickColor;

  if (v.xTicks) {
    ctx.lineWidth = layout.xTickWpx;
    ctx.beginPath();
    for (let i = 0; i <= v.xMajor; i++) {
      if (i === layout.originI) continue; // where the y-axis crosses
      const cx = Math.round(i * layout.pxX) + 0.5;
      ctx.moveTo(cx, layout.xAxisY - layout.xTickHalf);
      ctx.lineTo(cx, layout.xAxisY + layout.xTickHalf);
    }
    ctx.stroke();
  }

  if (v.yTicks) {
    ctx.lineWidth = layout.yTickWpx;
    ctx.beginPath();
    for (let j = 0; j <= v.yMajor; j++) {
      if (j === layout.originJ) continue; // where the x-axis crosses
      const cy = Math.round(j * layout.pxY) + 0.5;
      ctx.moveTo(layout.yAxisX - layout.yTickHalf, cy);
      ctx.lineTo(layout.yAxisX + layout.yTickHalf, cy);
    }
    ctx.stroke();
  }
}

/**
 * Size the canvas from the settings and draw. Returns the layout used.
 * `preview`: for the page, as sharp as the screen is, not for a saved picture.
 */
export function drawOnCanvas(canvas: HTMLCanvasElement, v: GraphPaperSettings, preview = false): GraphPaperLayout {
  const layout = computeLayout(v);
  if (layout.tooLarge) return layout;
  let scale = 1;
  if (preview) scale = sizePreview(canvas, layout.width, layout.height);
  else {
    canvas.width = layout.width;
    canvas.height = layout.height;
  }
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(scale, 0, 0, scale, 0, 0);
  if (ctx) paint(ctx, v, layout);
  return layout;
}

/** "100 mm × 80 mm (10 cm × 8 cm)" for the size readout. */
export function describeSize(v: GraphPaperSettings): string {
  const w = v.xMajor * v.xMm;
  const h = v.yMajor * v.yMm;
  return `${formatNumber(w)} mm × ${formatNumber(h)} mm (${formatNumber(w / 10)} cm × ${formatNumber(h / 10)} cm)`;
}

/** File name for a saved sheet, e.g. graph_paper_10x8.png. */
export function fileNameFor(v: GraphPaperSettings): string {
  return `graph_paper_${v.xMajor}x${v.yMajor}.png`;
}
