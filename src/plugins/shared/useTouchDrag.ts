import { RefObject, useEffect, useRef } from "react";

/**
 * Fingers on a picture with something in it to drag. The finger that drags
 * doesn't scroll the page as well; anywhere else on the picture it does. Two
 * fingers zoom, so a second one lets go of what the first was dragging. (CSS's
 * `touch-action` can't tell these apart: it holds for a whole picture.)
 *
 * `classView` says when teacher mode's canvas takes this one's place.
 * ClassKernel Science's own.
 */
export function useTouchDrag(picture: RefObject<HTMLCanvasElement>, dragging: () => boolean, letGo: () => void, classView: boolean): void {
  const now = useRef({ dragging, letGo });
  now.current = { dragging, letGo };
  useEffect(() => {
    const canvas = picture.current;
    if (!canvas) return;
    // The browser sends these after the pointer events, so by now the tool knows what was grabbed.
    const onStart = (e: TouchEvent) => {
      if (e.targetTouches.length > 1 && now.current.dragging()) now.current.letGo();
    };
    const onMove = (e: TouchEvent) => {
      if (e.cancelable && now.current.dragging()) e.preventDefault();
    };
    canvas.addEventListener("touchstart", onStart, { passive: true });
    canvas.addEventListener("touchmove", onMove, { passive: false }); // React's own can't stop the scrolling
    return () => {
      canvas.removeEventListener("touchstart", onStart);
      canvas.removeEventListener("touchmove", onMove);
    };
  }, [picture, classView]);
}
