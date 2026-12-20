// Teacher mode's remembered layout: the side panel or the floating panels, and
// where each floating panel sits (per tool), kept in localStorage. Pure, so it
// can be tested without a browser.

export type TeacherLayout = "side" | "floating";

export type PanelId = "data" | "controls";

export interface PanelPlace {
  /** The panel's top-left corner, px from the screen's top-left. */
  x: number;
  y: number;
  /** Folded down to its title bar. */
  collapsed: boolean;
}

export type PanelPlaces = Record<PanelId, PanelPlace>;

export const LAYOUT_KEY = "classkernel.teacher-mode.layout";
export const PLACES_KEY = (tool: string) => `classkernel.teacher-mode.panels.${tool}`;

/** How wide a floating panel is, px. */
export const PANEL_W = 360;
/** How far the arrow keys move a panel, px. */
export const NUDGE = 24;

export function validLayout(v: unknown): TeacherLayout {
  return v === "floating" ? "floating" : "side";
}

/** Where the panels start: the data top-left, the controls bottom-left, off the busiest part of a picture. */
export function startPlaces(screenW: number, screenH: number): PanelPlaces {
  // Top left and top right, each the height of the screen at most (they scroll),
  // so they never lie on each other; below about 800 px wide, one above the other.
  const wide = screenW >= 2 * PANEL_W + 48;
  return {
    data: { x: 16, y: 16, collapsed: false },
    controls: wide ? { x: screenW - PANEL_W - 16, y: 16, collapsed: false } : { x: 16, y: Math.max(16, screenH - 420), collapsed: false },
  };
}

/** Keeps a panel's title bar on the screen, whatever the screen's size now. */
export function clampPlace(p: PanelPlace, screenW: number, screenH: number, barH = 72): PanelPlace {
  const x = Math.min(Math.max(0, p.x), Math.max(0, screenW - 160));
  const y = Math.min(Math.max(0, p.y), Math.max(0, screenH - barH - 48));
  return { x: Math.round(x), y: Math.round(y), collapsed: !!p.collapsed };
}

function validPlace(v: unknown): PanelPlace | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.x !== "number" || typeof o.y !== "number" || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
  return { x: o.x, y: o.y, collapsed: o.collapsed === true };
}

/** The saved places, checked, or the starting ones; either way kept on the screen. */
export function validPlaces(v: unknown, screenW: number, screenH: number): PanelPlaces {
  const start = startPlaces(screenW, screenH);
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    data: clampPlace(validPlace(o.data) ?? start.data, screenW, screenH),
    controls: clampPlace(validPlace(o.controls) ?? start.controls, screenW, screenH),
  };
}

/** A panel moved by the arrow keys. */
export function nudge(p: PanelPlace, key: string, screenW: number, screenH: number): PanelPlace | null {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!d) return null;
  return clampPlace({ ...p, x: p.x + d[0] * NUDGE, y: p.y + d[1] * NUDGE }, screenW, screenH);
}

export function load(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing: it still works, it just isn't remembered.
  }
}
