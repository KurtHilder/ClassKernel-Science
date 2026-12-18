import { describe, expect, it } from "vitest";
import { Vec3 } from "../shared/sensors";
import { average, bubble, muFor, rampAngle, trialFor } from "./tilt";

const rad = (d: number) => (d * Math.PI) / 180;
/** What the accelerometer reads with the phone screen up, tilted θ with its top edge raised (gravity's reaction, 9,8 up). */
const tiltedTopUp = (deg: number, g = 9.8): Vec3 => ({ x: 0, y: g * Math.sin(rad(deg)), z: g * Math.cos(rad(deg)) });

describe("the tilt meter", () => {
  it("reads the ramp's angle from the phone's flat", () => {
    expect(rampAngle(tiltedTopUp(0), null)).toBeCloseTo(0, 6);
    expect(rampAngle(tiltedTopUp(25), null)).toBeCloseTo(25, 6);
    // Screen down reads the same angle.
    const down = tiltedTopUp(25);
    expect(rampAngle({ x: down.x, y: -down.y, z: -down.z }, null)).toBeCloseTo(25, 6);
    // Tilted sideways (the phone lies across the ramp): still the ramp's angle.
    expect(rampAngle({ x: 9.8 * Math.sin(rad(18)), y: 0, z: 9.8 * Math.cos(rad(18)) }, null)).toBeCloseTo(18, 6);
  });

  it("takes a bench's slope and a camera bump out once zeroed", () => {
    // The phone rocks 2° on its camera bump (a turn about its own y-axis), on the bench and on the ramp alike.
    const b = rad(2);
    const onPhone = (v: Vec3): Vec3 => ({ x: v.x * Math.cos(b) - v.z * Math.sin(b), y: v.y, z: v.x * Math.sin(b) + v.z * Math.cos(b) });
    const onBench = onPhone({ x: 0, y: 0, z: 9.8 });
    // The ramp raised 30° about its horizontal hinge: the upward reading, in the ramp's axes, tips by 30°.
    const onRamp = onPhone(tiltedTopUp(30));
    expect(rampAngle(onRamp, onBench)).toBeCloseTo(30, 6);
    expect(rampAngle(onRamp, null)).not.toBeCloseTo(30, 1);
  });

  it("works out μs = tan θ for each trial, and the average of the trials", () => {
    expect(muFor(45)).toBeCloseTo(1, 9);
    expect(muFor(0)).toBe(0);
    expect(trialFor(30).mu).toBeCloseTo(0.5774, 4);
    const avg = average([trialFor(20), trialFor(22), trialFor(24)]);
    expect(avg?.angle).toBeCloseTo(22, 9);
    expect(avg?.mu).toBeCloseTo((Math.tan(rad(20)) + Math.tan(rad(22)) + Math.tan(rad(24))) / 3, 9);
    expect(average([])).toBeNull();
  });

  it("puts the bubble towards the higher edge, whichever way round the phone reports", () => {
    const b = bubble(tiltedTopUp(15), null);
    expect(b.x).toBeCloseTo(0, 6);
    expect(b.y).toBeCloseTo(-0.5, 6); // top edge raised: the bubble goes up the screen, half way at 15° of 30°
    const g = tiltedTopUp(15);
    const flipped = bubble({ x: -g.x, y: -g.y, z: -g.z }, null);
    expect(flipped.y).toBeCloseTo(-0.5, 6);
    expect(bubble(tiltedTopUp(60), null).y).toBeCloseTo(-1, 6);
    expect(bubble(tiltedTopUp(0), null)).toEqual({ x: 0, y: 0 });
  });
});
