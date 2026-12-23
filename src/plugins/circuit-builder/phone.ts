// Where the writing goes on a phone. There the writing is a set size on the
// screen, so next to the small symbols it is big, and the fixed places beside a
// part would run into wires and other parts. Each piece of writing is given the
// clear place nearest its own part instead: first on the side the paper would
// put it, then round about, then a little smaller (never under 9 px).

/** A rectangle in scene units. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Words {
  /** The part it belongs to. */
  part: string;
  kind: "name" | "value" | "reading";
  /** The side it goes on where there is room: one of (0, ±1) and (±1, 0). */
  side: { x: number; y: number };
  /** The ways of writing it (one line, or two), each a size on the screen in px: its box then, in scene units. */
  ways: Array<{ lines: string[]; px: number; w: number; h: number }>;
}

export interface Placed {
  part: string;
  kind: Words["kind"];
  lines: string[];
  px: number;
  box: Box;
  /** It lies no nearer its own part than another. */
  stray: boolean;
  /** No clear place was left: it lies where it covers least. */
  crowded: boolean;
}

export const boxAt = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });

/** How far apart two boxes are (0 when they touch or overlap). */
const apart = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** How far writing may stand from its part, in scene units (a grid step and a half). */
const REACH = 60;

/**
 * The best place round a part for writing w × h, of those `score` allows. It is given each place with its cost (the
 * less, the better the place) and answers what it then costs, never less, or Infinity; it is only asked about places
 * that could still win. Searched, not listed and sorted: this runs at every frame of a glide, on a phone.
 */
function search(body: Box, side: Words["side"], w: number, h: number, step: number, score: (b: Box, cost: number) => number): Box | undefined {
  const cx = (body.x0 + body.x1) / 2;
  const cy = (body.y0 + body.y1) / 2;
  const bx = (body.x1 - body.x0) / 2;
  const by = (body.y1 - body.y0) / 2;
  const nx = Math.ceil((bx + w / 2 + REACH) / step);
  const ny = Math.ceil((by + h / 2 + REACH) / step);
  let found: Box | undefined;
  let best = Infinity;
  // From the middle outwards: a good place is met early, and most of the rest then need no looking at.
  const outwards = (n: number) => Array.from({ length: 2 * n + 1 }, (_, k) => (k % 2 ? (k + 1) / 2 : -k / 2));
  const down = outwards(ny);
  for (const i of outwards(nx))
    for (const j of down) {
      // How far it stands clear of the symbol, sideways and up or down.
      const gx = Math.abs(i * step) - w / 2 - bx;
      const gy = Math.abs(j * step) - h / 2 - by;
      if (gx < 0 && gy < 0) continue;
      const gap = Math.hypot(Math.max(0, gx), Math.max(0, gy));
      if (gap > REACH) continue;
      // Along the side asked for, or across from it.
      const out = i * step * side.x + j * step * side.y;
      const along = Math.abs(side.x ? j * step : i * step);
      const clearBy = side.x ? bx + w / 2 : by + h / 2;
      const where = out >= clearBy ? 0 : out <= -clearBy ? 14 : 30;
      // Beside the part instead: then level with it, so it isn't read with the one above or below.
      const off = where === 30 ? 2 * Math.abs(side.x ? i * step : j * step) : 0;
      const cost = 3 * gap + along + off + where;
      // No place can score less than it costs.
      if (cost >= best) continue;
      const box = boxAt(cx + i * step, cy + j * step, w, h);
      const scored = score(box, cost);
      if (scored < best) [found, best] = [box, scored];
    }
  return found;
}

export interface Ground {
  /** Each part's symbol, by its id. */
  bodies: Map<string, Box>;
  /** Wires, leads, dots: everything else drawn that writing must not lie on. */
  lines: Box[];
  /** The part of the scene on the screen. */
  frame: Box;
  /** Scene units in one pixel of the screen. */
  unit: number;
}

function placeInOrder(all: Words[], ground: Ground): Placed[] {
  const { bodies, lines, frame, unit } = ground;
  /** The room round writing, and the little there is where nothing else will do. */
  const margin = 1.5 * unit;
  const tight = 0.3 * unit;
  const solid = [...lines, ...bodies.values()];
  const done: Placed[] = [];
  const grown = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by });
  const inside = (b: Box) => b.x0 >= frame.x0 + margin && b.y0 >= frame.y0 + margin && b.x1 <= frame.x1 - margin && b.y1 <= frame.y1 - margin;
  const clear = (b: Box, room: number) => {
    const g = grown(b, room);
    return !solid.some((s) => overlap(g, s) > 0) && !done.some((d) => overlap(g, d.box) > 0);
  };
  for (const words of all) {
    const body = bodies.get(words.part)!;
    // Is it nearer its own part than any other, so that nobody reads it with the wrong one?
    const own = (b: Box) => {
      const mine = 1.8 * apart(b, body) + 3 * unit;
      for (const [id, other] of bodies) if (id !== words.part && apart(b, other) < mine) return false;
      return true;
    };
    const step = Math.max(3, 2 * unit);
    let chosen: Placed | null = null;
    for (const [nearest, room] of [[true, margin], [false, margin], [false, tight]] as const) {
      for (const way of words.ways) {
        const box = search(body, words.side, way.w, way.h, step, (b, cost) => (inside(b) && clear(b, room) && (!nearest || own(b)) ? cost : Infinity));
        if (!box) continue;
        chosen = { part: words.part, kind: words.kind, lines: way.lines, px: way.px, box, stray: !nearest, crowded: false };
        break;
      }
      if (chosen) break;
    }
    if (!chosen) {
      const way = words.ways[words.ways.length - 1];
      const covered = (b: Box) => solid.reduce((sum, s) => sum + overlap(b, s), 0) + 4 * done.reduce((sum, d) => sum + overlap(b, d.box), 0);
      // Least covered first; between two alike, the better place.
      const box =
        search(body, words.side, way.w, way.h, step, (b, cost) => (inside(b) ? covered(b) * 1e4 + cost : Infinity)) ??
        boxAt((body.x0 + body.x1) / 2, body.y0 - way.h / 2, way.w, way.h);
      chosen = { part: words.part, kind: words.kind, lines: way.lines, px: way.px, box, stray: true, crowded: true };
    }
    done.push(chosen);
  }
  return done;
}

/** A place for every piece of writing. One that finds none is tried again first, before the others have taken the room. */
export function layOut(all: Words[], ground: Ground): Placed[] {
  let order = all;
  let best: Placed[] = [];
  let bestScore = Infinity;
  for (let go = 0; go < 6; go++) {
    const placed = placeInOrder(order, ground);
    const score = placed.reduce((sum, p) => sum + (p.crowded ? 1000 : 0) + (p.stray ? 10 : 0) + (11 - p.px), 0);
    if (score < bestScore) [best, bestScore] = [placed, score];
    // The ones with no room at all first; with none of those, the ones that had to make do.
    const none = order.filter((_, i) => placed[i].crowded);
    const first = none.length ? none : order.filter((_, i) => placed[i].stray || placed[i].px < 10);
    const next = [...first, ...order.filter((w) => !first.includes(w))];
    if (next.every((w, i) => w === order[i])) break;
    order = next;
  }
  return best;
}
