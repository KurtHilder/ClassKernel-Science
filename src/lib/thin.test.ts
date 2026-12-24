import { describe, expect, it } from "vitest";
import { thin } from "./thin";

const readings = (n: number, every = 0.25) => Array.from({ length: n }, (_, i): [number, number] => [i * every, i]);

describe("fewer readings for a long run's graph", () => {
  it("leaves 2 000 readings alone, and makes 1 001 of 2 001, the first and last among them", () => {
    const few = readings(2000);
    expect(thin(few)).toBe(few);
    const fewer = thin(readings(2001));
    expect(fewer).toHaveLength(1001);
    expect(fewer[0]).toEqual([0, 0]);
    expect(fewer[1000]).toEqual([500, 2000]);
  });

  it("keeps a run of an hour spread evenly from start to end, and the first seconds whole", () => {
    let kept: Array<[number, number]> = [];
    for (const reading of readings(3600 * 4 + 1)) {
      kept = thin([...kept, reading], 5);
      expect(kept.length).toBeLessThanOrEqual(2000);
    }
    expect(kept.slice(0, 21)).toEqual(readings(21));
    expect(kept[kept.length - 1][0]).toBe(3600);
    // No part of the curve is left with long straight stretches: two readings lie at most a few pixels apart.
    const gaps = kept.slice(1).map(([t], i) => t - kept[i][0]);
    expect(Math.max(...gaps)).toBeLessThan(3600 / 300);
  });
});
