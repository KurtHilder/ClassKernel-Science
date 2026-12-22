import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PLOT } from "../practical-graph/plot";
import { DEFAULT_VARIANTS, EXAMPLES } from "../question-variants/variants";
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
});
