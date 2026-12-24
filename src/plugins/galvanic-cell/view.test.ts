// The words on the screen itself: the tool rendered without a browser, with a cell as the tab would have kept it.
import { afterEach, describe, expect, it, vi } from "vitest";
import GalvanicCell from "./GalvanicCell";
import { CellState, DEFAULT_STATE, sideFor } from "./cell";
import { pageText } from "../shared/page.fixture";

function screen(state: CellState): string {
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => (key.endsWith(".cell") ? JSON.stringify(state) : null) });
  return pageText(GalvanicCell);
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

  it("offers hydrogen as the reference only with a hydrogen electrode, and reads −0,76 V against zinc", () => {
    const name = "Hydrogen electrode as the reference (IEB)";
    expect(screen(DEFAULT_STATE)).not.toContain(name);
    const state = { ...DEFAULT_STATE, right: sideFor("h") };
    expect(screen(state)).toContain(name);
    expect(screen(state)).toContain("+0,76 V");
    const text = screen({ ...state, reference: true });
    expect(text).toContain("H⁺ / H₂ (Pt): E° = +0,00 V".replace("+0,00", "0,00"));
    expect(text).toContain("the reference: taken as the anode");
    expect(text).toContain("negative: the reaction as written isn't spontaneous.");
    expect(text).toContain("Anode, oxidation: H₂(g) → 2H⁺(aq) + 2e⁻");
  });
});
