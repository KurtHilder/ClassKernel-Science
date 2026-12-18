import { describe, expect, it } from "vitest";
import { NO_SWINGS, compassPoint, describeSwing, headingOf, needleSwing, signedDiff, smoothHeading, trackSwings, wrap360 } from "./compass";

describe("the compass", () => {
  it("wraps angles and takes differences the short way round", () => {
    expect(wrap360(-10)).toBe(350);
    expect(wrap360(370)).toBe(10);
    expect(signedDiff(10, 350)).toBe(20);
    expect(signedDiff(350, 10)).toBe(-20);
    expect(signedDiff(180, 0)).toBe(180);
  });

  it("smooths a heading across north without swinging through south", () => {
    let sm = smoothHeading(null, 358);
    for (let i = 0; i < 50; i++) sm = smoothHeading(sm, 4, 0.2);
    expect(headingOf(sm)).toBeCloseTo(4, 3);
    const half = smoothHeading(smoothHeading(null, 350), 10, 0.5);
    expect(signedDiff(headingOf(half), 0)).toBeCloseTo(0, 6);
  });

  it("gives the needle's swing from zero, clockwise positive, and keeps the largest each way", () => {
    // The phone's top was 90° east of north at zero; the field turns so the heading reads 70°: the needle turned clockwise.
    expect(needleSwing(70, 90)).toBe(20);
    expect(needleSwing(110, 90)).toBe(-20);
    expect(needleSwing(5, 355)).toBe(-10);
    let s = NO_SWINGS;
    for (const w of [5, 22, 10, -8, -31, 0]) s = trackSwings(s, w);
    expect(s).toEqual({ clockwise: 22, anticlockwise: 31 });
  });

  it("names the nearest compass point and words the swing", () => {
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(44)).toBe("NE");
    expect(compassPoint(350)).toBe("N");
    expect(compassPoint(200)).toBe("S");
    expect(compassPoint(260)).toBe("W");
    expect(describeSwing(23.4)).toBe("23° clockwise");
    expect(describeSwing(-7.6)).toBe("8° anticlockwise");
    expect(describeSwing(0.3)).toBe("0°");
  });
});
