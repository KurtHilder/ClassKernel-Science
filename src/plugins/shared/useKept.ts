import { Dispatch, SetStateAction, useEffect, useState } from "react";

// What is typed into a tool, kept by this browser tab: Back, another tool or a
// reload finds it as it was left. It goes with the tab (sessionStorage), so
// that the next person to open the site doesn't find it, such as a draft test
// question. A browser can reopen a closed tab with the work in it, so a tool
// also needs a Reset. ClassKernel Science's own.

const prefix = (tool: string) => `classkernel.kept.${tool}.`;

/** The tools being opened with what was kept for them, until they have shown it. */
const opening = new Set<string>();

/**
 * useState that this tab keeps, for one tool (its id in registry.ts), under a
 * name of its own. What was kept is used only if it `fits` this version of the
 * tool, which may not be the one that kept it. (A check that throws says no.)
 */
export function useKept<T>(
  tool: string,
  name: string,
  start: T,
  fits: (kept: unknown) => boolean = (kept) => sameShape(kept, start),
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readKept(tool, name, start, fits));
  useEffect(() => keep(tool, name, value), [tool, name, value]);
  return [value, setValue];
}

/** What this tab kept, or else `start`. With `keep`, for a tool whose work is in a store. */
export function readKept<T>(tool: string, name: string, start: T, fits: (kept: unknown) => boolean): T {
  opening.add(tool);
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(prefix(tool) + name) ?? "null");
    // A setting added since then starts as it does in `start`.
    const kept = isRecord(saved) && isRecord(start) ? { ...start, ...saved } : saved;
    return fits(kept) ? (kept as T) : start;
  } catch {
    return start;
  }
}

/** Call it in an effect, once the tool has shown `value`. */
export function keep(tool: string, name: string, value: unknown) {
  if (opening.has(tool)) setTimeout(() => opening.delete(tool)); // after the tool's own effects, which can break too
  try {
    sessionStorage.setItem(prefix(tool) + name, JSON.stringify(value));
  } catch {
    // Not kept by this browser; it still works until the tool is left.
  }
}

/** A tool broke. If it was still opening, what was kept for it may be why: forget that, so that a reload starts it afresh. */
export function forgetIfOpening(tool: string) {
  if (!opening.delete(tool)) return;
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix(tool))) sessionStorage.removeItem(key);
  } catch {
    // This browser keeps nothing, so there is nothing to forget.
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Does it have the same kinds of value as `start` in the same places? Every item of a list is held against the first of `start`'s. */
export function sameShape(kept: unknown, start: unknown): boolean {
  if (Array.isArray(start)) return Array.isArray(kept) && (start.length === 0 || kept.every((item) => sameShape(item, start[0])));
  if (isRecord(start)) return isRecord(kept) && Object.keys(start).every((k) => sameShape(kept[k], start[k]));
  return start === null ? kept === null : typeof kept === typeof start;
}
