import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PhGraph from "./PhGraph";
import { Setup, equivalencePoints, indicatorById, pHAfter, soluteById } from "./chemistry";
import { Box, noteBox, placeNotes } from "./notes";

const meet = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

describe("where the notes on the pH graph go", () => {
  const around = { curve: [], lines: [], left: 0, right: 400 };
  const place = (x: number, y: number, anchor: "start" | "end" = "start") => ({ x, y, anchor });

  it("keeps the first place when nothing is in the way", () => {
    expect(placeNotes([{ text: "Eq: 25,00 cm³", places: [place(100, 20), place(100, 40)] }], 11, around)).toEqual([place(100, 20)]);
  });

  it("goes a row lower for another note, and to the other side at the picture's edge", () => {
    const text = "Eq 1: 25,00 cm³, pH 2,9";
    const places = [place(100, 20), place(100, 40), place(90, 20, "end")];
    expect(placeNotes([{ text, places }, { text, places }], 11, around)[1]).toEqual(place(100, 40));
    expect(placeNotes([{ text, places: [place(300, 20), place(292, 20, "end")] }], 11, around)).toEqual([place(292, 20, "end")]);
  });

  it("makes way for the curve, also where it jumps past the words between two of its points", () => {
    const curve: Array<[number, number]> = [[120, 200], [120.5, 0]];
    expect(placeNotes([{ text: "Phenolphthalein", places: [place(100, 90), place(200, 90)] }], 11, { ...around, curve })).toEqual([place(200, 90)]);
  });
});

/** The notes in the picture itself: the texts with a white edge. */
function notesOf(setup: Setup, phone: boolean) {
  const svg = renderToStaticMarkup(
    createElement(PhGraph, { setup, added: 0, currentPH: pHAfter(setup, 0), showWhole: true, equivalence: equivalencePoints(setup), indicator: indicatorById("phenolphthalein")!, readings: [], phone }),
  );
  return [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)" font-size="([\d.]+)"[^>]*paint-order="stroke"[^>]*>([^<]*)</g)].map(([, x, y, anchor, size, text]) => ({
    text,
    box: noteBox({ x: Number(x), y: Number(y), anchor: anchor as "start" | "end" }, text, Number(size)),
  }));
}

describe.each([
  ["on a phone", true, 440],
  ["on a laptop", false, 640],
])("the pH graph %s", (_, phone, width) => {
  it.each([
    ["hcl", "naoh"],
    ["ch3cooh", "naoh"],
    ["h2so4", "naoh"],
    ["oxalic", "naoh"],
    ["h3po4", "naoh"],
    ["na2co3", "hcl"],
    ["nh3", "hcl"],
  ])("writes every note whole, and none on another: %s in the flask, %s in the burette", (flask, burette) => {
    for (const volume of [10, 20, 25])
      for (const concentration of [0.1, 1]) {
        const setup: Setup = { burette: { solute: soluteById(burette), concentration }, flask: { solute: soluteById(flask), concentration, volume } };
        const points = equivalencePoints(setup).filter((e) => e.volume <= 50);
        const boxes = notesOf(setup, phone).map((note) => note.box);
        expect(boxes).toHaveLength(points.length + 1); // and the indicator's
        const over = boxes.some((a, i) => boxes.some((b, j) => j > i && meet(a, b)));
        const cut = boxes.some((box) => box.x1 < 0 || box.x2 > width || box.y1 < 0);
        expect({ volume, concentration, over, cut }).toEqual({ volume, concentration, over: false, cut: false });
      }
  });
});
