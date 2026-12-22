// Where the notes on the pH graph go: each beside what it names, in its first place unless the curve, a dashed line or
// another note is there, or the edge of the picture.

export interface Place {
  x: number;
  /** The line the words stand on. */
  y: number;
  /** Whether they start or end at x. */
  anchor: "start" | "end";
}

export interface Note {
  text: string;
  /** Where it may go, the best place first. */
  places: Place[];
}

export interface Around {
  /** The whole curve, not only the part drawn so far, so that no note moves while the burette runs. */
  curve: Array<[x: number, y: number]>;
  /** Dashed lines, from top to bottom. */
  lines: number[];
  left: number;
  right: number;
}

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** What the words cover: their length is a guess that is a little too long in any font. */
export function noteBox({ x, y, anchor }: Place, text: string, size: number): Box {
  const long = text.length * size * 0.5;
  const x1 = anchor === "start" ? x : x - long;
  return { x1, y1: y - size * 0.8, x2: x1 + long, y2: y + size * 0.2 };
}

const meet = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** A place for each note, in their order. */
export function placeNotes(notes: Note[], size: number, around: Around): Place[] {
  const taken: Box[] = [];
  return notes.map(({ text, places }) => {
    const trouble = places.map((place) => {
      const box = noteBox(place, text, size);
      const struck = around.curve.some(([x, y], i) => {
        const [x0, y0] = around.curve[Math.max(0, i - 1)];
        return meet(box, { x1: Math.min(x0, x), y1: Math.min(y0, y), x2: Math.max(x0, x), y2: Math.max(y0, y) });
      });
      return (
        (box.x1 < around.left || box.x2 > around.right ? 8 : 0) +
        (taken.some((other) => meet(box, other)) ? 4 : 0) +
        (struck ? 2 : 0) +
        (around.lines.some((x) => box.x1 < x && x < box.x2) ? 1 : 0)
      );
    });
    const best = places[trouble.indexOf(Math.min(...trouble))];
    taken.push(noteBox(best, text, size));
    return best;
  });
}
