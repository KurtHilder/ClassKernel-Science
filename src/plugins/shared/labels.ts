// Labels for a crowded graph: each goes to the free place nearest to what it names, on a small map of what is already
// drawn. The map is made anew for every drawing; to look a place up takes well under a millisecond, however long a run is.

import { FONT, line, text } from "./canvas";

export type Point = [x: number, y: number];
/** Left, top, right and bottom. */
export type Area = [number, number, number, number];

/** The map's squares, in scene units. */
const SQUARE = 4;

/** A map of this area. A square is taken once something drawn touches it. */
export function mapOf([left, top, right, bottom]: Area) {
  const cols = Math.floor((right - left) / SQUARE);
  const rows = Math.floor((bottom - top) / SQUARE);
  const taken = new Uint8Array(cols * rows);
  // How many squares are taken above and to the left of each corner: four of these numbers say how many a box holds.
  const counts = new Uint32Array((cols + 1) * (rows + 1));
  let counted = false;
  const count = () => {
    for (let r = 0; r < rows; r++)
      for (let c = 0, inRow = 0; c < cols; c++) {
        inRow += taken[r * cols + c];
        counts[(r + 1) * (cols + 1) + c + 1] = counts[r * (cols + 1) + c + 1] + inRow;
      }
    counted = true;
  };
  const take = (x: number, y: number) => {
    const [c, r] = [Math.floor((x - left) / SQUARE), Math.floor((y - top) / SQUARE)];
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    taken[r * cols + c] = 1;
    counted = false;
  };
  return {
    /** Takes the squares along a line through these points. */
    line(points: Point[]) {
      for (let i = 1; i < points.length; i++) {
        const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
        const steps = Math.ceil((2 * Math.hypot(x2 - x1, y2 - y1)) / SQUARE) || 1;
        for (let s = 0; s <= steps; s++) take(x1 + ((x2 - x1) * s) / steps, y1 + ((y2 - y1) * s) / steps);
      }
    },
    /** Takes the squares of a box. */
    box([l, t, r, b]: Area) {
      for (let y = t; y < b + SQUARE; y += SQUARE) for (let x = l; x < r + SQUARE; x += SQUARE) take(Math.min(x, r), Math.min(y, b));
    },
    /**
     * The free place for a box `w` wide and `h` high that is nearest to one of these points, the earlier points before
     * the later ones: its middle, its point, and how far its edge is from it. Null if there is no room left.
     */
    nearest(w: number, h: number, points: Point[]) {
      if (!counted) count();
      const [wide, high] = [Math.ceil(w / SQUARE), Math.ceil(h / SQUARE)];
      let best: { at: Point; to: Point; away: number } | null = null;
      let least = Infinity;
      for (let i = 0; i < points.length; i++) {
        // The row with its middle nearest to the point first, then those above and below it, further and further out.
        const [px, py] = points[i];
        const nearRow = Math.round((py - top) / SQUARE - high / 2);
        for (let k = 0; k <= 2 * (rows + Math.abs(nearRow)); k++) {
          const r = nearRow + (k % 2 ? 1 : -1) * Math.ceil(k / 2);
          const y = top + (r + high / 2) * SQUARE;
          // Of places just as near, the one with its middle nearest; and a later point's place only if it is nearer by 2.
          const dy = Math.abs(py - y);
          const fixed = Math.max(0, dy - h / 2) + 0.05 * dy + 2 * i;
          if (fixed >= least + SQUARE) break;
          if (r < 0 || r + high > rows) continue;
          const reach = Math.min(least - fixed, right - left);
          const from = Math.max(0, Math.floor((px - w / 2 - reach - left) / SQUARE - wide / 2));
          const until = Math.min(cols - wide, Math.ceil((px + w / 2 + reach - left) / SQUARE - wide / 2));
          const [above, below] = [r * (cols + 1), (r + high) * (cols + 1)];
          for (let c = from; c <= until; c++) {
            if (counts[below + c + wide] - counts[below + c] - counts[above + c + wide] + counts[above + c] > 0) continue;
            const x = left + (c + wide / 2) * SQUARE;
            const dx = Math.abs(px - x);
            const away = Math.hypot(Math.max(0, dx - w / 2), Math.max(0, dy - h / 2));
            const cost = away + 0.05 * (dx + dy) + 2 * i;
            if (cost >= least) continue;
            least = cost;
            best = { at: [x, y], to: points[i], away };
          }
        }
      }
      return best;
    },
  };
}

/**
 * Writes labels in this area, clear of these lines and of each other: each at the free place nearest to the first of
 * its points, or to a later one where that has more room. From further off, a thin line leads back to the point.
 */
export function labeller(ctx: CanvasRenderingContext2D, area: Area, lines: Point[][]) {
  const map = mapOf(area);
  lines.forEach(map.line);
  return (words: string, points: Point[], size: number, colour: string, weight = "400") => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const [w, h] = [ctx.measureText(words).width + 10, size + 6];
    const place = map.nearest(w, h, points);
    if (!place) return;
    const [x, y] = place.at;
    if (place.away > 20) {
      const [px, py] = place.to;
      const from: Point = [Math.min(x + w / 2, Math.max(x - w / 2, px)), Math.min(y + h / 2, Math.max(y - h / 2, py))];
      const back: Point = [px + ((from[0] - px) * 4) / place.away, py + ((from[1] - py) * 4) / place.away];
      ctx.strokeStyle = colour;
      ctx.lineWidth = 0.8;
      line(ctx, ...from, ...back);
      map.line([from, back]);
    }
    map.box([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
    text(ctx, words, x, y, "center", size, colour, weight);
  };
}
