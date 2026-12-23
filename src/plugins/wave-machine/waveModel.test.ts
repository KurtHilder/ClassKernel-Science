import { describe, expect, it } from "vitest";
import { LENGTH, PULSE_WIDTH, WaveParams, antinodes, displacementAt, drawnLongitudinalAmp, features, hump, memo, nodes, sendPulse, standingFrequency, startState, step, wavelength } from "./waveModel";

const P: WaveParams = { mode: "waves", kind: "transverse", f: 0.5, v: 2, amp: 0.4, left: 0.5, right: 0.5, end: "fixed", harmonic: 3, mark: 5 };
const run = (p: WaveParams, seconds: number, s = startState()) => {
  for (let k = 0; k < Math.round(seconds * 1000); k++) step(s, p, 0.001);
  return s;
};

describe("a continuous wave", () => {
  it("has λ = v/f and only reaches as far as v·t", () => {
    expect(wavelength(P)).toBe(4);
    const s = run(P, 2);
    expect(s.front).toBeCloseTo(4, 6);
    expect(displacementAt(s, P, 5)).toBe(0);
    // Once the wave fills the rope, the displacement repeats every λ.
    const s2 = run(P, 6);
    expect(displacementAt(s2, P, 1)).toBeCloseTo(displacementAt(s2, P, 5), 6);
  });

  it("counts the whole waves sent, also when the frequency changes half-way", () => {
    const waves = (s: ReturnType<typeof startState>) => s.sent + s.phase / (2 * Math.PI);
    const s = startState();
    expect(waves(s)).toBe(0);
    let before = 0;
    // 0,5 Hz for 8 s, then 2 Hz for 3 s, a frame at a time: 4 waves and 6 more, never one lost or counted twice.
    for (const [f, frames] of [[0.5, 480], [2, 180]])
      for (let k = 0; k < frames; k++) {
        step(s, { ...P, f }, 1 / 60);
        expect(waves(s) - before).toBeCloseTo(f / 60, 9);
        expect(Number.isInteger(s.sent)).toBe(true);
        before = waves(s);
      }
    expect(waves(s)).toBeCloseTo(10, 6);
    // All of it in one step.
    const far = startState();
    step(far, P, 27);
    expect(waves(far)).toBeCloseTo(13.5, 9);
  });

  it("puts crests a wavelength apart, and troughs halfway between", () => {
    const s = run(P, 8);
    const { high, low } = features(s, P);
    expect(high.length).toBeGreaterThanOrEqual(2);
    expect(high[1] - high[0]).toBeCloseTo(4, 6);
    for (const x of high) expect(displacementAt(s, P, x)).toBeCloseTo(0.4, 6);
    for (const x of low) expect(displacementAt(s, P, x)).toBeCloseTo(-0.4, 6);
  });

  it("finds a longitudinal wave's compressions where the displacement falls fastest", () => {
    const L = { ...P, kind: "longitudinal" as const };
    const s = run(L, 8);
    const { high } = features(s, L);
    for (const x of high) {
      const slope = (displacementAt(s, L, x + 1e-4) - displacementAt(s, L, x - 1e-4)) / 2e-4;
      expect(slope).toBeCloseTo((-2 * Math.PI * 0.4) / 4, 3);
    }
    // Drawn smaller when the coils would otherwise cross.
    expect(drawnLongitudinalAmp({ amp: 0.4, f: 0.5, v: 2 })).toBe(0.4);
    expect(drawnLongitudinalAmp({ amp: 0.8, f: 2, v: 1 })).toBeCloseTo((0.7 * 0.5) / (2 * Math.PI), 9);
  });
});

describe("pulses", () => {
  it("add where they overlap, and pass through each other unchanged", () => {
    const p = { ...P, mode: "pulses" as const };
    const s = startState();
    s.pulses = [sendPulse("left", 0.5), sendPulse("right", -0.3)];
    // They meet in the middle after (L/2 + W/2)/v.
    run(p, (LENGTH / 2 + PULSE_WIDTH / 2) / p.v, s);
    expect(displacementAt(s, p, 5)).toBeCloseTo(0.2, 6);
    run(p, 1.5, s);
    const right = s.pulses.find((q) => q.dir === 1)!;
    expect(displacementAt(s, p, right.c)).toBeCloseTo(0.5, 6);
    run(p, 10, s);
    expect(s.pulses).toHaveLength(0);
  });

  it("is a smooth hump the pulse's width", () => {
    expect(hump(0, 0.5)).toBe(0.5);
    expect(hump(PULSE_WIDTH / 2, 0.5)).toBe(0);
    expect(hump(PULSE_WIDTH / 4, 0.5)).toBeCloseTo(0.25, 9);
  });
});

describe("reflection", () => {
  const back = (end: "fixed" | "free") => {
    const p = { ...P, mode: "reflection" as const, end };
    const s = startState();
    s.pulses = [sendPulse("left", 0.5)];
    // Out to the end and back to the middle.
    run(p, (LENGTH / 2 + LENGTH + PULSE_WIDTH / 2) / p.v, s);
    return displacementAt(s, p, 5);
  };
  it("turns a pulse upside down at a fixed end", () => expect(back("fixed")).toBeCloseTo(-0.5, 6));
  it("keeps it the right way up at a free end", () => expect(back("free")).toBeCloseTo(0.5, 6));
  it("never moves a fixed end", () => {
    const p = { ...P, mode: "reflection" as const, end: "fixed" as const };
    const s = startState();
    s.pulses = [sendPulse("left", 0.5)];
    for (let k = 0; k < 80; k++) {
      run(p, 0.1, s);
      expect(Math.abs(displacementAt(s, p, LENGTH))).toBeLessThan(1e-9);
    }
  });
});

describe("standing waves", () => {
  const p = { ...P, mode: "standing" as const };
  it("have f = nv/2L, n + 1 nodes and n antinodes", () => {
    expect(standingFrequency(p)).toBeCloseTo(0.3, 9);
    expect(nodes(p)).toHaveLength(4);
    expect(antinodes(p)).toHaveLength(3);
  });
  it("never move at a node, and swing 2A at an antinode", () => {
    const s = startState();
    let biggest = 0;
    for (let k = 0; k < 40; k++) {
      run(p, 0.1, s);
      for (const x of nodes(p)) expect(Math.abs(displacementAt(s, p, x))).toBeLessThan(1e-9);
      biggest = Math.max(biggest, Math.abs(displacementAt(s, p, antinodes(p)[0])));
    }
    expect(biggest).toBeGreaterThan(0.79);
    expect(biggest).toBeLessThanOrEqual(0.8 + 1e-9);
  });
});

describe("the working", () => {
  it("works v = fλ, the superposition sum and the standing wave's frequency", () => {
    expect(memo(P).flatMap((m) => m.lines)).toContain("λ = v/f = 2/0,5 = 4 m");
    expect(memo({ ...P, mode: "pulses", left: 0.5, right: -0.5 }).flatMap((m) => m.lines).join(" ")).toContain("Equal and opposite");
    expect(memo({ ...P, mode: "standing" }).flatMap((m) => m.lines)).toContain("f = 2/6,67 = 0,3 Hz");
    expect(memo({ ...P, mode: "reflection" }).flatMap((m) => m.lines).join(" ")).toContain("phase change of 180°");
  });

  it("turns the words of a reflection round for a trough", () => {
    const words = (end: "fixed" | "free", left: number) => memo({ ...P, mode: "reflection", end, left }).flatMap((m) => m.lines).join(" ");
    expect(words("fixed", -0.5)).toContain("The pulse pulls down on the wall; by Newton's third law the wall pulls up on the rope.");
    expect(words("fixed", 0.5)).toContain("The pulse pulls up on the wall; by Newton's third law the wall pulls down on the rope.");
    expect(words("free", -0.5)).toContain("The ring slides freely down the pole");
    expect(words("free", 0.5)).toContain("The ring slides freely up the pole");
  });

  it("remembers a time scale only if it is one it offers; the old slow-motion switch was a quarter speed", async () => {
    const { validOptions } = await import("./waveStore");
    expect(validOptions({}).slow).toBe(1);
    expect(validOptions({ slow: 10 }).slow).toBe(10);
    expect(validOptions({ slow: 3 }).slow).toBe(1);
    expect(validOptions({ slow: true }).slow).toBe(4);
    expect(validOptions({ slow: false }).slow).toBe(1);
    expect(validOptions({}).step).toBe(0.5);
    expect(validOptions({ step: 0.001 }).step).toBe(0.001);
    expect(validOptions({ step: 0.1 }).step).toBe(0.1);
    expect(validOptions({ step: 0.2 }).step).toBe(0.5);
  });
});
