import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  FreeBodySettings,
  LONGEST_ARROW,
  PRESETS,
  angleFrom,
  angleToHorizontal,
  cloneBodies,
  describeNet,
  diagramArrows,
  direction,
  fileNameFor,
  forceLabel,
  headingOf,
  isAxial,
  netForce,
  newForce,
  presetById,
  scalesFor,
  sceneSize,
} from "./forces";

const box = presetById("pulled-box")!.bodies[0];

describe("directions", () => {
  it("measures angles anticlockwise from the right, y up", () => {
    expect(direction(0)).toEqual({ x: 1, y: 0 });
    expect(direction(90)).toEqual({ x: 0, y: 1 });
    expect(direction(180)).toEqual({ x: -1, y: 0 });
    expect(direction(270)).toEqual({ x: 0, y: -1 });
    expect(direction(30).y).toBeCloseTo(0.5);
  });

  it("knows a force along an axis, and a slant's angle to the horizontal", () => {
    expect(isAxial(270)).toBe(true);
    expect(isAxial(-90)).toBe(true);
    expect(isAxial(30)).toBe(false);
    expect(angleToHorizontal(30)).toBe(30);
    expect(angleToHorizontal(150)).toBe(30);
    expect(angleToHorizontal(210)).toBe(30);
    expect(angleToHorizontal(330)).toBe(30);
  });

  it("turns an angle into a heading and back", () => {
    for (const a of [0, 90, 180, 270, 25, 120, 200, 300]) {
      const { heading, tilt } = headingOf(a);
      expect(angleFrom(heading, tilt)).toBeCloseTo(a);
    }
    expect(headingOf(270)).toEqual({ heading: "down", tilt: 0 });
    expect(headingOf(150)).toEqual({ heading: "up-left", tilt: 30 });
    expect(angleFrom("down-right", 20)).toBe(340);
  });
});

describe("labels", () => {
  const weight = { kind: "weight" as const, label: "", size: 98, angle: 270, components: false };

  it("uses the data-sheet symbol, the name in words, or a label of its own", () => {
    expect(forceLabel(weight, "symbols", false)).toBe("F_g");
    expect(forceLabel(weight, "words", false)).toBe("weight");
    expect(forceLabel({ ...weight, kind: "tension", label: "T_1" }, "symbols", false)).toBe("T_1");
    expect(forceLabel({ ...weight, kind: "tension", label: "T_1" }, "words", false)).toBe("tension");
    expect(forceLabel({ ...weight, kind: "other", label: "F_{push}" }, "words", false)).toBe("F_{push}");
  });

  it("adds the size for the memo, with a decimal comma and spaced thousands", () => {
    expect(forceLabel(weight, "symbols", true)).toBe("F_g = 98 N");
    expect(forceLabel({ ...weight, size: 11760 }, "symbols", true)).toBe("F_g = 11\u00a0760 N");
    expect(forceLabel({ ...weight, size: 14.6 }, "symbols", true)).toBe("F_g = 14,6 N");
  });
});

describe("the arrows", () => {
  it("draws each force, then the dashed components of a force at an angle", () => {
    const arrows = diagramArrows(box, "symbols", true);
    expect(arrows.filter((a) => !a.dashed)).toHaveLength(4);
    const parts = arrows.filter((a) => a.dashed);
    expect(parts.map((a) => a.label)).toEqual(["F cos 30° = 43,3 N", "F sin 30° = 25 N"]);
    expect(parts[0].dir).toEqual({ x: 1, y: 0 });
    expect(parts[1].dir).toEqual({ x: 0, y: 1 });
  });

  it("leaves out components of a force along an axis, and forces of no size", () => {
    const body = { name: "b", forces: [{ kind: "normal" as const, label: "", size: 10, angle: 90, components: true }, { kind: "friction" as const, label: "", size: 0, angle: 180, components: false }] };
    expect(diagramArrows(body, "symbols", false)).toHaveLength(1);
  });

  it("draws every object to one scale, or each to its own", () => {
    const [block, mass] = presetById("hanging-mass")!.bodies;
    const one = scalesFor([block, mass], true);
    expect(one[0]).toBe(one[1]);
    expect(one[0] * LONGEST_ARROW).toBeCloseTo(39.2);
    const own = scalesFor([block, mass], false);
    expect(own[1] * LONGEST_ARROW).toBeCloseTo(19.6);
  });
});

describe("the ready-made set-ups", () => {
  // Each one obeys Newton's second law: the net force is m·a, in the right direction.
  it("the lift: F_net = ma upwards", () => {
    const n = netForce(presetById("lift")!.bodies[0]);
    expect(n.x).toBe(0);
    expect(n.y).toBeCloseTo(1200 * 1.2);
  });

  it("the pulled box: the vertical forces balance", () => {
    const n = netForce(box);
    expect(n.y).toBeCloseTo(0, 6);
    expect(n.x).toBeCloseTo(50 * Math.cos(Math.PI / 6) - 14.6, 6);
  });

  it("the hanging mass: both bodies have the same acceleration", () => {
    const [block, mass] = presetById("hanging-mass")!.bodies;
    expect(netForce(block).x / 4).toBeCloseTo(1.96);
    expect(netForce(block).y).toBe(0);
    expect(netForce(mass).y / 2).toBeCloseTo(-1.96);
  });

  it("two blocks: both bodies have the same acceleration", () => {
    const [back, front] = presetById("two-blocks")!.bodies;
    expect(netForce(back).x / 3).toBeCloseTo(2.55);
    expect(netForce(front).x / 5).toBeCloseTo(2.55);
  });

  it("describes the net force as a check", () => {
    expect(describeNet(presetById("lift")!.bodies[0])).toBe("The lift: F_{net} = 1\u00a0440 N up.");
    const balanced = { name: "Book", forces: [{ kind: "weight" as const, label: "", size: 5, angle: 270, components: false }, { kind: "normal" as const, label: "", size: 5, angle: 90, components: false }] };
    expect(describeNet(balanced)).toBe("Book: the forces balance (F_{net} = 0).");
  });

  it("are never changed by editing a copy", () => {
    const copy = cloneBodies(PRESETS[0].bodies);
    copy[0].forces[0].size = 1;
    expect(PRESETS[0].bodies[0].forces[0].size).not.toBe(1);
  });

  it("suggest a new force the object doesn't have yet", () => {
    expect(newForce(box).kind).toBe("tension");
    expect(newForce({ name: "x", forces: [] }).kind).toBe("normal");
  });
});

describe("the sheet", () => {
  it("is one box per object, with room for a title", () => {
    const s: FreeBodySettings = { ...DEFAULT_SETTINGS, bodies: cloneBodies(presetById("two-blocks")!.bodies) };
    expect(sceneSize(s).w).toBe(2 * sceneSize({ ...s, bodies: s.bodies.slice(0, 1) }).w);
    expect(sceneSize({ ...s, title: "Q3" }).h).toBeGreaterThan(sceneSize(s).h);
  });

  it("is named after its title, marked when it is the question version", () => {
    expect(fileNameFor({ ...DEFAULT_SETTINGS, title: "Question 3.2", values: true })).toBe("question-32.png");
    expect(fileNameFor({ ...DEFAULT_SETTINGS, title: "", values: false })).toBe("the-box-question.png");
  });
});
