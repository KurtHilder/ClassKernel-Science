import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETUP, PRESETS as ELECTROLYSIS, advance, freshProgress } from "../electrolytic-cell/electrolysis";
import { DEFAULT_SETTINGS, PRESETS as DIAGRAMS, newBody, newForce } from "../free-body/forces";
import { DEFAULT_STATE, HALF_CELLS, analyse, fitsCell, sideFor, step } from "../galvanic-cell/cell";
import { DEFAULT_PLOT } from "../practical-graph/plot";
import { DEFAULT_VARIANTS, EXAMPLES } from "../question-variants/variants";
import { SOLUTES } from "../titration/chemistry";
import { START, fitsTitration } from "../titration/titrationStore";
import { forgetIfOpening, keep, readKept, sameShape } from "./useKept";

/** As it comes back from the tab's storage. */
const kept = (value: unknown) => JSON.parse(JSON.stringify(value));

/** The tab's storage: a plain object, whose own keys are what is kept in it. */
const newTab = (items: Record<string, string> = {}): Record<string, string> =>
  Object.assign(
    Object.create({
      getItem(this: Record<string, string>, key: string) { return this[key] ?? null; },
      setItem(this: Record<string, string>, key: string, text: string) { this[key] = text; },
      removeItem(this: Record<string, string>, key: string) { delete this[key]; },
    }),
    items,
  );
const blank = { title: "", mass: 1 };
const read = () => readKept("lift", "work", blank, (v) => sameShape(v, blank));

afterEach(() => vi.unstubAllGlobals());

describe("what a tab keeps of a tool", () => {
  it("comes back as it was left, with a setting added since then as it starts", () => {
    vi.stubGlobal("sessionStorage", newTab());
    expect(read()).toBe(blank); // nothing kept yet
    keep("lift", "work", { title: "Question 3", mass: 2.5 });
    expect(read()).toEqual({ title: "Question 3", mass: 2.5 });
    vi.stubGlobal("sessionStorage", newTab({ "classkernel.kept.lift.work": '{"title":"Question 3"}' }));
    expect(read()).toEqual({ title: "Question 3", mass: 1 });
    for (const bad of ["{", "[]", "null", '{"mass":"2"}']) {
      vi.stubGlobal("sessionStorage", newTab({ "classkernel.kept.lift.work": bad }));
      expect(read(), bad).toEqual(blank);
    }
  });

  it("is forgotten if the tool breaks while it opens, even as it is first shown, but not later", async () => {
    const other = { "classkernel.kept.plot.work": "{}" };
    const lift = { "classkernel.kept.lift.work": '{"title":"Question 3","mass":2.5}', "classkernel.kept.lift.example": '"b"' };
    const tab = newTab({ ...other, ...lift });
    vi.stubGlobal("sessionStorage", tab);
    read();
    forgetIfOpening("lift"); // it broke before it showed anything
    expect({ ...tab }).toEqual(other);

    keep("lift", "work", blank);
    read();
    keep("lift", "work", blank);
    forgetIfOpening("lift"); // it broke in an effect, just after the one that keeps
    expect({ ...tab }).toEqual(other);

    read();
    keep("lift", "work", { title: "Question 3", mass: 2.5 });
    await new Promise((done) => setTimeout(done, 5));
    forgetIfOpening("lift"); // it had opened: what was kept isn't why it broke
    expect(read()).toEqual({ title: "Question 3", mass: 2.5 });
  });

  it("does without, where the browser allows no storage", () => {
    vi.stubGlobal("sessionStorage", undefined);
    expect(read()).toBe(blank);
    keep("lift", "work", blank);
    expect(() => forgetIfOpening("lift")).not.toThrow();
  });

  it("is used only if it has the same kinds of value in the same places", () => {
    const start = { title: "", mass: 1, forces: [{ size: 1, up: true }], zero: null };
    expect(sameShape({ title: "A", mass: 2.5, forces: [], zero: null, more: 1 }, start)).toBe(true);
    expect(sameShape({ title: "A", mass: 2, forces: [{ size: 3, up: false }, { size: 4, up: true }], zero: null }, start)).toBe(true);
    for (const wrong of [
      null,
      "text",
      [],
      {},
      { ...start, title: 3 },
      { ...start, mass: null }, // how JSON writes a number that isn't one
      { ...start, forces: { size: 1, up: true } },
      { ...start, forces: [{ size: 3 }] },
      { ...start, forces: [null] },
      { ...start, zero: 0 },
    ]) {
      expect(sameShape(wrong, start), JSON.stringify(wrong)).toBe(false);
    }
    expect(sameShape(["any", 3], [])).toBe(true); // nothing to hold the items against
  });

  it("takes back every example of Question Variants, and Plot Data's sheet", () => {
    for (const { id, template } of EXAMPLES) expect(sameShape(kept({ ...DEFAULT_VARIANTS, template }), DEFAULT_VARIANTS), id).toBe(true);
    expect(sameShape(kept(DEFAULT_PLOT), DEFAULT_PLOT)).toBe(true);
  });

  it("takes back every set-up of Free-Body Diagrams, with what is added to it", () => {
    for (const { id, bodies } of DIAGRAMS) {
      const added = [{ ...bodies[0], forces: [...bodies[0].forces, newForce(bodies[0])] }, newBody(2)];
      for (const shown of [bodies, added, []]) expect(sameShape(kept({ ...DEFAULT_SETTINGS, bodies: shown }), DEFAULT_SETTINGS), id).toBe(true);
    }
  });

  it("takes back every electrolytic cell, before and after it has run", () => {
    for (const { id, setup } of ELECTROLYSIS) {
      expect(sameShape(kept(setup), DEFAULT_SETUP), id).toBe(true);
      const fresh = freshProgress(setup);
      for (const progress of [fresh, advance(setup, fresh, 2, 1800)]) expect(sameShape(kept(progress), fresh), id).toBe(true);
    }
    // One electrolyte's ions don't fit another's cell.
    const [copper, brine] = ["cucl2", "brine"].map((id) => freshProgress(ELECTROLYSIS.find((p) => p.id === id)!.setup));
    expect(sameShape(kept(copper), brine)).toBe(false);
  });

  it("takes back every galvanic cell, before and after it has run, and none with a half-cell it doesn't know", () => {
    for (const { id } of HALF_CELLS) {
      const cell = { ...DEFAULT_STATE, left: sideFor(id), load: true };
      expect(fitsCell(kept(cell)), id).toBe(true);
      expect(fitsCell(kept(step(cell, analyse(cell), 0.1, 20).state)), id).toBe(true);
    }
    expect(fitsCell(kept({ ...DEFAULT_STATE, left: { cell: "zn", amounts: { "Cu²⁺": 1 } } }))).toBe(false);
    expect(() => fitsCell(kept({ ...DEFAULT_STATE, left: { cell: "gold", amounts: {} } }))).toThrow();
    expect(() => fitsCell(null)).toThrow();
  });

  it("takes back a titration, and none with a solution or an indicator it doesn't know", () => {
    const run = { ...START, added: 24.85, readings: [{ volume: 5, pH: 1.18 }], titres: [{ initial: 0.35, final: 25.2 }] };
    for (const indicator of ["phenolphthalein", "universal", null]) expect(fitsTitration(kept({ ...run, indicator })), String(indicator)).toBe(true);
    for (const { id } of SOLUTES) expect(fitsTitration(kept({ ...run, flaskSolute: id })), id).toBe(true);
    expect(fitsTitration(kept({ ...run, indicator: "beetroot" }))).toBe(false);
    expect(fitsTitration(kept({ ...run, readings: [{ volume: 5 }] }))).toBe(false);
    expect(() => fitsTitration(kept({ ...run, buretteSolute: "vinegar" }))).toThrow();
  });
});
