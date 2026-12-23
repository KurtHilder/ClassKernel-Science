// The K_c memo on the screen: the tool rendered without a browser, its store read as it stands.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StateCreator } from "zustand";
import ChemicalEquilibrium from "./ChemicalEquilibrium";
import { useEquilibrium } from "./equilibriumStore";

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

const screen = (n: number[]) => {
  useEquilibrium.getState().setStart({ n });
  useEquilibrium.getState().skip();
  return renderToStaticMarkup(createElement(ChemicalEquilibrium)).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<");
};

describe("the K_c memo", () => {
  it("does not judge a K_c it could not work out", () => {
    const text = screen([0, 0]);
    expect(text).toContain("Nothing can react, so there is no equilibrium to work out Kc for.");
    expect(text).not.toContain("a low yield of products");
  });

  it("still judges one it could", () => {
    expect(screen([0.2, 0])).toContain("Kc < 1: the equilibrium lies to the left, a low yield of products. Kc is given without units.");
  });
});
