import { describe, expect, it } from "vitest";
import { frame } from "../shared/graph";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { NARROW_GRAPHS, SMALL_SCENE_H, SMALL_SCENE_W, drawGraphs, drawScene, inside, numberPlaces, phoneRoomOf, roomOf } from "./drawing";
import { Change, EqSim, EqState, REACTIONS, REACTION_IDS, ReactionId, applyChange, canApply, createSim, stepSim } from "./equilibrium";
import { createBox, stepBox } from "./particles";

const LOOK = { screen: true, small: true };
const FRAME = 1 / 60;

/** Starting amounts at their smallest and biggest, which give the longest and shortest writing. */
function starts(id: ReactionId): Array<[string, Partial<EqState>]> {
  const r = REACTIONS[id];
  return [
    ["as it opens", {}],
    ["nothing in it, coldest, smallest", { n: r.species.map(() => 0), T: r.tMin, V: r.vMin }],
    ["the most of everything, hottest, biggest, with a catalyst", { n: r.species.map((s) => s.max), T: r.tMax, V: r.vMax, catalyst: r.gas }],
  ];
}

/** Make this change as often as it can be made. */
function push(sim: EqSim, change: Change) {
  for (let i = 0; i < 20 && canApply(sim, change); i++) applyChange(sim, change);
}

describe("on a phone", () => {
  it.each(REACTION_IDS)("the picture writes every label whole, and none on another: %s", (id) => {
    for (const [name, start] of starts(id))
      for (const volume of ["compress", "expand", "water", null] as const) {
        const sim = createSim(id, start);
        if (volume) push(sim, { kind: volume });
        stepSim(sim, 100);
        const labels = written((ctx) => drawScene(ctx, sim, createBox(sim), LOOK));
        expect(labels.map((l) => l.words)).toContain("t = 100,0 s");
        expect({ name, volume, cut: cutOff(labels, SMALL_SCENE_W, SMALL_SCENE_H), over: onEachOther(labels) }).toEqual({ name, volume, cut: [], over: [] });
      }
  });

  it.each(REACTION_IDS)("the particles keep inside the container at every volume: %s", (id) => {
    for (const volume of ["compress", "expand", "water"] as const) {
      const sim = createSim(id);
      push(sim, { kind: volume });
      const box = createBox(sim);
      const room = phoneRoomOf(sim);
      // The nearest any particle comes to a wall, over ten seconds.
      let nearest = Infinity;
      for (let i = 0; i < 600; i++) {
        stepBox(box, sim, FRAME, 0, roomOf(sim), "left", room);
        for (const { seen } of box.particles) nearest = Math.min(nearest, Math.min(seen!.x, 1 - seen!.x) * room.w, Math.min(seen!.y, 1 - seen!.y) * room.h);
      }
      expect(nearest, volume).toBeGreaterThanOrEqual(room.keep - 1e-6);
    }
  });

  it.each(REACTION_IDS)("a particle goes on a phone as far, and at the same angle, as on a laptop: %s", (id) => {
    const sim = createSim(id);
    for (const volume of [null, "compress", "expand", "water"] as const) {
      if (volume) push(sim, { kind: volume });
      const box = createBox(sim);
      const rooms = [roomOf(sim), phoneRoomOf(sim)];
      const step = () => stepBox(box, sim, FRAME, 0, rooms[0], "left", phoneRoomOf(sim));
      step();
      const before = box.particles.map((p) => ({ ...p, seen: { ...p.seen! } }));
      step();
      let free = 0;
      box.particles.forEach((p, i) => {
        const [a, b] = [before[i], before[i].seen];
        // Not those that hit a wall in this step. (Which way along each axis depends on the walls each has hit.)
        if (p.dx !== a.dx || p.dy !== a.dy || p.seen!.dx !== b.dx || p.seen!.dy !== b.dy) return;
        free++;
        expect(Math.abs(p.seen!.x - b.x) * rooms[1].w).toBeCloseTo(Math.abs(p.x - a.x) * rooms[0].w, 6);
        expect(Math.abs(p.seen!.y - b.y) * rooms[1].h).toBeCloseTo(Math.abs(p.y - a.y) * rooms[0].h, 6);
      });
      expect(free).toBeGreaterThan(box.particles.length / 2);
    }
  });

  it.each(REACTION_IDS)("what a phone shows changes nothing in the run, and products appear where it flashes: %s", (id) => {
    const [a, b] = [createSim(id), createSim(id)];
    const [plain, phone] = [createBox(a, 5), createBox(b, 5)];
    let flashes = 0;
    for (let i = 0; i < 300; i++) {
      stepSim(a, FRAME);
      stepSim(b, FRAME);
      stepBox(plain, a, FRAME, FRAME, roomOf(a));
      stepBox(phone, b, FRAME, FRAME, roomOf(b), "left", phoneRoomOf(b));
      for (const f of phone.flashes.filter((f) => f.t === phone.t && f.seen)) {
        flashes++;
        // Within a particle's step of the flash (the walls push one that is made right beside them).
        const room = phoneRoomOf(b);
        expect(phone.particles.some((p) => Math.hypot((p.seen!.x - f.seen!.x) * room.w, (p.seen!.y - f.seen!.y) * room.h) < 3 * room.keep)).toBe(true);
      }
    }
    expect(flashes).toBeGreaterThan(5);
    expect(phone.particles.map(({ seen: _, ...p }) => p)).toEqual(plain.particles);
  });

  /** The words the picture writes, and each one's middle and right end. */
  function scene(sim: EqSim) {
    const box = createBox(sim);
    const labels = written((ctx) => drawScene(ctx, sim, box, LOOK));
    const find = (words: string) => {
      const l = labels.find((x) => x.words === words);
      expect(l, words).toBeDefined();
      const xs = l!.corners.map((c) => c[0]);
      const ys = l!.corners.map((c) => c[1]);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, right: Math.max(...xs) };
    };
    return { words: labels.map((l) => l.words), find };
  }

  it("the syringe's volume marks stand where the plunger is at those volumes", () => {
    const sim = createSim("n2o4");
    const marks = scene(sim);
    const plunger = () => inside(sim, true).x1;
    expect(marks.find("V₀").x).toBeCloseTo(plunger(), 6);
    push(sim, { kind: "compress" });
    expect(marks.find("½V₀").x).toBeCloseTo(plunger(), 6);
    push(sim, { kind: "expand" });
    // This one ends at the barrel's end, a little inside it.
    expect(marks.find("2V₀").right).toBeCloseTo(plunger() - 4, 6);
  });

  it("the beaker's cm³ marks stand where the level is at those volumes", () => {
    for (const ml of [50, 100, 150, 200, 250]) {
      const sim = createSim("cobalt", { V: ml / 1000 });
      expect(scene(sim).find(ml === 250 ? "250 cm³" : `${ml}`).y, `${ml} cm³`).toBeCloseTo(inside(sim, true).y0, 6);
    }
  });

  it.each([
    ["n2o4", ["A closed syringe: V = 2,00 dm³", "N₂O₄(g) ⇌ 2NO₂(g)", "25 °C", "½V₀", "V₀", "2V₀", "N₂O₄ ×50", "NO₂ ×0", "Each particle: 0,004 mol"]],
    ["hi", ["A closed syringe: V = 2,00 dm³", "H₂(g) + I₂(g) ⇌ 2HI(g)", "430 °C", "½V₀", "V₀", "2V₀", "H₂ ×50", "I₂ ×50", "HI ×0", "Each particle: 0,004 mol"]],
    ["haber", ["A closed syringe: V = 1,00 dm³", "N₂(g) + 3H₂(g) ⇌ 2NH₃(g)", "500 °C", "½V₀", "V₀", "2V₀", "N₂ ×25", "H₂ ×75", "NH₃ ×0", "Each particle: 0,04 mol"]],
    [
      "cobalt",
      ["A beaker of cobalt chloride solution", "V = 100 cm³", REACTIONS.cobalt.equation, "25 °C", "water bath", "50", "100", "150", "200", "250 cm³", "Co(H₂O)₆²⁺ ×50", "Cl⁻ ×50", "CoCl₄²⁻ ×0", "Each particle: 0,2 mmol; each green dot: 8 mmol Cl⁻"],
    ],
  ] as const)("nothing is missing from the picture: %s", (id, words) => {
    expect(scene(createSim(id)).words.sort()).toEqual([...words, "t = 0,0 s", "forward reaction", "reverse reaction"].sort());
  });

  it("the syringe's plunger stays in the picture when the volume is doubled", () => {
    const sim = createSim("hi");
    push(sim, { kind: "expand" });
    const right: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (c, key) => {
        if (key === "fillRect") return (x: number, _y: number, w: number) => right.push(x + w);
        if (key === "measureText") return () => ({ width: 10 });
        return key in c ? c[key as string] : () => undefined;
      },
    });
    drawScene(ctx as unknown as CanvasRenderingContext2D, sim, createBox(sim), LOOK);
    // Its handle is drawn, out beyond the plunger, and still in the picture.
    expect(Math.max(...right)).toBeGreaterThan(inside(sim, true).x1);
    expect(Math.max(...right)).toBeLessThanOrEqual(SMALL_SCENE_W);
  });

  const graphs = (sim: EqSim) => written((ctx) => drawGraphs(ctx, sim, { screen: true, values: true, question: false, small: true }, NARROW_GRAPHS));
  const SIX: Change[] = [{ kind: "add", species: 0 }, { kind: "heat" }, { kind: "compress" }, { kind: "catalyst", on: true }, { kind: "cool" }, { kind: "expand" }];

  it.each([0, 0.5, 8])("six changes %s s apart are numbered clear of each other, the curves' names and the axes", (apart) => {
    for (const id of REACTION_IDS) {
      const sim = createSim(id);
      for (const change of id === "cobalt" ? ([{ kind: "heat" }, { kind: "water" }, { kind: "hcl" }, { kind: "cool" }, { kind: "agno3" }, { kind: "heat" }] as Change[]) : SIX) {
        stepSim(sim, apart);
        expect(applyChange(sim, change), `${id} ${change.kind}`).not.toBeNull();
      }
      const labels = graphs(sim);
      for (const [left, , top] of [NARROW_GRAPHS.conc, NARROW_GRAPHS.rate]) {
        // Each graph has its own six numbers, in the row under the axis's name.
        const row = labels.filter((l) => /^\d+$/.test(l.words) && l.corners[0][0] > left && Math.abs((l.corners[0][1] + l.corners[2][1]) / 2 - (top + 12)) < 1);
        expect(row.map((l) => l.words), `${id}, the graph at ${top}`).toEqual(["1", "2", "3", "4", "5", "6"]);
      }
      expect({ id, cut: cutOff(labels, NARROW_GRAPHS.w, NARROW_GRAPHS.h), over: onEachOther(labels) }).toEqual({ id, cut: [], over: [] });
    }
  });

  it("more numbers than a row holds go on a second row, inside the graph", () => {
    const sim = createSim("n2o4");
    for (let i = 0; i < 30; i++) applyChange(sim, { kind: i % 2 ? "cool" : "heat" });
    const [left, right, top, bottom] = NARROW_GRAPHS.conc;
    const f = frame(left, right, top, bottom, { min: 0, max: 20, step: 5 }, { min: 0, max: 1, step: 1 });
    const places = numberPlaces(f, sim.changes.map((c) => f.X(c.t)), f.top + 12);
    expect(places).toHaveLength(30);
    for (const [i, [x, y]] of places.entries()) {
      // A ring is 9 units round: clear of the numbers on the axis, and of the other rings.
      expect(x - 9).toBeGreaterThan(left);
      expect(x).toBeLessThanOrEqual(right + 8);
      for (const [x2, y2] of places.slice(i + 1)) expect(Math.hypot(x - x2, y - y2)).toBeGreaterThanOrEqual(18);
    }
    const labels = graphs(sim);
    expect({ cut: cutOff(labels, NARROW_GRAPHS.w, NARROW_GRAPHS.h), over: onEachOther(labels) }).toEqual({ cut: [], over: [] });
  });
});

describe("on a laptop", () => {
  it("finds a place for every number wherever the changes were made, up to the graph's right-hand edge", () => {
    const f = frame(90, 400, 40, 300, { min: 0, max: 20, step: 5 }, { min: 0, max: 1, step: 1 });
    for (const from of [90, 250, 380, 399, 400, 415, 1000])
      for (let n = 1; n <= 30; n++) {
        const places = numberPlaces(f, Array.from({ length: n }, (_, i) => from + i * 20), 54);
        expect(places).toHaveLength(n);
        for (const [i, [x, y]] of places.entries()) {
          expect(x).toBeLessThanOrEqual(408);
          for (const [x2, y2] of places.slice(i + 1)) expect(Math.hypot(x - x2, y - y2)).toBeGreaterThanOrEqual(18);
        }
      }
    // Changes at the end of a run, as a class makes them: heated, then more gas added at once.
    for (const id of REACTION_IDS)
      for (const seconds of [0, 1, 7, 19, 20]) {
        const sim = createSim(id);
        for (let i = 0; i < seconds * 60; i++) stepSim(sim, FRAME);
        for (let i = 0; i < 6; i++) applyChange(sim, { kind: i % 2 ? "cool" : "heat" });
        const labels = written((ctx) => drawGraphs(ctx, sim, { screen: true, values: true, question: false }));
        expect({ id, seconds, cut: cutOff(labels, 1000, 700) }).toEqual({ id, seconds, cut: [] });
      }
  });

  it("numbers the changes clear of the axis's number and name, also when they are all made at the start", () => {
    for (const id of REACTION_IDS)
      for (const times of [1, 3, 6]) {
        const sim = createSim(id);
        for (let i = 0; i < times; i++) applyChange(sim, { kind: i % 2 ? "cool" : "heat" });
        const labels = written((ctx) => drawGraphs(ctx, sim, { screen: true, values: true, question: false }));
        const rings = labels.filter((l) => l.size === 12 && /^[1-6]$/.test(l.words)).map((l): Label => {
          const [x, y] = [(l.corners[0][0] + l.corners[2][0]) / 2, (l.corners[0][1] + l.corners[2][1]) / 2];
          return { ...l, words: `ring ${l.words}`, corners: [[x - 9, y - 9], [x + 9, y - 9], [x + 9, y + 9], [x - 9, y + 9]] };
        });
        expect(rings).toHaveLength(2 * times);
        const others = labels.filter((l) => !(l.size === 12 && /^[1-6]$/.test(l.words)));
        expect({ id, times, over: onEachOther([...rings, ...others]).filter((pair) => pair.includes("ring")) }).toEqual({ id, times, over: [] });
      }
  });

  it("writes the syringe's volumes above the barrel, where no particle comes", () => {
    const sim = createSim("n2o4");
    const labels = written((ctx) => drawScene(ctx, sim, createBox(sim), { screen: true }));
    const marks = labels.filter((l) => /V₀$/.test(l.words));
    expect(marks.map((l) => l.words)).toEqual(["½V₀", "V₀", "2V₀"]);
    for (const l of marks) expect(l.corners[2][1]).toBeLessThan(inside(sim).y0);
    expect(onEachOther(labels)).toEqual([]);
  });
});
