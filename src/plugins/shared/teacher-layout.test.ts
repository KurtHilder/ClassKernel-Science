import { describe, expect, it } from "vitest";
import { NUDGE, PANEL_W, clampPlace, nudge, startPlaces, validLayout, validPlaces } from "./teacher-layout";

describe("teacher mode's layout", () => {
  it("opens with the side panel unless floating was chosen", () => {
    expect(validLayout(null)).toBe("side");
    expect(validLayout("nonsense")).toBe("side");
    expect(validLayout("floating")).toBe("floating");
  });

  it("starts the panels at the top-left and top-right, or one above the other when narrow", () => {
    const p = startPlaces(1600, 900);
    expect(p.data).toEqual({ x: 16, y: 16, collapsed: false });
    expect(p.controls).toEqual({ x: 1600 - PANEL_W - 16, y: 16, collapsed: false });
    const n = startPlaces(700, 900);
    expect(n.controls).toEqual({ x: 16, y: 480, collapsed: false });
  });

  it("keeps a saved panel on the screen when the screen is smaller now", () => {
    const p = clampPlace({ x: 3000, y: 2000, collapsed: true }, 1024, 768);
    expect(p.x).toBeLessThanOrEqual(1024 - 160);
    expect(p.y).toBeLessThanOrEqual(768 - 72 - 48);
    expect(p.collapsed).toBe(true);
    expect(clampPlace({ x: -50, y: -10, collapsed: false }, 1024, 768)).toEqual({ x: 0, y: 0, collapsed: false });
  });

  it("ignores saved places that aren't places", () => {
    const p = validPlaces({ data: { x: "a", y: 3 }, controls: { x: 100, y: 200, collapsed: true } }, 1600, 900);
    expect(p.data).toEqual(startPlaces(1600, 900).data);
    expect(p.controls).toEqual({ x: 100, y: 200, collapsed: true });
    expect(validPlaces(null, 1600, 900)).toEqual(startPlaces(1600, 900));
  });

  it("moves a panel with the arrow keys, and not with other keys", () => {
    const from = { x: 100, y: 100, collapsed: false };
    expect(nudge(from, "ArrowRight", 1600, 900)).toEqual({ x: 100 + NUDGE, y: 100, collapsed: false });
    expect(nudge(from, "ArrowUp", 1600, 900)).toEqual({ x: 100, y: 100 - NUDGE, collapsed: false });
    expect(nudge(from, "Enter", 1600, 900)).toBeNull();
  });
});
