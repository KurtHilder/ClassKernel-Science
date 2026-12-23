// The words on the screen itself: the tool rendered without a browser, with a cell as the tab would have kept it.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ElectrolyticCell from "./ElectrolyticCell";
import { PRESETS, Progress, Setup, advance, analyse, currentAt, freshProgress } from "./electrolysis";

const base = PRESETS[0].setup;
const cell = (patch: Partial<Setup>): Setup => ({ ...base, ...patch });

function screen(setup: Setup, kept: { progress?: Progress; supply?: "voltage"; volts?: number; amperes?: number } = {}): string {
  const all: Record<string, unknown> = { setup, progress: freshProgress(setup), ...kept };
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => JSON.stringify(all[key.split(".").pop()!] ?? null) });
  return renderToStaticMarkup(createElement(ElectrolyticCell)).replace(/<[^>]+>/g, "");
}

afterEach(() => void vi.unstubAllGlobals());

describe("E°cell in the memo", () => {
  it("is positive, and spontaneous, for an iron spoon in copper sulfate", () => {
    const text = screen(cell({ electrolyte: "cuso4", anode: "spoon", cathode: "c" }));
    expect(text).toContain("(+0,34 V) − (−0,44 V) = +0,78 V: positive, so the reaction is spontaneous: it would run by itself, and the supply only makes it faster.");
  });

  it("keeps its words for the same couple twice and for a negative E°cell", () => {
    expect(screen(cell({ electrolyte: "cuso4", anode: "cu", cathode: "cu" }))).toContain("= 0,00 V: the same half-reaction runs forwards at one electrode and backwards at the other");
    expect(screen(base)).toContain("= −1,02 V: negative, so the reaction is not spontaneous. The supply must give more than 1,02 V to drive it.");
  });
});

describe("Q = It", () => {
  const faraday = (setup: Setup, volts: number, seconds: number) => {
    // By voltage, a second at a time, as the tool runs it: the current changes when an ion runs out.
    let p = freshProgress(setup);
    for (let t = 0; t < seconds; t++) p = advance(setup, p, currentAt(analyse(setup, p), volts, 5), 1);
    return screen(setup, { progress: p, supply: "voltage", volts });
  };

  it("is printed only while the current times the time gives the charge", () => {
    const setup = cell({ electrolyte: "cuso4", concentration: 0.01 });
    expect(faraday(setup, 2.5, 600)).toContain("Q = It = 0,56 A × 600 s = 333 C");
    const later = faraday(setup, 2.5, 1800);
    expect(later).not.toContain("Q = It =");
    expect(later).toContain("(the total that has passed: the current changed during the run)");
  });
});

describe("acid with indicator", () => {
  it("says it is H⁺ that is reduced, not water", () => {
    const setup = cell({ electrolyte: "h2so4", concentration: 0.5, anode: "pt", cathode: "pt", indicator: true });
    const text = screen(setup, { progress: advance(setup, freshProgress(setup), 5, 2400), amperes: 5 });
    expect(text).toContain("basic: H⁺ is reduced there, 2H⁺ + 2e⁻ → H₂, so the solution there loses its acid.");
    expect(text).not.toContain("water is reduced there");
  });

  it("still says water where water is reduced", () => {
    const setup = cell({ electrolyte: "nacl", concentration: 5, indicator: true });
    expect(screen(setup, { progress: advance(setup, freshProgress(setup), 2, 600) })).toContain("water is reduced there, 2H₂O + 2e⁻ → H₂ + 2OH⁻");
  });
});

describe("by voltage, where no gas forms", () => {
  const copper = cell({ electrolyte: "cuso4", anode: "cu", cathode: "cu" });

  it("talks of metal and the current, not of bubbles and overpotential", () => {
    const on = screen(copper, { supply: "voltage", volts: 1 });
    expect(on).toContain("The current flows: metal is deposited at the cathode.");
    expect(on).toContain("No gas forms, so there is no overpotential to overcome: a current flows as soon as there is a pd.");
    expect(on).not.toContain("Bubbles are forming");
    expect(on).not.toContain("their overpotential");
    expect(screen(copper, { supply: "voltage", volts: 0 })).toContain("No current yet: raise the pd slowly and watch for the current to start.");
  });

  it("gives the pd to pass when it is more than zero", () => {
    const text = screen(cell({ electrolyte: "cuso4", anode: "ag", cathode: "cu" }), { supply: "voltage", volts: 1 });
    expect(text).toContain("a current flows as soon as the pd is more than 0,46 V.");
  });

  it("keeps the bubbles where a gas does form", () => {
    expect(screen(base, { supply: "voltage", volts: 4 })).toContain("Bubbles are forming: the pd is past the voltage electrolysis needs.");
    expect(screen(base, { supply: "voltage", volts: 0 })).toContain("watch for the first bubbles.");
  });
});
