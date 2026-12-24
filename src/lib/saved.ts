// The settings that a tool remembers on this computer (localStorage): read when it opens, checked, and written a
// moment after the last change. Where the browser keeps nothing, as in some private windows, everything still works
// until the page closes.

const waiting = new Map<string, () => string>();
let timer: ReturnType<typeof setTimeout> | undefined;

function write() {
  clearTimeout(timer);
  for (const [key, text] of waiting) {
    try {
      localStorage.setItem(key, text());
    } catch {
      // Not remembered on this computer.
    }
  }
  waiting.clear();
}

/** Remember a setting 0,3 s after its last change, so that dragging a slider writes once and not at every movement. */
export function remember<T>(key: string, value: T, toText: (value: T) => string = JSON.stringify) {
  waiting.set(key, () => toText(value));
  clearTimeout(timer);
  timer = setTimeout(write, 300);
}

// Or at once when the page is left or put away: a phone may close it without another word. (The unit tests have no window.)
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", write);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") write();
  });
}

/** What was remembered, as it was written, or null. */
export function savedText(key: string): string | null {
  const text = waiting.get(key);
  if (text) return text();
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** What was remembered, or null: anything at all, so the tool must check it. */
export function saved(key: string): unknown {
  try {
    return JSON.parse(savedText(key) ?? "null");
  } catch {
    return null; // damaged
  }
}

type Checks<T> = { [K in keyof T]?: (value: T[K]) => boolean };

/**
 * The remembered settings in the shape of `start`. One that is missing, of another type or refused by its check (damaged,
 * or another version's) is `start`'s: a value that the tool's own boxes don't allow could freeze it at every visit.
 */
export function loadSaved<T extends object>(key: string, start: T, checks: Checks<T> = {}): T {
  const found = (saved(key) ?? {}) as Partial<T>;
  const out = { ...start };
  for (const k of Object.keys(start) as Array<keyof T>) {
    const v = found[k] as T[typeof k];
    const same = v !== null && typeof v === typeof start[k] && Array.isArray(v) === Array.isArray(start[k]);
    if (same && (typeof v !== "number" || Number.isFinite(v)) && (checks[k]?.(v) ?? true)) out[k] = v;
  }
  return out;
}

/** For `loadSaved`: a number from `least` to `most`, the limits of its box. */
export const between = (least: number, most: number) => (v: number) => v >= least && v <= most;

/** For `loadSaved`: one of the choices offered. */
export const oneOf = <V>(choices: readonly V[]) => (v: V) => choices.includes(v);
