import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARAMS,
  MotorParams,
  STEP,
  current,
  direction,
  forceOnP,
  memo,
  motorNow,
  motorTorque,
  position,
  rpm,
  run,
  sampleIndex,
  sampleOf,
  sideCurrent,
  sideForce,
  startState,
  stateAt,
  step,
  thetaAt,
  torqueCurve,
  turnedDeg,
  turnsClockwise,
} from "./motor";
import { validOptions } from "./motorStore";

const P = (o: Partial<MotorParams> = {}): MotorParams => ({ ...DEFAULT_PARAMS, ...o });

/** Run for `secs` real seconds and give the last state. */
function spin(p: MotorParams, secs: number) {
  return run(p, startState(), true, secs).state;
}

describe("the DC motor", () => {
  it("works out F = NBIL on each side", () => {
    const p = P();
    const i = current(p, Math.PI / 2, 0, true);
    expect(i).toBeCloseTo(3); // 6 V / 2 Ω
    expect(sideForce(p, i)).toBeCloseTo(50 * 0.2 * 3 * 0.05); // 1,5 N
  });

  it("keeps the torque one way all the way round with the split ring", () => {
    const p = P();
    const signs = new Set<number>();
    for (let a = 1; a < 360; a += 7) {
      const t = torqueCurve(p, a, 3).split;
      if (Math.abs(t) > 1e-9) signs.add(Math.sign(t));
    }
    expect([...signs]).toEqual([1]);
    // With slip rings it would reverse.
    expect(torqueCurve(p, 30, 3).slip).toBeGreaterThan(0);
    expect(torqueCurve(p, 210, 3).slip).toBeLessThan(0);
  });

  it("has no turning effect with the plane perpendicular to the field, and most along it", () => {
    const p = P();
    expect(Math.abs(motorTorque(p, thetaAt(90), 3))).toBeLessThan(1e-12);
    expect(Math.abs(motorTorque(p, thetaAt(0), 3))).toBeCloseTo(50 * 0.2 * 0.0025 * 3);
    expect(position(thetaAt(90))).toBe("perpendicular");
    expect(position(thetaAt(180))).toBe("parallel");
  });

  it("turns clockwise at first, and the other way with the battery or the poles turned round", () => {
    expect(direction(P())).toBe(-1);
    expect(direction(P({ reversed: true }))).toBe(1);
    expect(direction(P({ swapped: true }))).toBe(1);
    expect(direction(P({ reversed: true, swapped: true }))).toBe(-1);
    expect(rpm(spin(P(), 0.05).omega)).toBeGreaterThan(0);
    expect(rpm(spin(P({ reversed: true }), 0.05).omega)).toBeLessThan(0);
  });

  it("gives forces that turn the coil the way it goes (current along z × B along x is up)", () => {
    const p = P();
    // At θ = 90° side P is at the left (x = −R): an upward force there turns it clockwise.
    const th = Math.PI / 2;
    expect(sideCurrent(p, th, 3)).toBe(1);
    expect(forceOnP(p, th, 3)).toBeGreaterThan(0);
    // Swapping the poles flips the force but not the current.
    expect(sideCurrent(P({ swapped: true }), th, 3)).toBe(1);
    expect(forceOnP(P({ swapped: true }), th, 3)).toBeLessThan(0);
  });

  it("speeds up to a steady speed that rises with the voltage and falls with the load", () => {
    const base = rpm(spin(P(), 0.5).omega);
    expect(base).toBeGreaterThan(1000);
    expect(rpm(spin(P({ voltage: 12 }), 0.5).omega)).toBeGreaterThan(base * 1.5);
    expect(rpm(spin(P({ load: 0.02 }), 0.5).omega)).toBeLessThan(base);
  });

  it("stalls when the load is too big, and doesn't start from the dead spot", () => {
    expect(spin(P({ load: 0.08 }), 0.2).omega).toBe(0);
    const stuck = run(P(), { t: 0, theta: 0, omega: 0 }, true, 0.1).state;
    expect(stuck.omega).toBe(0);
  });

  it("calls it the dead spot only where the turning effect can't beat load and friction", () => {
    expect(motorNow(P(), thetaAt(90), 0, true, false)).toContain("the dead spot");
    // Three degrees off, a big enough turning effect starts it.
    const strong = P({ voltage: 12, load: 0, friction: 0.0001 });
    expect(position(thetaAt(93))).toBe("perpendicular");
    expect(motorNow(strong, thetaAt(93), 0, true, false)).toContain("the forces are about to turn the coil");
    const effect = (deg: number) => memo(strong, thetaAt(deg), 0, true).find((s) => s.head === "Turning effect")!.lines[2];
    expect(effect(90)).toContain("there is no turning effect");
    expect(effect(93)).toContain("so the turning effect is small");
  });

  it("says that a coil at rest with no force on it, or too little, doesn't turn", () => {
    const way = (p: MotorParams, omega = 0) => memo(p, thetaAt(20), omega, true).find((s) => s.head === "Direction")!.lines.join(" ");
    expect(way(P({ voltage: 0 }))).toBe("There is no current, so there is no force on the coil: it doesn't turn.");
    expect(way(P({ field: 0 }))).toBe("There is no magnetic field, so there is no force on the coil: it doesn't turn.");
    expect(way(P({ field: 0 }), -50)).toBe("There is no magnetic field, so there is no force on the coil. It is still turning clockwise, seen from the commutator end.");
    expect(way(P({ load: 0.08 }))).toContain("the coil doesn't turn.");
    expect(way(P())).toContain("so they turn the coil. It turns clockwise, seen from the commutator end.");
  });

  it("writes a negative back emf and current with true minus signs, the emf in brackets", () => {
    const p = P({ backEmf: true, voltage: 6, resistance: 2 });
    const lines = [40, -400].map((w) => memo(p, thetaAt(0), w, true)[0].lines.join(" "));
    const joined = lines.join(" ");
    expect(joined).toContain("− (−");
    expect(joined).not.toMatch(/-/);
  });

  const stalls = "The load and friction are bigger than the turning effect: the motor stalls. Lower the load or raise the voltage.";
  const noVolts = "The battery gives 0 V: no current flows, so there is no force on the coil. Raise the voltage.";
  const noField = "There is no magnetic field, so there is no force on the coil, however big the current. Raise the field.";
  const waiting = "The switch is closed and the current flows: the forces are about to turn the coil.";

  it("says it stalls only when the turning effect is less than the load and friction (P4)", () => {
    const at = Math.PI / 2;
    expect(motorNow(P({ load: 0.08 }), at, 0, true, false)).toBe(stalls);
    expect(motorNow(P({ voltage: 0 }), at, 0, true, false)).toBe(noVolts);
    expect(motorNow(P({ voltage: 0 }), 0, 0, true, true)).toBe(noVolts);
    expect(motorNow(P({ voltage: 0 }), at, -100, true, false)).toBe(noVolts);
    expect(motorNow(P({ field: 0 }), at, 0, true, false)).toBe(noField);
    expect(motorNow(P({ field: 0 }), at, -100, true, false)).toBe(noField);
    expect(motorNow(P(), at, 0, true, true)).toBe(`${waiting} Carry on to see it start.`);
    expect(motorNow(P(), at, 0, true, false)).toBe(waiting);
    expect(motorNow(P(), at, 0, false, false)).toMatch(/^The switch is open: /);
  });

  it("after reversing while it spins, the coil still turns the old way (P5)", () => {
    const at = Math.PI / 2;
    const back = P({ reversed: true });
    // omega < 0 is clockwise.
    expect(motorNow(back, at, -200, true, false)).toBe(
      "The current in side P is into the page, so the forces now turn the coil anticlockwise, but it is still turning clockwise: it slows down first, then turns the other way.",
    );
    expect(motorNow(P(), at, 200, true, false)).toMatch(/so the forces now turn the coil clockwise, but it is still turning anticlockwise: /);
    expect(motorNow(P({ reversed: true, load: 0.08 }), at, -200, true, false)).toMatch(/still turning clockwise: it slows down and stops, as the load and friction are bigger than the turning effect\.$/);
    expect(memo(back, at, -200, true)[2].lines[1]).toBe("It turns clockwise, seen from the commutator end.");
    expect(memo(back, at, 0, true)[2].lines[1]).toBe("It turns anticlockwise, seen from the commutator end.");
    expect(turnsClockwise(back, -200, 3)).toBe(true);
    expect(turnsClockwise(back, 0, 3)).toBe(false);
    // The usual case, word for word.
    expect(motorNow(P(), at, -200, true, false)).toBe(
      "The current in side P is out of the page, so the force on P is up and on Q down: the coil turns clockwise. Each half turn the split ring reverses the current, so it keeps turning the same way.",
    );
  });

  it("says the forces slow the coil when its back emf drives the current the other way (P5)", () => {
    const at = Math.PI / 2;
    for (const [voltage, words] of [
      [1, "The coil turns so fast that its back emf is bigger than the battery's voltage: the current flows the other way, and the forces slow the coil down."],
      [0, "The battery gives 0 V, but the turning coil's back emf still drives a current: the forces it makes slow the coil down."],
    ] as const) {
      const p = P({ backEmf: true, voltage });
      // Lowered while it spins clockwise (ω < 0): the turning effect is against the turning.
      const i = current(p, at, -300, true);
      expect(motorTorque(p, at, i) * -300).toBeLessThan(0);
      expect(motorNow(p, at, -300, true, false)).toBe(words);
      // The same with everything the other way round.
      expect(motorNow(P({ backEmf: true, voltage, reversed: true }), at, 300, true, false)).toBe(words);
    }
    // At the usual voltage it drives the coil, and says so as before.
    expect(motorNow(P({ backEmf: true }), at, -100, true, false)).toMatch(/: the coil turns clockwise\. .* so the current falls\.$/);
  });

  it("draws less current as it speeds up, with back emf on", () => {
    const p = P({ backEmf: true });
    const s = spin(p, 0.5);
    const i = current(p, thetaAt(0), s.omega, true);
    expect(i).toBeLessThan(3);
    expect(i).toBeGreaterThan(0);
    // And turns more slowly than without it.
    expect(Math.abs(s.omega)).toBeLessThan(Math.abs(spin(P(), 0.5).omega));
  });

  it("stays steady at its strongest settings, with back emf on", () => {
    const p = P({ backEmf: true, voltage: 6, resistance: 0.5, field: 0.5, turns: 100, side: 0.1 });
    /** In steps of dt: the largest current in the first two turns, and the time they take. */
    const twoTurns = (dt: number) => {
      let s = startState();
      let most = 0;
      while (s.theta > startState().theta - 4 * Math.PI && s.t < 3) {
        s = step(p, s, true, dt);
        most = Math.max(most, Math.abs(current(p, s.theta, s.omega, true)));
      }
      return { most, time: s.t };
    };
    const { most, time } = twoTurns(STEP);
    // Never more than V / R, 12 A: the back emf can only take away from it.
    expect(most).toBeLessThanOrEqual(12);
    // As fast as the same motor in steps ten times as fine.
    expect(time).toBeLessThan(3);
    expect(time / twoTurns(STEP / 10).time).toBeCloseTo(1, 2);
  });

  it("counts the angle turned from the plane along the field, clockwise", () => {
    expect(turnedDeg(Math.PI / 2)).toBeCloseTo(0);
    expect(turnedDeg(0)).toBeCloseTo(90);
    expect(turnedDeg(thetaAt(250))).toBeCloseTo(250);
  });

  it("sets out the working", () => {
    const steps = memo(P(), Math.PI / 2, 0, true);
    expect(steps[0].lines).toContain("= 3 A");
    expect(steps[1].lines).toContain("= 1,5 N");
    expect(steps[2].lines[1]).toMatch(/clockwise/);
    expect(memo(P(), 0, 0, false)[0].head).toBe("Switch off");
  });

  it("keeps its run to step back through: the angle and speed at any moment, in proportion between samples", () => {
    const p = P();
    const first = sampleOf(p, startState(), true);
    const { state, samples } = run(p, startState(), true, 0.02);
    const all = [first, ...samples];
    expect(all.every((x, k) => k === 0 || x.t > all[k - 1].t)).toBe(true);
    // A sample every half millisecond.
    expect(samples.length).toBeGreaterThanOrEqual(39);
    expect(sampleIndex(all, 0)).toBe(0);
    expect(sampleIndex(all, 1)).toBe(all.length);
    // At a sample, that sample; between two, in proportion.
    const k = 10;
    expect(stateAt(all, all[k].t)!.theta).toBeCloseTo(all[k].theta, 10);
    const mid = stateAt(all, (all[k].t + all[k + 1].t) / 2)!;
    expect(mid.theta).toBeCloseTo((all[k].theta + all[k + 1].theta) / 2, 10);
    expect(mid.omega).toBeCloseTo((all[k].omega + all[k + 1].omega) / 2, 10);
    // Outside the run: nothing kept.
    expect(stateAt(all, -0.001)).toBeNull();
    expect(stateAt(all, state.t + 0.01)).toBeNull();
    expect(stateAt([], 0)).toBeNull();
  });

  it("remembers a time scale and a step size only if they are ones it offers", () => {
    expect(validOptions({}).slow).toBe(50);
    expect(validOptions({ slow: 10 }).slow).toBe(10);
    expect(validOptions({ slow: 37 }).slow).toBe(50);
    expect(validOptions({ step: 0.01 }).step).toBe(0.01);
    expect(validOptions({ step: 3 }).step).toBe(0.001);
  });
});
