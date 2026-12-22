// Question variants: one calculation question, written once with blanks
// such as {m} where its numbers go, turned into as many versions as a test
// needs, each with its own numbers and its answers worked out, so different
// classes or rows can write different papers and share one memo.
//
// This file holds the model: the template, the versions drawn from it and
// the document they make (docx.ts writes that as a Word file; the view shows
// the same document on screen).

import { formatFixed, formatNumber, formatSigFigs } from "../numbers";
import { seededRandom } from "../shared/canvas";
import { CONSTANTS, FUNCTIONS, FormulaError, NAME, Node, evaluate, namesIn, parse, writeOut } from "./expr";

export interface Variable {
  name: string;
  min: number;
  max: number;
  step: number;
  /** Written after the value in the memo's list of givens (kg, m·s⁻¹). */
  unit: string;
}

export type Rounding = "dp0" | "dp1" | "dp2" | "dp3" | "sf2" | "sf3";

export const ROUNDINGS: Array<{ value: Rounding; label: string }> = [
  { value: "dp2", label: "2 decimals" },
  { value: "dp1", label: "1 decimal" },
  { value: "dp0", label: "Whole number" },
  { value: "dp3", label: "3 decimals" },
  { value: "sf3", label: "3 sig. figs" },
  { value: "sf2", label: "2 sig. figs" },
];

export interface Answer {
  /** The question number it answers (3.1). */
  label: string;
  /** What it's called (a), which later formulas can use. */
  symbol: string;
  formula: string;
  unit: string;
  rounding: Rounding;
}

export interface Template {
  title: string;
  /** The question, with {name} where each number goes. One line per paragraph or sub-question. */
  text: string;
  variables: Variable[];
  answers: Answer[];
}

export interface VariantSettings {
  template: Template;
  count: number;
  seed: number;
  /** Each version on a page of its own (else one after the other). */
  pagePerVersion: boolean;
}

export const MIN_VERSIONS = 2;
export const MAX_VERSIONS = 10;
export const LETTERS = "ABCDEFGHIJ";

// ---------- numbers ----------

/** How many decimals a step has: 0,5 → 1, 0,25 → 2, 2 → 0. */
export function decimalsOf(step: number): number {
  if (!Number.isFinite(step)) return 0;
  for (let d = 0; d < 6; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-9) return d;
  return 6;
}

/** How many values a variable can take: from min to max in steps. */
export const choicesOf = (v: Variable) => (v.step > 0 && v.max >= v.min ? Math.floor((v.max - v.min) / v.step + 1e-9) + 1 : 0);

/** A variable's value as the question prints it, with as many decimals as its step. */
export const showValue = (v: Variable, value: number) => formatFixed(value, decimalsOf(v.step)).replace(/^-/, "−");

/** An answer rounded as asked, written the South African way. */
export function showAnswer(value: number, rounding: Rounding): string {
  if (!Number.isFinite(value)) return "—";
  const kind = rounding.slice(0, 2);
  const n = Number(rounding.slice(2));
  const out = kind === "sf" ? formatSigFigs(value, n) : formatNumber(value, n);
  return out.replace(/^-/, "−");
}

// ---------- checking a template ----------

/** The {names} a text asks for, in order, without repeats. */
export function blanksIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{([^{}\s]+)\}/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

export interface Checked {
  /** Each answer's formula read into a tree, or null where it can't be. */
  trees: Array<Node | null>;
  /** What's wrong, in plain words, for the panel to list. Empty means it's ready. */
  problems: string[];
}

/** Check a template before drawing any versions from it. */
export function check(t: Template): Checked {
  const problems: string[] = [];
  const known = new Set<string>();
  for (const [i, v] of t.variables.entries()) {
    const who = v.name.trim() || `Number ${i + 1}`;
    if (!NAME.test(v.name.trim())) problems.push(`${who}: a name starts with a letter and has only letters, digits and _.`);
    else if (known.has(v.name.trim())) problems.push(`${who}: two numbers have this name.`);
    if (v.step <= 0) problems.push(`${who}: the step must be more than 0.`);
    else if (v.max < v.min) problems.push(`${who}: “to” must be at least “from”.`);
    known.add(v.name.trim());
  }
  const trees = t.answers.map((a, i) => {
    const who = a.label.trim() || `Answer ${i + 1}`;
    let tree: Node | null = null;
    try {
      tree = parse(a.formula);
      for (const name of namesIn(tree)) {
        if (!known.has(name) && !(name in CONSTANTS)) problems.push(`${who}: “${name}” isn't one of the numbers${name in FUNCTIONS ? ` (${name} needs brackets)` : ""}.`);
      }
    } catch (e) {
      problems.push(`${who}: ${e instanceof FormulaError ? e.message : String(e)}`);
    }
    const symbol = a.symbol.trim();
    if (symbol) {
      if (!NAME.test(symbol)) problems.push(`${who}: its symbol “${symbol}” starts with a letter and has only letters, digits and _.`);
      else if (known.has(symbol)) problems.push(`${who}: its symbol “${symbol}” is already the name of a number.`);
      else known.add(symbol);
    }
    return tree;
  });
  for (const b of blanksIn(t.text)) if (!known.has(b)) problems.push(`The question has a blank {${b}} with no number of that name.`);
  return { trees, problems };
}

// ---------- drawing the versions ----------

export interface WorkedAnswer {
  answer: Answer;
  value: number;
  /** The rounded answer with its unit: 4,8 m·s⁻². */
  shown: string;
  /** The working for the memo: a = F / m = 24 / 5 = 4,8 m·s⁻². */
  working: string;
}

export interface Version {
  letter: string;
  values: Map<string, number>;
  answers: WorkedAnswer[];
  /** True if no numbers in the ranges gave answers that can all be worked out. */
  broken: boolean;
}

/** A number in a formula's working: negative values in brackets, so 3 − (−2) reads right. */
const inWorking = (s: string) => (s.startsWith("−") ? `(${s})` : s);

/** Work out a version's answers from its numbers, in order, so a later answer can use an earlier one. */
export function workOut(t: Template, trees: Array<Node | null>, values: Map<string, number>): WorkedAnswer[] {
  const scope = new Map(values);
  const shown = new Map<string, string>();
  for (const v of t.variables) shown.set(v.name.trim(), showValue(v, values.get(v.name.trim()) ?? NaN));
  return t.answers.map((a, i) => {
    const tree = trees[i];
    let value = NaN;
    try {
      if (tree) value = evaluate(tree, scope);
    } catch {
      value = NaN;
    }
    const symbol = a.symbol.trim();
    const rounded = showAnswer(value, a.rounding);
    const unit = a.unit.trim();
    const withUnit = unit && Number.isFinite(value) ? `${rounded} ${unit}` : rounded;
    let working = withUnit;
    if (tree) {
      const symbolic = writeOut(tree, (n) => n);
      const numeric = writeOut(tree, (n) => inWorking(shown.get(n) ?? (n in CONSTANTS ? formatSigFigs(CONSTANTS[n].value, 3) : n)));
      const steps = [symbolic, numeric].filter((s, k, all) => all.indexOf(s) === k && s !== rounded);
      working = [symbol, ...steps, withUnit].filter(Boolean).join(" = ");
    }
    if (symbol) {
      scope.set(symbol, value);
      shown.set(symbol, rounded);
    }
    return { answer: a, value, shown: withUnit, working };
  });
}

/** One version's numbers: a value from each variable's range. */
function draw(t: Template, rnd: () => number): Map<string, number> {
  const values = new Map<string, number>();
  for (const v of t.variables) {
    const n = choicesOf(v);
    const k = Math.min(n - 1, Math.floor(rnd() * n));
    values.set(v.name.trim(), Number((v.min + k * v.step).toFixed(decimalsOf(v.step))));
  }
  return values;
}

const sameNumbers = (a: Map<string, number>, b: Map<string, number>) => [...a].every(([k, v]) => b.get(k) === v);

/**
 * Draw `count` versions, each with numbers of its own (as far as the ranges
 * allow) and answers that can all be worked out. The same seed always gives
 * the same versions.
 */
export function makeVersions(t: Template, count: number, seed: number): Version[] {
  const { trees, problems } = check(t);
  if (problems.length) return [];
  const rnd = seededRandom(seed);
  const out: Version[] = [];
  for (let i = 0; i < count; i++) {
    let best: { values: Map<string, number>; answers: WorkedAnswer[]; ok: boolean } | null = null;
    for (let attempt = 0; attempt < 80; attempt++) {
      const values = draw(t, rnd);
      const answers = workOut(t, trees, values);
      const ok = answers.every((a) => Number.isFinite(a.value));
      const fresh = !out.some((v) => sameNumbers(v.values, values));
      if (ok && fresh) {
        best = { values, answers, ok };
        break;
      }
      if (!best || (ok && !best.ok)) best = { values, answers, ok };
    }
    out.push({ letter: LETTERS[i] ?? String(i + 1), values: best!.values, answers: best!.answers, broken: !best!.ok });
  }
  return out;
}

/** The question with a version's numbers in its blanks. */
export function fillIn(t: Template, v: Version): string {
  const byName = new Map(t.variables.map((x) => [x.name.trim(), x]));
  const answers = new Map(v.answers.filter((a) => a.answer.symbol.trim()).map((a) => [a.answer.symbol.trim(), a]));
  return t.text.replace(/\{([^{}\s]+)\}/g, (whole, name: string) => {
    const variable = byName.get(name);
    if (variable) return showValue(variable, v.values.get(name) ?? NaN);
    const a = answers.get(name);
    return a ? showAnswer(a.value, a.answer.rounding) : whole;
  });
}

// ---------- the document ----------

/**
 * The document, as blocks both the screen and the Word file are made from.
 * Text may hold _x / _{..} subscripts and ^x / ^{..} superscripts.
 */
export type Block =
  | { kind: "heading"; level: 1 | 2; text: string }
  | { kind: "para"; text: string; bold?: boolean; number?: string; marks?: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "pagebreak" };

/** One line of a question as a paragraph: "3.1 Calculate … (3)" keeps its number at the margin and its marks at the right. */
export function lineToBlock(line: string): Block {
  let text = line.trim();
  let number: string | undefined;
  let marks: string | undefined;
  const num = /^(\d+(?:\.\d+)+)\s+(.*)$/.exec(text);
  if (num) {
    number = num[1];
    text = num[2];
  }
  const mk = /^(.*?)\s*(\(\d+\))$/.exec(text);
  if (mk) {
    text = mk[1];
    marks = mk[2];
  }
  return { kind: "para", text, number, marks };
}

/** A question's text as paragraphs, one per line (a soft return or page break copied from Word ends a line too); blank lines are dropped. */
export function textToBlocks(text: string): Block[] {
  return text
    .split(/\r?\n|[\u000B\u000C\u2028\u2029]/)
    .filter((l) => l.trim())
    .map(lineToBlock);
}

export function buildDocument(s: VariantSettings, versions: Version[]): Block[] {
  const t = s.template;
  const out: Block[] = [];
  versions.forEach((v, i) => {
    if (i > 0 && s.pagePerVersion) out.push({ kind: "pagebreak" });
    out.push({ kind: "heading", level: 1, text: `Version ${v.letter}` });
    if (t.title.trim()) out.push({ kind: "para", text: t.title.trim(), bold: true });
    out.push(...textToBlocks(fillIn(t, v)));
  });
  out.push({ kind: "pagebreak" });
  out.push({ kind: "heading", level: 1, text: `Memo${t.title.trim() ? `: ${t.title.trim()}` : ""}` });
  // The numbers and answers of every version at a glance, for marking.
  const head = ["Version", ...t.variables.map((x) => x.name.trim() + (x.unit.trim() ? ` (${x.unit.trim()})` : "")), ...t.answers.map((a) => [a.label.trim(), a.symbol.trim()].filter(Boolean).join(" ") + (a.unit.trim() ? ` (${a.unit.trim()})` : ""))];
  out.push({
    kind: "table",
    rows: [head, ...versions.map((v) => [v.letter, ...t.variables.map((x) => showValue(x, v.values.get(x.name.trim()) ?? NaN)), ...v.answers.map((a) => showAnswer(a.value, a.answer.rounding))])],
  });
  for (const v of versions) {
    out.push({ kind: "heading", level: 2, text: `Version ${v.letter}` });
    if (t.variables.length) {
      const given = t.variables.map((x) => `${x.name.trim()} = ${showValue(x, v.values.get(x.name.trim()) ?? NaN)}${x.unit.trim() ? ` ${x.unit.trim()}` : ""}`).join("; ");
      out.push({ kind: "para", text: `Given: ${given}` });
    }
    for (const a of v.answers) out.push({ kind: "para", text: a.working, number: a.answer.label.trim() || undefined });
  }
  return out;
}

export function fileNameFor(s: VariantSettings): string {
  const base = s.template.title.trim() || "question variants";
  const slug = base
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  return `${slug || "question-variants"}-${s.count}-versions.docx`;
}

/** Split text into runs: plain, subscript (_x, _{..}) and superscript (^x, ^{..}). */
export function scriptRuns(s: string): Array<{ text: string; script: "sub" | "sup" | null }> {
  const out: Array<{ text: string; script: "sub" | "sup" | null }> = [];
  let plain = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if ((ch === "_" || ch === "^") && i > 0 && i + 1 < s.length && !/\s/.test(s[i + 1])) {
      if (plain) out.push({ text: plain, script: null });
      plain = "";
      const script = ch === "_" ? "sub" : "sup";
      if (s[i + 1] === "{") {
        const end = s.indexOf("}", i + 2);
        out.push({ text: s.slice(i + 2, end < 0 ? undefined : end), script });
        i = end < 0 ? s.length : end + 1;
      } else {
        out.push({ text: s[i + 1], script });
        i += 2;
      }
    } else plain += s[i++];
  }
  if (plain) out.push({ text: plain, script: null });
  return out;
}

// ---------- ready-made examples ----------

const v = (name: string, min: number, max: number, step: number, unit: string): Variable => ({ name, min, max, step, unit });
const ans = (label: string, symbol: string, formula: string, unit: string, rounding: Rounding = "dp2"): Answer => ({ label, symbol, formula, unit, rounding });

export const EXAMPLES: Array<{ id: string; name: string; template: Template }> = [
  {
    id: "newton",
    name: "Newton's second law",
    template: {
      title: "Question 3",
      text: [
        "A trolley of mass {m} kg is pulled along a horizontal, frictionless surface by a constant horizontal force of {F} N. It starts from rest.",
        "3.1 Calculate the magnitude of the acceleration of the trolley. (3)",
        "3.2 Calculate the speed of the trolley after {t} s. (3)",
      ].join("\n"),
      variables: [v("m", 2, 8, 0.5, "kg"), v("F", 10, 40, 2, "N"), v("t", 2, 6, 1, "s")],
      answers: [ans("3.1", "a", "F / m", "m·s⁻²"), ans("3.2", "v", "a × t", "m·s⁻¹")],
    },
  },
  {
    id: "vertical",
    name: "Vertical projectile",
    template: {
      title: "Question 4",
      text: [
        "A ball is thrown vertically upwards at {u} m·s⁻¹ from the edge of a cliff. Ignore the effects of air resistance.",
        "4.1 Calculate the time the ball takes to reach its maximum height. (3)",
        "4.2 Calculate the maximum height the ball reaches above the point of release. (3)",
      ].join("\n"),
      variables: [v("u", 8, 20, 1, "m·s⁻¹")],
      answers: [ans("4.1", "t", "u / g", "s"), ans("4.2", "Δy", "u^2 / (2 × g)", "m")],
    },
  },
  {
    id: "circuit",
    name: "Current and power",
    template: {
      title: "Question 6",
      text: [
        "A resistor of {R} Ω is connected to a battery of emf {E} V. The internal resistance of the battery and the resistance of the connecting wires are negligible.",
        "6.1 Calculate the current in the resistor. (3)",
        "6.2 Calculate the power dissipated in the resistor. (3)",
      ].join("\n"),
      variables: [v("R", 4, 20, 2, "Ω"), v("E", 6, 12, 1.5, "V")],
      answers: [ans("6.1", "I", "E / R", "A"), ans("6.2", "P", "E × I", "W")],
    },
  },
  {
    id: "stoichiometry",
    name: "Moles and gas volume",
    template: {
      title: "Question 5",
      text: [
        "{m} g of calcium carbonate reacts completely with excess dilute hydrochloric acid:",
        "CaCO_3(s) + 2HCl(aq) → CaCl_2(aq) + H_2O(ℓ) + CO_2(g)",
        "5.1 Calculate the number of moles of calcium carbonate that react. (3)",
        "5.2 Calculate the volume of carbon dioxide produced at STP. (3)",
      ].join("\n"),
      // A number that never changes (from 100 to 100) still appears in the memo's givens.
      variables: [v("m", 5, 25, 2.5, "g"), v("M", 100, 100, 1, "g·mol⁻¹")],
      answers: [ans("5.1", "n", "m / M", "mol", "dp3"), ans("5.2", "V", "n × V_m", "dm³")],
    },
  },
  {
    id: "concentration",
    name: "Concentration of a solution",
    template: {
      title: "Question 7",
      text: [
        "{m} g of sodium hydroxide (NaOH) is dissolved in water to make {V} cm³ of solution.",
        "7.1 Calculate the number of moles of NaOH dissolved. (3)",
        "7.2 Calculate the concentration of the solution. (3)",
      ].join("\n"),
      variables: [v("m", 2, 10, 0.5, "g"), v("V", 250, 1000, 250, "cm³"), v("M", 40, 40, 1, "g·mol⁻¹")],
      answers: [ans("7.1", "n", "m / M", "mol", "dp3"), ans("7.2", "c", "n / (V / 1000)", "mol·dm⁻³", "dp2")],
    },
  },
];

export const exampleById = (id: string) => EXAMPLES.find((e) => e.id === id);

const cloneTemplate = (t: Template): Template => ({ ...t, variables: t.variables.map((x) => ({ ...x })), answers: t.answers.map((a) => ({ ...a })) });

export const DEFAULT_EXAMPLE = "newton";

export const fromExample = (id: string): Template => cloneTemplate(exampleById(id)!.template);

export const DEFAULT_VARIANTS: VariantSettings = {
  template: fromExample(DEFAULT_EXAMPLE),
  count: 4,
  seed: 1,
  pagePerVersion: true,
};
