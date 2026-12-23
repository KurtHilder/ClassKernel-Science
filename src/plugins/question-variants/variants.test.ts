import { describe, expect, it } from "vitest";
import {
  DEFAULT_VARIANTS,
  EXAMPLES,
  Template,
  blanksIn,
  buildDocument,
  check,
  choicesOf,
  decimalsOf,
  fileNameFor,
  fillIn,
  fromExample,
  lineToBlock,
  makeVersions,
  scriptRuns,
  showAnswer,
  textToBlocks,
  workOut,
} from "./variants";
import { parse } from "./expr";

const newton = fromExample("newton");

describe("numbers", () => {
  it("counts a step's decimals and a range's values", () => {
    expect([decimalsOf(2), decimalsOf(0.5), decimalsOf(0.25), decimalsOf(1.5)]).toEqual([0, 1, 2, 1]);
    expect(choicesOf({ name: "m", min: 2, max: 8, step: 0.5, unit: "" })).toBe(13);
    expect(choicesOf({ name: "m", min: 0.1, max: 0.3, step: 0.1, unit: "" })).toBe(3);
  });

  it("rounds answers as asked, the South African way", () => {
    expect(showAnswer(4.8, "dp2")).toBe("4,8");
    expect(showAnswer(4.876, "dp2")).toBe("4,88");
    expect(showAnswer(1234.5, "dp0")).toBe("1\u00a0235");
    expect(showAnswer(0.012345, "sf3")).toBe("0,0123");
    expect(showAnswer(-2.5, "dp1")).toBe("−2,5");
    expect(showAnswer(NaN, "dp2")).toBe("—");
  });
});

describe("the constants in the working", () => {
  it("are written as on the data sheet, and worked with as written", () => {
    const answers = [
      { label: "1", symbol: "w", formula: "m × g", unit: "N", rounding: "dp2" as const },
      { label: "2", symbol: "E", formula: "h × f", unit: "J", rounding: "sf3" as const },
      { label: "3", symbol: "F", formula: "G × m × M / r^2", unit: "N", rounding: "sf3" as const },
      { label: "4", symbol: "p", formula: "m_e × v", unit: "kg·m·s⁻¹", rounding: "sf3" as const },
      { label: "5", symbol: "λ", formula: "c / f", unit: "m", rounding: "sf3" as const },
    ];
    const names = { m: 5, f: 5e14, M: 10, r: 2, v: 2e6 };
    const t: Template = { ...newton, answers, variables: Object.entries(names).map(([name, x]) => ({ name, min: x, max: x, step: 1, unit: "" })) };
    const [w, E, F, p, l] = workOut(t, answers.map((a) => parse(a.formula)), new Map(Object.entries(names))).map((a) => a.working);
    expect(w).toBe("w = m × g = 5 × 9,8 = 49 N");
    expect(E).toContain("6,6 × 10⁻³⁴");
    expect(E).toMatch(/= 3,3 × 10⁻¹⁹ J$/);
    expect(F).toContain("6,7 × 10⁻¹¹");
    // (6,7 × 10⁻¹¹)(5)(10)/2² = 8,375 × 10⁻¹⁰
    expect(F).toMatch(/= 8,3[78] × 10⁻¹⁰ N$/);
    expect(p).toContain("9,1 × 10⁻³¹");
    expect(p).toMatch(/= 1,82 × 10⁻²⁴ kg·m·s⁻¹$/);
    expect(l).toContain("3,0 × 10⁸");
  });
});

describe("checking a template", () => {
  it("passes every example", () => {
    for (const e of EXAMPLES) expect(check(e.template).problems, e.id).toEqual([]);
  });

  it("finds blanks, names and formulas that don't fit", () => {
    const t: Template = {
      ...newton,
      text: newton.text + " {q}",
      variables: [...newton.variables, { name: "2x", min: 1, max: 0, step: 0, unit: "" }],
      answers: [...newton.answers, { label: "3.3", symbol: "", formula: "z * (2", unit: "", rounding: "dp2" }, { label: "3.4", symbol: "", formula: "w + m", unit: "", rounding: "dp2" }],
    };
    expect(check(t).problems).toEqual([
      "2x: a name starts with a letter and has only letters, digits and _.",
      "2x: the step must be more than 0.",
      "3.3: A closing bracket is missing.",
      "3.4: “w” isn't one of the numbers.",
      "The question has a blank {q} with no number of that name.",
    ]);
  });

  it("lets a later answer use an earlier one, not the other way round", () => {
    const swapped = { ...newton, answers: [...newton.answers].reverse() };
    expect(check(swapped).problems).toEqual(["3.2: “a” isn't one of the numbers."]);
  });

  it("lists a text's blanks once each", () => {
    expect(blanksIn("{m} and {F} and {m} but not { x }")).toEqual(["m", "F"]);
  });
});

describe("the versions", () => {
  it("are the same for the same seed, and differ for another", () => {
    const a = makeVersions(newton, 4, 7);
    const b = makeVersions(newton, 4, 7);
    const c = makeVersions(newton, 4, 8);
    expect(a.map((v) => [...v.values])).toEqual(b.map((v) => [...v.values]));
    expect(a.map((v) => [...v.values])).not.toEqual(c.map((v) => [...v.values]));
  });

  it("each have their own numbers from the ranges, and the right answers", () => {
    const versions = makeVersions(newton, 6, 3);
    expect(versions.map((v) => v.letter).join("")).toBe("ABCDEF");
    const seen = new Set(versions.map((v) => JSON.stringify([...v.values])));
    expect(seen.size).toBe(6);
    for (const v of versions) {
      const m = v.values.get("m")!;
      const F = v.values.get("F")!;
      const t = v.values.get("t")!;
      expect(m).toBeGreaterThanOrEqual(2);
      expect(m).toBeLessThanOrEqual(8);
      expect((m * 2) % 1).toBe(0);
      expect(F % 2).toBe(0);
      expect(v.answers[0].value).toBeCloseTo(F / m);
      expect(v.answers[1].value).toBeCloseTo((F / m) * t);
      expect(v.broken).toBe(false);
    }
  });

  it("write out the working for the memo", () => {
    const [v] = makeVersions(newton, 1, 1);
    const m = v.values.get("m")!;
    const F = v.values.get("F")!;
    const a = v.answers[0];
    expect(a.working).toBe(`a = F / m = ${F} / ${String(m.toFixed(1)).replace(".", ",")} = ${showAnswer(F / m, "dp2")} m·s⁻²`);
  });

  it("avoid numbers whose answers can't be worked out", () => {
    const t: Template = { title: "", text: "{x}", variables: [{ name: "x", min: -3, max: 3, step: 1, unit: "" }], answers: [{ label: "1", symbol: "", formula: "sqrt(x)", unit: "", rounding: "dp2" }] };
    for (const v of makeVersions(t, 4, 5)) expect(v.values.get("x")).toBeGreaterThanOrEqual(0);
  });

  it("say so when the ranges allow no answer at all", () => {
    const t: Template = { title: "", text: "{x}", variables: [{ name: "x", min: -3, max: -1, step: 1, unit: "" }], answers: [{ label: "1", symbol: "", formula: "sqrt(x)", unit: "", rounding: "dp2" }] };
    expect(makeVersions(t, 2, 5).every((v) => v.broken)).toBe(true);
  });

  it("fill the blanks with each version's numbers, to the step's decimals", () => {
    const [v] = makeVersions(newton, 1, 2);
    const text = fillIn(newton, v);
    expect(text).not.toMatch(/\{/);
    expect(text).toContain(`${v.values.get("m")!.toFixed(1).replace(".", ",")} kg`);
  });
});

describe("the document", () => {
  it("keeps a sub-question's number at the margin and its marks at the right", () => {
    expect(lineToBlock("3.1 Calculate the acceleration. (3)")).toEqual({ kind: "para", text: "Calculate the acceleration.", number: "3.1", marks: "(3)" });
    expect(lineToBlock("A trolley of mass 4 kg")).toEqual({ kind: "para", text: "A trolley of mass 4 kg", number: undefined, marks: undefined });
  });

  it("starts a new paragraph at a soft return or a page break copied from Word", () => {
    const text = "A trolley of mass 4 kg\u000Bis pulled along.\r\n3.1 Calculate its acceleration. (3)\u000C3.2 Calculate its speed. (2)\u2028\u2029Show your working.";
    expect(textToBlocks(text)).toEqual([
      { kind: "para", text: "A trolley of mass 4 kg" },
      { kind: "para", text: "is pulled along." },
      { kind: "para", text: "Calculate its acceleration.", number: "3.1", marks: "(3)" },
      { kind: "para", text: "Calculate its speed.", number: "3.2", marks: "(2)" },
      { kind: "para", text: "Show your working." },
    ]);
  });

  it("has each version, then a memo with a table of every version's numbers and answers", () => {
    const s = { ...DEFAULT_VARIANTS, count: 3 };
    const versions = makeVersions(s.template, 3, s.seed);
    const blocks = buildDocument(s, versions);
    const headings = blocks.filter((b) => b.kind === "heading").map((b) => (b as { text: string }).text);
    expect(headings).toEqual(["Version A", "Version B", "Version C", "Memo: Question 3", "Version A", "Version B", "Version C"]);
    const table = blocks.find((b) => b.kind === "table") as { rows: string[][] };
    expect(table.rows[0]).toEqual(["Version", "m (kg)", "F (N)", "t (s)", "3.1 a (m·s⁻²)", "3.2 v (m·s⁻¹)"]);
    expect(table.rows).toHaveLength(4);
    expect(blocks.filter((b) => b.kind === "pagebreak")).toHaveLength(3);
  });

  it("is named after the title and the number of versions", () => {
    expect(fileNameFor({ ...DEFAULT_VARIANTS, count: 4 })).toBe("question-3-4-versions.docx");
  });

  it("splits text into subscripts and superscripts", () => {
    expect(scriptRuns("CaCO_3 + v_{i}^2")).toEqual([
      { text: "CaCO", script: null },
      { text: "3", script: "sub" },
      { text: " + v", script: null },
      { text: "i", script: "sub" },
      { text: "2", script: "sup" },
    ]);
    expect(scriptRuns("a _ b")).toEqual([{ text: "a _ b", script: null }]);
  });
});
