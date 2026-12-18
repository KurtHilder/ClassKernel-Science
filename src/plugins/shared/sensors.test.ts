import { describe, expect, it } from "vitest";
import { angleBetween, headingFrom, lowPass, lowPassVec, vecLength } from "./sensors";

describe("the sensors' small maths", () => {
  it("finds the angle between two directions, whatever their lengths", () => {
    expect(angleBetween({ x: 0, y: 0, z: 9.8 }, { x: 0, y: 0, z: 1 })).toBeCloseTo(0, 6);
    expect(angleBetween({ x: 0, y: 0, z: 9.8 }, { x: 0, y: 5, z: 0 })).toBeCloseTo(90, 6);
    const s = Math.sin((30 * Math.PI) / 180);
    const c = Math.cos((30 * Math.PI) / 180);
    expect(angleBetween({ x: 0, y: 0, z: 9.8 }, { x: 0, y: 9.8 * s, z: 9.8 * c })).toBeCloseTo(30, 6);
    expect(angleBetween({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBe(0);
    expect(vecLength({ x: 3, y: 4, z: 12 })).toBe(13);
  });

  it("smooths a reading towards the next one", () => {
    expect(lowPass(null, 5, 0.2)).toBe(5);
    expect(lowPass(10, 20, 0.25)).toBe(12.5);
    expect(lowPassVec({ x: 0, y: 0, z: 0 }, { x: 4, y: 8, z: -4 }, 0.5)).toEqual({ x: 2, y: 4, z: -2 });
  });

  it("reads a compass heading from an iPhone's webkitCompassHeading or an absolute alpha", () => {
    expect(headingFrom({ alpha: 10, webkitCompassHeading: 123.5, webkitCompassAccuracy: 15 }, false)).toEqual({ t: 0, heading: 123.5, accuracy: 15 });
    // A negative accuracy means the iPhone's compass needs calibrating: no figure to show.
    expect(headingFrom({ alpha: 10, webkitCompassHeading: 90, webkitCompassAccuracy: -1 }, false)?.accuracy).toBeNull();
    // alpha runs anticlockwise from north; a heading runs clockwise.
    expect(headingFrom({ alpha: 90 }, true)?.heading).toBe(270);
    expect(headingFrom({ alpha: 0 }, true)?.heading).toBe(0);
    expect(headingFrom({ alpha: 90, absolute: true }, false)?.heading).toBe(270);
    // A relative alpha (Chrome's plain deviceorientation) is no compass.
    expect(headingFrom({ alpha: 90, absolute: false }, false)).toBeNull();
    expect(headingFrom({ alpha: null }, true)).toBeNull();
  });
});
