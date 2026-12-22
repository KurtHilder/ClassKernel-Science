// The tools website's addresses and what it keeps in the browser, apart from
// the view so they can be tested in Node.

import { TimerPreset } from "../lib/types";

export const PRESETS_KEY = "classkernel.tools.timerPresets";

/**
 * Tools whose address changed when they were renamed (December 2026): the old
 * address → the new one. Bookmarks, shared links and QR codes made before then
 * still open the tool, and the address bar shows its new address.
 */
export const RENAMED_TOOLS: ReadonlyMap<string, string> = new Map([
  ["practical-graph", "plot-data"],
  ["motion-graph", "kinematic-graphs"],
  ["slope-simulator", "inclined-plane"],
  ["generator", "ac-generator"],
  ["induction", "faradays-law"],
  ["circuit-builder", "circuits"],
  ["photoelectric", "photoelectric-effect"],
  ["chemistry-reference", "periodic-table"],
  ["reaction-rates", "collision-theory"],
  ["titration", "ph-curves"],
  ["galvanic-cell", "galvanic-cells"],
  ["electrolytic-cell", "electrolytic-cells"],
]);

/**
 * "#/galvanic-cells" (or "#galvanic-cells") → the tool's id, or null for the
 * list or an unknown tool. A renamed tool's old address gives its new id.
 * Capitals, and anything after a further "/" or a "?", make no difference.
 */
export function toolFromHash(hash: string, tools: Array<{ id: string }>): string | null {
  let named = hash.replace(/^#\/?/, "").replace(/[/?].*$/, "");
  try {
    named = decodeURIComponent(named);
  } catch {
    return null; // a damaged address, such as "#/100%": the list
  }
  named = named.trim().toLowerCase();
  const id = RENAMED_TOOLS.get(named) ?? named;
  return tools.some((t) => t.id === id) ? id : null;
}

/** The address for a tool; empty for the list of tools. */
export function toolHash(id: string | null): string {
  return id ? `#/${id}` : "";
}

/** Saved test-timer presets, or null when there are none or they can't be read. */
export function parsePresets(text: string | null): TimerPreset[] | null {
  if (!text) return null;
  try {
    const list: unknown = JSON.parse(text);
    if (!Array.isArray(list)) return null;
    return list.filter(
      (p): p is TimerPreset =>
        !!p &&
        typeof p.name === "string" &&
        typeof p.readingMinutes === "number" &&
        typeof p.writingMinutes === "number" &&
        typeof p.display === "string" &&
        typeof p.chime === "boolean",
    );
  } catch {
    return null;
  }
}
