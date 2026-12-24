import { describe, expect, it } from "vitest";
import { cutOff, drawn, onEachOther, struck, written } from "../shared/writing.fixture";
import { SMALL_SCENE_W, drawEnergy, paintEnergy, phoneLayout, pixelSize, sceneSize } from "./drawing";
import { DEFAULT_ENERGY, EnergySettings, deltaH, problems } from "./energy";

/** 336 pixels wide on a phone of 390. */
const PIXELS = 336 / SMALL_SCENE_W;

/** The page's picture on a phone: its size, whether every label found room, what it writes and what it strokes. */
function onPhone(s: EnergySettings) {
  const seen: Array<ReturnType<typeof phoneLayout>> = [];
  const picture = drawn((ctx) => {
    seen.push(phoneLayout(ctx, s));
    seen[0].paint();
  });
  return { ...seen[0], ...picture };
}

/** The energies a class might meet: from ΔH = 0 and levels nearly together to a hump of almost nothing, big ones and decimals. */
const ENERGIES: Array<[number, number, number]> = [
  [50, 180, -90], [-90, 180, 50], [50, 180, 50], [50, 180, 45], [45, 180, 50], [50, 180, 58], [50, 60, -90], [-90, 60, 50],
  [0, 1250, -1250], [-1250, 1250, 0], [100, 105, 20], [20, 105, 100], [0, 10, -400], [-400, 10, 0], [0, 400, -10], [12.5, 87.25, -36.75],
  [100000, 100010, -100000], [-100000, 100000, 99990], [0, 100, 90], [90, 100, 0], [0, 100, -100], [0, 100, 40],
];
const ON = [true, false];

/** `share`: how far up the uncatalysed hump the catalysed one reaches; 0 without a catalyst. */
function* settings(share: number, patch: Partial<EnergySettings> = {}): Generator<EnergySettings> {
  for (const [reactants, peak, products] of ENERGIES)
    for (const arrows of ON)
      for (const arrowValues of ON)
        for (const axisValues of ON)
          for (const complexLabel of ON) {
            const top = Math.max(reactants, products);
            yield { ...DEFAULT_ENERGY, reactants, peak, products, catalysed: share > 0, catalysedPeak: top + share * (peak - top), eaArrow: arrows, dhArrow: arrows, arrowValues, axisValues, complexLabel, ...patch };
          }
}
const naming = (s: EnergySettings) => `${s.reactants} ${s.peak} ${s.products}${s.catalysed ? ` cat ${s.catalysedPeak}` : ""}${s.eaArrow ? " arrows" : ""}${s.arrowValues ? " values" : ""}${s.axisValues ? " axis" : ""}${s.complexLabel ? " complex" : ""}`;

/** Everything wrong with a phone's picture, in words. */
function faults(s: EnergySettings): string[] {
  const { w, h, ok, labels, lines } = onPhone(s);
  const out: string[] = [];
  if (!ok) out.push("a label has no room");
  if (Math.min(...labels.filter((l) => l.size !== 11).map((l) => l.size)) * PIXELS < 10) out.push("small letters");
  out.push(...cutOff(labels, w, h).map((l) => `cut off: ${l}`), ...onEachOther(labels).map((l) => `on each other: ${l}`));
  out.push(...struck(labels, lines, 1).map((l) => `struck: ${l}`));
  return out;
}

describe("on a phone", () => {
  it.each([0, 0.08, 0.3, 0.6, 0.92])("every label is big enough, whole, and clear of other labels, arrows and lines, whatever the energies and options: catalysed peak %s", (share) => {
    for (const s of settings(share)) {
      expect(problems(s)).toEqual([]);
      expect(faults(s), naming(s)).toEqual([]);
    }
  });

  const NAMES: Array<Partial<EnergySettings>> = [
    { reactantsLabel: "N_2 + 3H_2", productsLabel: "2NH_3", unit: "kJ·mol⁻¹", yLabel: "Potential energy (kJ·mol⁻¹)", title: "Question 5.3" },
    { reactantsLabel: "CH_4 + 2O_2", productsLabel: "CO_2 + 2H_2O", title: "Exothermic reaction: the combustion of methane in oxygen" },
    { reactantsLabel: "", productsLabel: "" },
  ];
  it.each(NAMES.flatMap((patch) => [0, 0.5].map((share) => ({ patch, share }))))("so are formulae, long names, a long unit and a title: $patch.reactantsLabel, catalysed peak $share", ({ patch, share }) => {
    for (const s of settings(share, { ...patch, eaArrow: true, dhArrow: true, arrowValues: true, axisValues: true })) expect(faults(s), naming(s)).toEqual([]);
  });

  it("says what the saved picture says", () => {
    const words = (labels: Array<{ words: string }>) => labels.flatMap((l) => l.words.split(" ")).filter((w) => w).sort();
    for (const share of [0, 0.5]) for (const s of settings(share, { title: "Question 5.3" })) expect(words(onPhone(s).labels), naming(s)).toEqual(words(written((ctx) => paintEnergy(ctx, s))));
  });

  it("each arrow runs from the reactants' level to its own, on the scale of the axis", () => {
    for (const share of [0, 0.5])
      for (const s of settings(share, { eaArrow: true, dhArrow: true, axisValues: true })) {
        const { labels, lines, w } = onPhone(s);
        // The axis is the first line; the marks on it are 6 units long, at the levels, highest first.
        const axis = lines[0][0];
        const marks = lines.filter(([x1, y1, x2, y2]) => y1 === y2 && x2 === axis && x1 === axis - 6).map(([, y]) => y);
        const levels = [...new Set([s.peak, ...(s.catalysed ? [s.catalysedPeak] : []), s.reactants, s.products])].sort((a, b) => b - a);
        expect(marks.length, naming(s)).toBe(levels.length);
        const Y = (e: number) => marks[levels.indexOf(e)];
        const arrows = lines.filter(([x1, , x2], i) => i > 0 && x1 === x2 && x1 > axis && x1 < w);
        const ends = [s.peak, ...(s.catalysed ? [s.catalysedPeak] : []), ...(deltaH(s) ? [s.products] : [])];
        expect(arrows.map(([, y]) => y), naming(s)).toEqual(ends.map(() => Y(s.reactants)));
        // The shaft stops inside the head, which is 12 units long at most.
        arrows.forEach(([, y1, , y2], i) => {
          const to = Y(ends[i]);
          expect(Math.abs(y2 - to), naming(s)).toBeLessThanOrEqual(9.6 + 1e-9);
          expect(Math.sign(y2 - y1), naming(s)).toBe(Math.sign(to - y1));
        });
        expect(labels.length).toBeGreaterThan(5);
      }
  });

  it("leaves the saved picture as it was: the size that was set, and the laptop's lettering", () => {
    const save = (s: EnergySettings) => {
      const canvas = { width: 0, height: 0 };
      const labels = written((ctx) => drawEnergy({ ...canvas, getContext: () => ctx, set width(v: number) { canvas.width = v; }, set height(v: number) { canvas.height = v; } } as unknown as HTMLCanvasElement, s));
      return { ...canvas, sizes: labels.map((l) => l.size) };
    };
    for (const widthMm of [60, 120, 200]) {
      const s = { ...DEFAULT_ENERGY, widthMm };
      const { width, height } = pixelSize(s);
      expect(save(s)).toEqual({ width, height, sizes: written((ctx) => paintEnergy(ctx, s)).map((l) => l.size) });
      expect(width).toBe(Math.round((widthMm * 300) / 25.4));
    }
  });
});

describe("on a laptop and in the saved picture", () => {
  it.each([0, 0.08, 0.3, 0.6, 0.92])("every label is whole, and clear of other labels, arrows and lines, whatever the energies and options: catalysed peak %s", (share) => {
    for (const s of settings(share)) {
      const { labels, lines } = drawn((ctx) => paintEnergy(ctx, s));
      const { w, h } = sceneSize(s);
      expect([cutOff(labels, w, h), onEachOther(labels), struck(labels, lines, 0)], naming(s)).toEqual([[], [], []]);
    }
  });

  it("a small activation energy has its label above its arrow, and an ordinary one beside it", () => {
    const ea = (peak: number) => written((ctx) => paintEnergy(ctx, { ...DEFAULT_ENERGY, reactants: 50, peak, products: -90 })).find((l) => l.words === "E")!.corners[2][1];
    const level = (peak: number) => written((ctx) => paintEnergy(ctx, { ...DEFAULT_ENERGY, reactants: 50, peak, products: -90, axisValues: true })).find((l) => l.words === String(peak))!.corners[0][1];
    expect(ea(60)).toBeLessThan(level(60) + 5);
    expect(ea(180)).toBeGreaterThan(level(180) + 50);
  });
});
