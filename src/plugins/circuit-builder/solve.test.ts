import { describe, expect, it } from "vitest";
import { Circuit, edgeKey, updatePart } from "./circuit";
import { build } from "./presets";
import { Precision, readingText } from "./drawing";
import { seededRandom } from "../shared/canvas";
import {
  ALPHA,
  LED_MAX,
  LED_RS,
  ROOM,
  cellFigures,
  cellWorking,
  ledCurrent,
  meterValue,
  settledTemperature,
  solve,
  solveLinear,
  warmResistance,
} from "./solve";

// The circuits here are drawn on the grid the way a teacher would draw them,
// and every expected value is worked by hand, the way the memo would.

/** A loop: a cell at the top (+ on the right), parts down the right-hand side, wire back along the bottom and left. */
type LoopPart = {
  t: "resistor" | "lamp" | "ammeter" | "voltmeter" | "switch" | "fuse" | "diode" | "led";
  R?: number;
  closed?: boolean;
  rating?: number;
  rev?: boolean;
  watts?: number;
  colour?: "red" | "green" | "blue";
  blown?: boolean;
};
function loop(cell: { emf: number; r?: number }, ...right: LoopPart[]): Circuit {
  // Cell centred at (4,2): terminals (3,2) − and (5,2) +. Parts stacked vertically on x = 8 from y = 3.
  const specs = [{ t: "cell" as const, at: [4, 2] as [number, number], emf: cell.emf, r: cell.r ?? 0 }];
  const paths: Array<Array<[number, number]>> = [[[5, 2], [8, 2], [8, 3]]];
  right.forEach((p, i) => {
    const y = 4 + 2 * i;
    specs.push({ ...p, at: [8, y], v: true } as never);
  });
  const bottom = 3 + 2 * right.length;
  paths.push([[8, bottom], [8, bottom + 1], [1, bottom + 1], [1, 2], [3, 2]]);
  return build(specs, paths, 1);
}

const part = (c: Circuit, i: number) => c.parts[i];
const reading = (c: Circuit, i: number) => solve(c).parts[c.parts[i].id];

describe("linear solver", () => {
  it("solves a small system", () => {
    const x = solveLinear(
      [
        [2, 1],
        [1, 3],
      ],
      [3, 5],
    );
    expect(x[0]).toBeCloseTo(0.8, 12);
    expect(x[1]).toBeCloseTo(1.4, 12);
  });
});

describe("series circuits", () => {
  it("Ohm's law: 12 V across 4 Ω drives 3 A", () => {
    const c = loop({ emf: 12 }, { t: "resistor", R: 4 });
    const r = reading(c, 1);
    expect(Math.abs(r.I)).toBeCloseTo(3, 6);
    expect(Math.abs(r.V)).toBeCloseTo(12, 5);
    expect(r.P).toBeCloseTo(36, 4);
  });

  it("the same current everywhere, and every wire step carries it", () => {
    const c = loop({ emf: 6 }, { t: "ammeter" }, { t: "resistor", R: 2 }, { t: "lamp", R: 4 });
    const s = solve(c);
    expect(meterValue(part(c, 1), s.parts[part(c, 1).id])).toBeCloseTo(1, 6);
    expect(Math.abs(s.parts[part(c, 2).id].I)).toBeCloseTo(1, 6);
    expect(Math.abs(s.parts[part(c, 3).id].V)).toBeCloseTo(4, 5);
    for (const w of c.wires) expect(Math.abs(s.wires[w])).toBeCloseTo(1, 6);
  });

  it("internal resistance: emf 12 V, r = 2 Ω, R = 4 Ω gives 2 A, a terminal voltage of 8 V and 4 V lost", () => {
    const c = loop({ emf: 12, r: 2 }, { t: "resistor", R: 4 });
    const s = solve(c);
    const f = cellFigures(part(c, 0), s.parts[part(c, 0).id]);
    expect(f.current).toBeCloseTo(2, 9);
    expect(f.terminal).toBeCloseTo(8, 9);
    expect(f.lost).toBeCloseTo(4, 9);
    expect(f.external).toBeCloseTo(4, 9);
    expect(s.parts[part(c, 0).id].P).toBeCloseTo(16, 9); // delivered: V × I
  });

  it("an open switch stops the current, and a voltmeter across it reads the emf", () => {
    const c = loop({ emf: 9, r: 1 }, { t: "switch", closed: false }, { t: "lamp", R: 3 });
    // A voltmeter across the switch's terminals (8,3) and (8,5), out to the side.
    const withMeter = build(
      [
        ...c.parts.map((p) => ({ ...p, t: p.type, at: [p.x, p.y] as [number, number], v: p.rot % 2 === 1 })),
        { t: "voltmeter", at: [10, 4], v: true },
      ],
      [[[8, 3], [10, 3]], [[8, 5], [10, 5]], ...c.wires.map((w) => wirePath(w))],
      1,
    );
    const s = solve(withMeter);
    expect(s.parts[withMeter.parts[2].id].I).toBe(0);
    expect(meterValue(withMeter.parts[3], s.parts[withMeter.parts[3].id])).toBeCloseTo(9, 9);
    // Close it: 9 / (1 + 3) = 2,25 A, and the voltmeter across a closed switch reads 0.
    const closed = updatePart(withMeter, withMeter.parts[1].id, { closed: true });
    const t = solve(closed);
    expect(Math.abs(t.parts[closed.parts[2].id].I)).toBeCloseTo(2.25, 9);
    expect(meterValue(closed.parts[3], t.parts[closed.parts[3].id])).toBe(0);
  });

  it("a voltmeter in series reads the emf and lets no current through", () => {
    const c = loop({ emf: 6 }, { t: "voltmeter" }, { t: "lamp", R: 6 });
    const s = solve(c);
    expect(meterValue(part(c, 1), s.parts[part(c, 1).id])).toBeCloseTo(6, 9);
    expect(s.parts[part(c, 2).id].P).toBe(0);
  });
});

/** An edge key back to a two-point path, for rebuilding a circuit. */
function wirePath(key: string): Array<[number, number]> {
  const [x, y, o] = key.split(",");
  const p: [number, number] = [Number(x), Number(y)];
  return [p, o === "h" ? [p[0] + 1, p[1]] : [p[0], p[1] + 1]];
}

describe("parallel circuits", () => {
  const parallel = (R1: number, R2: number, emf = 6) =>
    build(
      [
        { t: "cell", at: [4, 2], emf },
        { t: "ammeter", at: [8, 2] },
        { t: "resistor", at: [6, 5], R: R1 },
        { t: "resistor", at: [6, 8], R: R2 },
      ],
      [
        [[5, 2], [7, 2]],
        [[9, 2], [10, 2], [10, 8], [7, 8]],
        [[10, 5], [7, 5]],
        [[3, 2], [2, 2], [2, 8], [5, 8]],
        [[2, 5], [5, 5]],
      ],
      1,
    );

  it("3 Ω and 6 Ω in parallel across 6 V: 2 A and 1 A, 3 A in the main line (2 Ω)", () => {
    const c = parallel(3, 6);
    const s = solve(c);
    expect(Math.abs(s.parts[c.parts[2].id].I)).toBeCloseTo(2, 6);
    expect(Math.abs(s.parts[c.parts[3].id].I)).toBeCloseTo(1, 6);
    expect(meterValue(c.parts[1], s.parts[c.parts[1].id])).toBeCloseTo(3, 6);
    expect(cellFigures(c.parts[0], s.parts[c.parts[0].id]).external).toBeCloseTo(2, 5);
  });

  it("the current divides at a junction: the wire steps on each side add up", () => {
    const c = parallel(3, 6);
    const s = solve(c);
    // At (10,5): 3 A comes down from above, 2 A leaves left into R1's wire, 1 A carries on down.
    expect(Math.abs(s.wires[edgeKey(10, 4, 10, 5)])).toBeCloseTo(3, 6);
    expect(Math.abs(s.wires[edgeKey(9, 5, 10, 5)])).toBeCloseTo(2, 6);
    expect(Math.abs(s.wires[edgeKey(10, 5, 10, 6)])).toBeCloseTo(1, 6);
  });

  it("a wire across a resistor shorts it out: no current through it, and the wire takes it all", () => {
    let c = parallel(3, 6);
    // A wire straight across R2's ends, below it.
    c = build(
      [...c.parts.map((p) => ({ ...p, t: p.type, at: [p.x, p.y] as [number, number] }))],
      [...c.wires.map(wirePath), [[5, 8], [5, 9], [7, 9], [7, 8]]],
      1,
    );
    const s = solve(c);
    expect(s.parts[c.parts[3].id].I).toBe(0);
    // The cell is now shorted, by wire alone.
    expect(s.shorted).toEqual([c.parts[0].id]);
  });

  it("an ammeter across a lamp takes all the current and the lamp goes out", () => {
    const c = build(
      [
        { t: "cell", at: [4, 2], emf: 6 },
        { t: "resistor", at: [8, 4], v: true, R: 10 },
        { t: "lamp", at: [5, 6], R: 6 },
        { t: "ammeter", at: [5, 8] },
      ],
      [
        [[5, 2], [8, 2], [8, 3]],
        [[8, 5], [8, 6], [6, 6]],
        [[3, 2], [2, 2], [2, 6], [4, 6]],
        [[4, 6], [4, 8]],
        [[6, 6], [6, 8]],
      ],
      1,
    );
    const s = solve(c);
    expect(meterValue(c.parts[3], s.parts[c.parts[3].id])).toBeCloseTo(0.6, 6);
    expect(s.parts[c.parts[2].id].P).toBe(0);
  });

  it("an ammeter with a bare wire beside it reads nothing: the wire takes the current", () => {
    const c = build(
      [
        { t: "cell", at: [4, 2], emf: 6 },
        { t: "resistor", at: [8, 4], v: true, R: 3 },
        { t: "ammeter", at: [5, 6] },
      ],
      [
        [[5, 2], [8, 2], [8, 3]],
        [[8, 5], [8, 6], [6, 6]],
        [[3, 2], [2, 2], [2, 6], [4, 6]],
        [[4, 6], [4, 7], [6, 7], [6, 6]],
      ],
      1,
    );
    const s = solve(c);
    expect(meterValue(c.parts[2], s.parts[c.parts[2].id])).toBeLessThan(1e-3);
    expect(Math.abs(s.parts[c.parts[1].id].I)).toBeCloseTo(2, 6);
  });
});

describe("cells", () => {
  it("cells in series add their emfs; turned round, they cancel", () => {
    const aiding = build(
      [
        { t: "cell", at: [4, 2], emf: 1.5 },
        { t: "cell", at: [7, 2], emf: 1.5 },
        { t: "resistor", at: [10, 4], v: true, R: 3 },
      ],
      [[[5, 2], [6, 2]], [[8, 2], [10, 2], [10, 3]], [[10, 5], [10, 6], [2, 6], [2, 2], [3, 2]]],
      1,
    );
    expect(Math.abs(reading(aiding, 2).I)).toBeCloseTo(1, 6);
    const opposing = build(
      [
        { t: "cell", at: [4, 2], emf: 1.5 },
        { t: "cell", at: [7, 2], emf: 1.5, rev: true } as never,
        { t: "resistor", at: [10, 4], v: true, R: 3 },
      ],
      [[[5, 2], [6, 2]], [[8, 2], [10, 2], [10, 3]], [[10, 5], [10, 6], [2, 6], [2, 2], [3, 2]]],
      1,
    );
    expect(Math.abs(reading(opposing, 2).I)).toBeLessThan(1e-9);
  });

  const working = (c: Circuit, i: number, precision: Precision, alone: boolean) => {
    const r = reading(c, i);
    return cellWorking(c.parts[i], cellFigures(c.parts[i], r), r.P, alone, (v, more) => readingText(v, precision, more));
  };

  it("a cell driven backwards by a stronger one takes energy in (P3)", () => {
    const c = build(
      [
        { t: "cell", at: [4, 2], emf: 12, r: 1 },
        { t: "cell", at: [7, 2], emf: 6, r: 1, rev: true } as never,
        { t: "resistor", at: [10, 4], v: true, R: 4 },
      ],
      [[[5, 2], [6, 2]], [[8, 2], [10, 2], [10, 3]], [[10, 5], [10, 6], [2, 6], [2, 2], [3, 2]]],
      1,
    );
    const weak = working(c, 1, "dp2", false);
    expect(weak.terminal).toBe("V = ε + Ir = 6 + (1,00)(1) = 7,00 V: a stronger cell drives the current backwards through this one");
    expect(weak.power).toBe("7,00 W taken in from the circuit (VI): 6,00 W stored (εI) and 1,00 W heats the cell (I²r)");
    const strong = working(c, 0, "dp2", false);
    expect(strong.terminal).toBe("V = ε − Ir = 12 − (1,00)(1) = 11,00 V — 1,00 V are “lost” inside the cell");
    expect(strong.power).toBe("12,00 W made by the emf (εI); 11,00 W delivered to the circuit (VI)");
  });

  it("says a cell whose lost volts are more than its emf takes energy in, though the current goes its way (P3)", () => {
    const c = build(
      [
        { t: "cell", at: [4, 2], emf: 12 },
        { t: "cell", at: [7, 2], emf: 1.5, r: 2 },
        { t: "resistor", at: [10, 4], v: true, R: 2.5 },
      ],
      [[[5, 2], [6, 2]], [[8, 2], [10, 2], [10, 3]], [[10, 5], [10, 6], [2, 6], [2, 2], [3, 2]]],
      1,
    );
    const w = working(c, 1, "dp2", false);
    expect(w.terminal).toMatch(/^V = ε − Ir = 1,5 − \(3,00\)\(2\) = −4,50 V — /);
    expect(w.power).toBe("4,50 W made by the emf (εI) and 13,50 W taken in from the circuit (VI): all 18,00 W heats the cell (I²r)");
  });

  it("gives the numbers in the working enough figures to multiply out (P21)", () => {
    const one = loop({ emf: 12, r: 5 }, { t: "resistor", R: 8 });
    const w = working(one, 0, "dp2", true);
    // 12 − (0,923)(5) is 7,385, which rounds to 7,39: one figure more again.
    expect(w.terminal).toMatch(/^V = ε − Ir = 12 − \(0,9231\)\(5\) = 7,38 V — /);
    expect(w.external).toBe("R = V ÷ I = 7,3846 ÷ 0,9231 = 8,00 Ω");
    // Where the readings already multiply out, they stay as they are.
    expect(working(loop({ emf: 12, r: 2 }, { t: "resistor", R: 4 }), 0, "dp2", true).external).toBe("R = V ÷ I = 8,00 ÷ 2,00 = 4,00 Ω");
  });

  it("shows the answer to one figure more where the reading rounds an exact half down (P21)", () => {
    // 1,5 − (0,030)(0,5) is exactly 1,485, which the computer's readings round to 1,48.
    const w = working(loop({ emf: 1.5, r: 0.5 }, { t: "resistor", R: 49.5 }), 0, "dp2", true);
    expect(w.terminal).toMatch(/^V = ε − Ir = 1,5 − \(0,030\)\(0,5\) = 1,485 V — /);
    expect(w.external).toBe("R = V ÷ I = 1,485 ÷ 0,030 = 49,50 Ω");
  });

  it("every printed line gives its printed answer, in 200 random circuits of one cell and one resistor (P21)", () => {
    const rand = seededRandom(21);
    const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", ".").replace("−", "-"));
    // What a calculator shows for the line, rounded as a boy rounds it (a half goes up), to the answer's decimals.
    const rounded = (x: number, answer: string) => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** (answer.split(",")[1]?.length ?? 0) + 1e-6)) / 10 ** (answer.split(",")[1]?.length ?? 0);
    const wrong: string[] = [];
    for (let n = 0; n < 200; n++) {
      const cell = { emf: (3 + Math.floor(rand() * 46)) / 2, r: Math.floor(rand() * 51) / 10 };
      const c = loop(cell, { t: "resistor", R: (1 + Math.floor(rand() * 200)) / 2 });
      for (const precision of ["dp2", "sf3"] as const) {
        const w = working(c, 0, precision, true);
        const [, emf, I, r, V] = /= (\S+) − \((.+?)\)\((.+?)\) = (.+?) V/.exec(w.terminal)!;
        if (rounded(num(emf) - num(I) * num(r), V) !== num(V)) wrong.push(w.terminal);
        const [, top, under, R] = /V ÷ I = (.+?) ÷ (.+?) = (.+?) Ω/.exec(w.external)!;
        if (rounded(num(top) / num(under), R) !== num(R)) wrong.push(w.external);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("a cell with no internal resistance shorted by a wire is reported, not solved to a number", () => {
    const c = build([{ t: "cell", at: [4, 2], emf: 6 }], [[[3, 2], [3, 4], [5, 4], [5, 2]]], 1);
    const s = solve(c);
    expect(s.shorted).toEqual([c.parts[0].id]);
  });

  it("a real cell shorted by a wire drives emf / r", () => {
    const c = build([{ t: "cell", at: [4, 2], emf: 6, r: 0.5 }], [[[3, 2], [3, 4], [5, 4], [5, 2]]], 1);
    const s = solve(c);
    expect(s.shorted).toEqual([c.parts[0].id]);
    expect(s.parts[c.parts[0].id].I).toBeCloseTo(12, 9);
  });
});

describe("diodes", () => {
  it("conducts along its arrow and blocks against it", () => {
    // Current leaves the + terminal (right), goes down the right side through the parts.
    const forward = loop({ emf: 6 }, { t: "diode" }, { t: "lamp", R: 6 });
    const s = solve(forward);
    expect(s.parts[forward.parts[1].id].on).toBe(true);
    expect(s.parts[forward.parts[2].id].P).toBeCloseTo(6, 6);
    const backward = loop({ emf: 6 }, { t: "diode", rev: true }, { t: "lamp", R: 6 });
    const t = solve(backward);
    expect(t.parts[backward.parts[1].id].on).toBe(false);
    expect(t.parts[backward.parts[2].id].P).toBe(0);
    // The blocking diode has the whole emf across it.
    expect(Math.abs(t.parts[backward.parts[1].id].V)).toBeCloseTo(6, 6);
  });
});

describe("fuses", () => {
  it("blows when the current is over its rating, and the circuit goes dead", () => {
    const c = loop({ emf: 6 }, { t: "fuse", rating: 2 }, { t: "resistor", R: 2 });
    const s = solve(c);
    expect(s.blown).toEqual([c.parts[1].id]);
    expect(s.parts[c.parts[2].id].I).toBe(0);
  });

  it("holds at or under its rating", () => {
    const c = loop({ emf: 6 }, { t: "fuse", rating: 3 }, { t: "resistor", R: 2 });
    const s = solve(c);
    expect(s.blown).toEqual([]);
    expect(Math.abs(s.parts[c.parts[2].id].I)).toBeCloseTo(3, 5);
  });

  it("stays blown until replaced", () => {
    const c = loop({ emf: 6 }, { t: "fuse", rating: 9 }, { t: "resistor", R: 2 });
    const blown = updatePart(c, c.parts[1].id, { blown: true });
    expect(solve(blown).parts[c.parts[2].id].I).toBe(0);
    expect(solve(blown).blown).toEqual([]);
  });
});

describe("LEDs", () => {
  it("carry 20 mA at their colour's pd, next to nothing below it, and nothing backwards", () => {
    expect(ledCurrent("red", 2.0)).toBeCloseTo(0.02, 9);
    expect(ledCurrent("blue", 3.2)).toBeCloseTo(0.02, 9);
    expect(ledCurrent("red", 1.5)).toBeLessThan(1e-4);
    expect(ledCurrent("blue", 2.5)).toBeLessThan(1e-6);
    expect(Math.abs(ledCurrent("red", -5))).toBeLessThan(1e-12);
    // The curve: more pd, more current, faster and faster.
    expect(ledCurrent("red", 2.1) - ledCurrent("red", 2.0)).toBeGreaterThan(ledCurrent("red", 2.0) - ledCurrent("red", 1.9));
  });

  it("with a series resistor: about 2 V across a red LED and the rest across the resistor", () => {
    const c = loop({ emf: 6 }, { t: "led" }, { t: "resistor", R: 200 });
    const s = solve(c);
    const led = s.parts[c.parts[1].id];
    const res = s.parts[c.parts[2].id];
    expect(s.settled).toBe(true);
    expect(led.I).toBeGreaterThan(0.018);
    expect(led.I).toBeLessThan(0.021);
    expect(led.I).toBeCloseTo(res.I, 12);
    expect(led.V + res.V).toBeCloseTo(6, 9);
    expect(led.I).toBeCloseTo(ledCurrent("red", led.V), 9);
    expect(led.on).toBe(true);
    expect(led.glow).toBeCloseTo(led.I / 0.02, 12);
    expect(led.R).toBeCloseTo(led.V / led.I, 9);
  });

  it("turned round, it carries nothing and has the whole emf across it", () => {
    const c = loop({ emf: 6 }, { t: "led", rev: true }, { t: "resistor", R: 200 });
    const s = solve(c);
    const led = s.parts[c.parts[1].id];
    expect(led.I).toBe(0);
    expect(led.on).toBe(false);
    expect(led.glow).toBe(0);
    expect(Math.abs(led.V)).toBeCloseTo(6, 6);
  });

  it("a blue LED needs more pd than a red one: on 2,5 V the red one lights and the blue one doesn't", () => {
    const blue = loop({ emf: 2.5 }, { t: "led", colour: "blue" }, { t: "resistor", R: 47 });
    expect(solve(blue).parts[blue.parts[1].id].on).toBe(false);
    const red = loop({ emf: 2.5 }, { t: "led", colour: "red" }, { t: "resistor", R: 47 });
    expect(solve(red).parts[red.parts[1].id].on).toBe(true);
  });

  it("with nothing to hold the current down it is overloaded; burnt out, it carries nothing", () => {
    const c = loop({ emf: 6 }, { t: "led" });
    const s = solve(c);
    const I = s.parts[c.parts[1].id].I;
    expect(I).toBeGreaterThan(LED_MAX);
    // Only its own few ohms hold it: 6 V = its junction's pd + I·Rs.
    expect(I).toBeLessThan(6 / LED_RS);
    expect(s.overloaded).toEqual([c.parts[1].id]);
    const burnt = updatePart(c, c.parts[1].id, { blown: true });
    const t = solve(burnt);
    expect(t.parts[c.parts[1].id].I).toBe(0);
    expect(t.overloaded).toEqual([]);
  });

  it("two in parallel, facing opposite ways: one lights whichever way round the cell is", () => {
    const c = build(
      [
        { t: "cell", at: [4, 2], emf: 6 },
        { t: "resistor", at: [8, 4], v: true, R: 220 },
        { t: "led", at: [5, 6], rev: true },
        { t: "led", at: [5, 8], colour: "green" },
      ],
      [
        [[5, 2], [8, 2], [8, 3]],
        [[8, 5], [8, 6], [6, 6]],
        [[3, 2], [2, 2], [2, 6], [4, 6]],
        [[4, 6], [4, 8]],
        [[6, 6], [6, 8]],
      ],
      1,
    );
    const s = solve(c);
    expect(s.parts[c.parts[2].id].on).toBe(true);
    expect(s.parts[c.parts[3].id].on).toBe(false);
  });
});

describe("heat", () => {
  it("a resistor settles at 150 °C converting its rated power, and its resistance rises about 5 % there", () => {
    expect(settledTemperature({ watts: 10 }, 10)).toBeCloseTo(150, 12);
    expect(settledTemperature({ watts: 10 }, 0)).toBe(ROOM);
    expect(settledTemperature({ watts: 10 }, 5)).toBeCloseTo(85, 12);
    expect(warmResistance(100, ROOM)).toBe(100);
    expect(warmResistance(100, 150)).toBeCloseTo(100 * (1 + ALPHA * 130), 12);
    expect(warmResistance(100, 150) / 100 - 1).toBeGreaterThan(0.05);
    expect(warmResistance(100, 150) / 100 - 1).toBeLessThan(0.06);
  });

  it("ohmic: 12 V across 4 Ω (50 W rating) converts 36 W and settles at 113,6 °C, still 4 Ω", () => {
    const c = loop({ emf: 12 }, { t: "resistor", R: 4, watts: 50 });
    const r = reading(c, 1);
    expect(r.P).toBeCloseTo(36, 6);
    expect(r.T).toBeCloseTo(20 + (130 * 36) / 50, 6);
    expect(r.R).toBe(4);
    expect(Math.abs(r.I)).toBeCloseTo(3, 9);
  });

  it("non-ohmic: the resistor settles where its temperature, resistance and power agree, carrying a little less", () => {
    const c = { ...loop({ emf: 12 }, { t: "resistor", R: 4, watts: 50 }), nonOhmic: true };
    const s = solve(c);
    const r = s.parts[c.parts[1].id];
    expect(s.settled).toBe(true);
    expect(r.T).toBeCloseTo(settledTemperature({ watts: 50 }, r.P), 6);
    expect(r.R).toBeCloseTo(warmResistance(4, r.T), 9);
    expect(Math.abs(r.V / r.I)).toBeCloseTo(r.R, 9);
    // About 110 °C, so about 4 % more resistance: 2,90 A instead of 3 A.
    expect(Math.abs(r.I)).toBeLessThan(2.91);
    expect(Math.abs(r.I)).toBeGreaterThan(2.88);
  });
});

describe("lamps", () => {
  it("glow in proportion to their power, against the circuit's full-glow power", () => {
    const c = { ...loop({ emf: 6 }, { t: "lamp", R: 6 }, { t: "lamp", R: 6 }), glowAt: 3 };
    const s = solve(c);
    // 0,5 A each: 1,5 W, half of full glow.
    expect(s.parts[c.parts[1].id].glow).toBeCloseTo(0.5, 6);
  });
});
