// The words on the screen itself: the tool rendered without a browser, with a cell as the tab would have kept it.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import GalvanicCell from "./GalvanicCell";
import { CellState, DEFAULT_STATE, sideFor } from "./cell";

function screen(state: CellState): string {
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => (key.endsWith(".cell") ? JSON.stringify(state) : null) });
  return renderToStaticMarkup(createElement(GalvanicCell)).replace(/<[^>]+>/g, "");
}

afterEach(() => void vi.unstubAllGlobals());

describe("the memo and the notes on the screen", () => {
  it("does not call the cathode's E° the higher one when the concentrations have turned the cell round", () => {
    const text = screen({ ...DEFAULT_STATE, left: sideFor("sn"), right: { cell: "pb", amounts: { "Pb²⁺": 0.001 } } });
    expect(text).toContain("Sn²⁺ / Sn: E° = −0,14 V (lower, but reduced at the cathode at these concentrations). Pb²⁺ / Pb: E° = −0,13 V (higher, but oxidised at the anode).");
  });

  it("keeps the present words for an ordinary cell", () => {
    const text = screen(DEFAULT_STATE);
    expect(text).toContain("Cu²⁺ / Cu: E° = +0,34 V (higher — reduced at the cathode). Zn²⁺ / Zn: E° = −0,76 V (lower — oxidised at the anode).");
    expect(text).toContain("Only the concentrations and the temperature do.");
  });

  it("adds the gas's pressure to what changes the EMF when there is a gas", () => {
    const text = screen({ ...DEFAULT_STATE, right: sideFor("h") });
    expect(text).toContain("Only the concentrations, the pressure of the gas and the temperature do.");
  });
});
