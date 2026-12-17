import { describe, expect, it } from "vitest";
import { Circuit, updatePart } from "./circuit";
import { WARM_TIME, advance, switchOn } from "./heat";
import { build } from "./presets";
import { FILAMENT_COLD, ROOM, settledTemperature, solve, solveNow } from "./solve";

// The circuit after switch-on, as time runs: parts warming towards where their
// power settles them, each at its own pace.

/** A cell at the top (+ on the right) and parts down the right-hand side, the current running down through them. */
function loop(emf: number, ...right: Array<Record<string, unknown> & { t: string }>): Circuit {
  const specs = [{ t: "cell", at: [4, 2], emf } as never];
  right.forEach((p, i) => specs.push({ ...p, at: [8, 4 + 2 * i], v: true } as never));
  const bottom = 3 + 2 * right.length;
  return build(
    specs,
    [
      [[5, 2], [8, 2], [8, 3]],
      [[8, bottom], [8, bottom + 1], [1, bottom + 1], [1, 2], [3, 2]],
    ],
    1,
  );
}

/** Run for `seconds`, a frame at a time, as the page does (60 frames a second at speed ×speed). */
function run(c: Circuit, seconds: number, speed = 1) {
  let step = advance(c, switchOn(), 0);
  const frame = speed / 60;
  for (let t = 0; t < seconds - 1e-9; t += frame) step = advance(step.circuit, step.moment, Math.min(frame, seconds - t));
  return step;
}

describe("switch-on", () => {
  it("starts with no time gone and everything at room temperature", () => {
    const m = switchOn();
    expect(m.t).toBe(0);
    const c = loop(12, { t: "resistor", R: 4, watts: 50 });
    expect(solveNow(c, m).parts[c.parts[1].id].T).toBe(ROOM);
  });

  it("moving on by no time changes nothing", () => {
    const c = loop(12, { t: "resistor", R: 4, watts: 50 });
    const step = advance(c, switchOn(), 0);
    expect(step.moment.t).toBe(0);
    expect(step.circuit).toBe(c);
    expect(step.solution.parts[c.parts[1].id].T).toBe(ROOM);
  });
});

describe("a resistor warming", () => {
  it("ohmic: gets 63 % of the way to its settled temperature in one warm-up time, its current never changing", () => {
    const c = loop(12, { t: "resistor", R: 4, watts: 50 });
    const settled = settledTemperature({ watts: 50 }, 36);
    const step = advance(c, switchOn(), WARM_TIME.resistor);
    const r = step.solution.parts[c.parts[1].id];
    expect(step.moment.t).toBeCloseTo(WARM_TIME.resistor, 9);
    expect(r.T).toBeCloseTo(settled + (ROOM - settled) * Math.exp(-1), 6);
    expect(Math.abs(r.I)).toBeCloseTo(3, 9);
    // A frame at a time comes to the same.
    expect(run(c, 30, 10).solution.parts[c.parts[1].id].T).toBeCloseTo(r.T, 6);
  });

  it("non-ohmic: its current falls as it warms, to where solve() says it settles", () => {
    const c = { ...loop(12, { t: "resistor", R: 4, watts: 50 }), nonOhmic: true };
    const id = c.parts[1].id;
    const cold = solveNow(c, switchOn()).parts[id];
    expect(Math.abs(cold.I)).toBeCloseTo(3, 9);
    const minute = advance(c, switchOn(), 60).solution.parts[id];
    const later = advance(c, switchOn(), 600).solution.parts[id];
    const settled = solve(c).parts[id];
    expect(Math.abs(minute.I)).toBeLessThan(3);
    expect(Math.abs(later.I)).toBeLessThan(Math.abs(minute.I));
    expect(later.I).toBeCloseTo(settled.I, 6);
    expect(later.T).toBeCloseTo(settled.T, 3);
  });

  it("cools when the current stops", () => {
    const c = loop(12, { t: "switch", closed: true }, { t: "resistor", R: 4, watts: 50 });
    const warm = advance(c, switchOn(), 60);
    const off = updatePart(warm.circuit, c.parts[1].id, { closed: false });
    const cooler = advance(off, warm.moment, 30);
    const T = cooler.solution.parts[c.parts[2].id].T;
    expect(T).toBeLessThan(warm.solution.parts[c.parts[2].id].T);
    expect(T).toBeCloseTo(ROOM + (warm.solution.parts[c.parts[2].id].T - ROOM) * Math.exp(-1), 6);
  });
});

describe("a filament lamp", () => {
  // A 2,5 V, 8,3 Ω lamp straight across 2,5 V.
  const lamp = () => ({ ...loop(2.5, { t: "lamp", R: 8.3, ratedV: 2.5 }), nonOhmic: true, glowAt: 2.5 ** 2 / 8.3 });

  it("non-ohmic: cold, it has a fifth of its working resistance and takes five times the current", () => {
    const c = lamp();
    const r = solveNow(c, switchOn()).parts[c.parts[1].id];
    expect(Math.abs(r.V / r.I)).toBeCloseTo(8.3 * FILAMENT_COLD, 9);
    expect(Math.abs(r.I)).toBeCloseTo(2.5 / (8.3 * FILAMENT_COLD), 9);
    // Dark: its filament hasn't warmed yet.
    expect(r.glow).toBe(0);
  });

  it("non-ohmic: warms within a second to its working resistance and full glow", () => {
    const c = lamp();
    const r = run(c, 1).solution.parts[c.parts[1].id];
    expect(Math.abs(r.V / r.I)).toBeCloseTo(8.3, 4);
    expect(r.glow).toBeCloseTo(1, 4);
  });

  it("ohmic: the same current from the start, but it still takes a moment to glow", () => {
    const c = { ...lamp(), nonOhmic: false };
    const start = solveNow(c, switchOn()).parts[c.parts[1].id];
    expect(Math.abs(start.I)).toBeCloseTo(2.5 / 8.3, 9);
    const r = advance(c, switchOn(), WARM_TIME.lamp).solution.parts[c.parts[1].id];
    expect(Math.abs(r.I)).toBeCloseTo(2.5 / 8.3, 9);
    expect(r.glow).toBeGreaterThan(0.5);
    expect(r.glow).toBeLessThan(0.7);
  });

  it("settles without swinging, however long one step is", () => {
    const c = lamp();
    const r = advance(c, switchOn(), 1000).solution.parts[c.parts[1].id];
    expect(Math.abs(r.V / r.I)).toBeCloseTo(8.3, 6);
  });
});

describe("breaking", () => {
  it("an LED with nothing to hold its current down burns out within a fraction of a second", () => {
    const c = loop(6, { t: "led" });
    const id = c.parts[1].id;
    const step = run(c, 0.1);
    expect(step.circuit.parts[1].blown).toBe(true);
    expect(step.solution.parts[id].I).toBe(0);
    // It had to be overloaded for a moment first.
    expect(advance(c, switchOn(), 0.001).circuit.parts[1].blown).toBe(false);
  });

  it("an LED with a series resistor runs for as long as it likes", () => {
    const c = loop(6, { t: "led" }, { t: "resistor", R: 200 });
    const step = run(c, 2, 100);
    expect(step.circuit).toBe(c);
    expect(step.solution.parts[c.parts[1].id].on).toBe(true);
  });

  it("an overloaded fuse blows at once", () => {
    const c = loop(6, { t: "fuse", rating: 2 }, { t: "resistor", R: 2 });
    const step = advance(c, switchOn(), 1 / 60);
    expect(step.circuit.parts[1].blown).toBe(true);
    expect(step.solution.parts[c.parts[2].id].I).toBe(0);
  });
});
