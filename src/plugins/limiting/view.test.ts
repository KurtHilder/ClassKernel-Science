// What the screen and the bar chart say when particles of the limiting reactant are left over too.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StateCreator } from "zustand";
import LimitingReactants from "./LimitingReactants";
import { Bars, drawBars } from "./drawing";
import { useLimiting } from "./limitingStore";
import { written } from "../shared/writing.fixture";

// The server's render would show the store as it was made; these tests need it as it is now.
vi.mock("zustand", async () => {
  const { createStore } = await import("zustand/vanilla");
  return {
    create: (start: StateCreator<object>) => {
      const api = createStore<object>(start);
      return Object.assign((pick: (s: object) => unknown = (s) => s) => pick(api.getState()), api);
    },
  };
});

function screen(particles: number[]): string {
  const s = useLimiting.getState();
  s.setMode("particles");
  particles.forEach((n, i) => useLimiting.getState().setAmount(i, n));
  useLimiting.getState().react();
  useLimiting.getState().tick(1000, 1000);
  return renderToStaticMarkup(createElement(LimitingReactants)).replace(/<[^>]+>/g, "");
}

describe("particles of the limiting reactant left over", () => {
  it("names only the other as the excess, and says the rest are too few", () => {
    expect(screen([5, 3])).toContain("O2 is left over: the excess reactant. 1 H2 is left too: too few to react.");
  });

  it("minds the number", () => {
    // Water: 1 H₂ can't make a set; with ammonia 2 H₂ stay.
    useLimiting.getState().setReaction("ammonia");
    expect(screen([3, 5])).toContain("N2 is left over: the excess reactant. 2 H2 are left too: too few to react.");
    useLimiting.getState().setReaction("water");
    expect(screen([4, 5])).toContain("O2 is left over: the excess reactant.");
    expect(screen([4, 5])).not.toContain("left too");
  });

  it("does not write excess over the limiting reactant's bar", () => {
    const bars: Bars = { labels: ["H_2", "O_2", "H_2O"], before: [5, 3, 0], after: [1, 1, 4], reactants: 2, limiting: [0], unit: "number of particles" };
    const words = written((ctx) => drawBars(ctx, bars, { screen: true, question: false, clock: 0, values: true })).map((l) => l.words);
    expect(words.filter((w) => w === "excess")).toHaveLength(1);
  });
});
