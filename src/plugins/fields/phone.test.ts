import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { PHONE_GRAPHS, SCENE_H, SCENE_W, drawBoard, drawGraphs } from "./drawing";
import { GridSetup, PLANETS, PRESETS, PlanetSetup, Setup, contributions, preset, sceneOf } from "./fields";

/** Every set-up a class can choose, each planet at some heights, and the force or field on each thing on the board. */
const SETUPS: Array<[string, Setup]> = PRESETS.flatMap(({ id, name }): Array<[string, Setup]> => {
  const s = preset(id);
  if (s.kind === "planet") return PLANETS.flatMap((p) => [0, 0.5, 1, 2].map((r): [string, PlanetSetup] => [`${name}: ${p.name} at ${r}R`, { ...s, planet: p.id, height: r * p.radius }]));
  return (["P", ...s.bodies.keys()] as const).map((target): [string, GridSetup] => [`${name}, on ${target}`, { ...s, target }]);
});

/** What would be under 10 pixels high, or 7 for a subscript, in a picture this wide on a phone 390 pixels wide. */
const small = (labels: Label[], wide: number) => labels.filter((l) => l.size * (336 / wide) < (/^(\d|net)$/.test(l.words) ? 7 : 10)).map((l) => l.words);

describe("on a phone", () => {
  it.each(SETUPS)("the graphs' lettering is big enough, whole and clear of other lettering: %s", (_, s) => {
    const sources = s.kind === "grid" ? contributions(sceneOf(s)).map((c) => c.source) : [null];
    for (const source of sources)
      for (const question of [false, true])
        for (const values of [true, false]) {
          const labels = written((ctx) => drawGraphs(ctx, s, { screen: true, values, question }, source, PHONE_GRAPHS));
          expect(small(labels, PHONE_GRAPHS.w)).toEqual([]);
          expect(cutOff(labels, PHONE_GRAPHS.w, PHONE_GRAPHS.h)).toEqual([]);
          expect(onEachOther(labels)).toEqual([]);
        }
  });

  it.each(SETUPS)("so is the board's: %s", (_, s) => {
    for (const question of [false, true]) {
      const labels = written((ctx) => drawBoard(ctx, s, [], { screen: true, big: true, lines: true, vectors: true, distances: true, question, chargeUnit: "μC" }));
      expect(small(labels, SCENE_W)).toEqual([]);
      expect(cutOff(labels, SCENE_W, SCENE_H)).toEqual([]);
      expect(onEachOther(labels)).toEqual([]);
    }
  });
});
