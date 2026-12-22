import { RefObject, useEffect, useRef } from "react";

/** Whether a simulation's pictures need drawing again. */
export interface Redraw {
  /** Something changed without a render (a drag, the pointer over a point): draw at the next frame. */
  mark: () => void;
  /** Whether to draw now. The loop asks once a frame. */
  due: () => boolean;
}

/** What a drawing goes by besides the tool's own numbers: the canvases, the size of their boxes, how sharp the screen is. */
function surroundings(pictures: Array<RefObject<HTMLCanvasElement>>): unknown[] {
  const each = pictures.flatMap(({ current }) => {
    const box = current?.parentElement?.getBoundingClientRect();
    return [current, box?.width, box?.height];
  });
  return [window.devicePixelRatio, ...each];
}

/**
 * For a simulation's loop, so that it draws only when something has changed:
 * after every render, when a picture's box changes size (a narrower window, a
 * scrollbar), when teacher mode puts a new canvas in its place, when the page
 * comes back into view, and when the tool says so with `mark`, as it does in
 * every frame in which something moves. A simulation at rest then costs next
 * to nothing.
 *
 * ClassKernel Science's own.
 */
export function useRedraw(...pictures: Array<RefObject<HTMLCanvasElement>>): Redraw {
  const marked = useRef(true);
  marked.current = true;
  const redraw = useRef<Redraw | null>(null);
  if (!redraw.current) {
    let drawnFor: unknown[] = [];
    redraw.current = {
      mark: () => {
        marked.current = true;
      },
      due: () => {
        const now = surroundings(pictures);
        if (!marked.current && now.every((x, i) => x === drawnFor[i])) return false;
        marked.current = false;
        drawnFor = now;
        return true;
      },
    };
  }
  // A page left for a while may have lost its pictures (a phone short of memory, a laptop back from sleep).
  useEffect(() => {
    const mark = () => redraw.current?.mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, []);
  return redraw.current;
}
