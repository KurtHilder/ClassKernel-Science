import { describe, expect, it } from "vitest";
import { G, Sample, acceleration, apparentWeight, directionWord, fileNameFor, isFreeFall, liveWindow, rawValue, restCaption, runStats, toCsv, trimRun, zeroFrom } from "./motion";

describe("the motion sensor", () => {
  it("reads the size of g + a in a lift, whichever way the phone lies", () => {
    const flat = { t: 0, withGravity: { x: 0, y: 0, z: 11 }, linear: { x: 0, y: 0, z: 1.2 } };
    const onEdge = { t: 0, withGravity: { x: 11, y: 0, z: 0 }, linear: null };
    expect(rawValue(flat, "lift")).toBe(11);
    expect(rawValue(onEdge, "lift")).toBe(11);
    expect(rawValue({ t: 0, withGravity: null, linear: null }, "lift")).toBeNull();
  });

  it("reads along the phone's length, without gravity where the phone can take it out", () => {
    expect(rawValue({ t: 0, withGravity: { x: 0, y: 3, z: 9.8 }, linear: { x: 0, y: 2.5, z: 0 } }, "along")).toBe(2.5);
    expect(rawValue({ t: 0, withGravity: { x: 0, y: 0.4, z: 9.8 }, linear: null }, "along")).toBe(0.4);
  });

  it("zeroes on the first half second, and gives the acceleration from it", () => {
    const values = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((t, i) => ({ t, v: i < 6 ? 9.78 : 11 }));
    expect(zeroFrom(values)).toBeCloseTo(9.78, 9);
    expect(zeroFrom(values.slice(0, 2))).toBeNull();
    expect(acceleration(11, 9.78, "lift")).toBeCloseTo(1.22, 9);
    expect(acceleration(9.0, 9.78, "lift")).toBeCloseTo(-0.78, 9);
    expect(acceleration(2, 0.5, "along", true)).toBeCloseTo(-1.5, 9);
  });

  it("works out the apparent weight, m(g + a), and spots free fall", () => {
    expect(apparentWeight(60, 0)).toBeCloseTo(60 * G, 9);
    expect(apparentWeight(60, 1.2)).toBeCloseTo(660, 9);
    expect(apparentWeight(60, -2)).toBeCloseTo(468, 9);
    expect(apparentWeight(60, -12)).toBe(0);
    expect(isFreeFall(0.4)).toBe(true);
    expect(isFreeFall(9.8)).toBe(false);
    expect(directionWord(1, "lift")).toBe("upwards");
    expect(directionWord(-1, "lift")).toBe("downwards");
    expect(directionWord(0.05, "lift")).toBe("steady");
  });

  const run: Sample[] = Array.from({ length: 4001 }, (_, i) => ({ t: i * 0.02, a: Math.sin(i / 50) }));

  it("keeps the last minute of a run, and the last ten seconds for the live graph", () => {
    const kept = trimRun(run);
    expect(kept[kept.length - 1].t).toBeCloseTo(80, 9);
    expect(kept[0].t).toBeCloseTo(20, 6);
    const live = liveWindow(run);
    expect(live[0].t).toBeCloseTo(70, 6);
    expect(trimRun([])).toEqual([]);
  });

  it("finds the run's largest and smallest acceleration and its reading rate", () => {
    const s = runStats(run.slice(0, 501));
    expect(s?.duration).toBeCloseTo(10, 9);
    expect(s?.rate).toBeCloseTo(50, 6);
    expect(s?.max.a).toBeCloseTo(1, 3);
    expect(s?.min.a).toBeCloseTo(-1, 3);
    expect(runStats([])).toBeNull();
  });

  it("writes a CSV with semicolons and decimal commas, with the apparent weight in a lift", () => {
    const csv = toCsv([{ t: 0, a: 0 }, { t: 0.0167, a: 1.2346 }], "lift", 60).split("\r\n");
    expect(csv[0]).toBe("t (s);a, upwards positive (m·s⁻²);apparent weight of 60 kg (N)");
    expect(csv[1]).toBe("0,000;0,000;588,0");
    expect(csv[2]).toBe("0,017;1,235;662,1");
    expect(toCsv([{ t: 1, a: -0.5 }], "along", 60).split("\r\n")[1]).toBe("1,000;-0,500");
    // A big apparent weight: no thousands space inside a CSV cell.
    expect(toCsv([{ t: 0, a: 0 }], "lift", 150).split("\r\n")[1]).toBe("0,000;0,000;1470,0");
    expect(fileNameFor("lift", "csv")).toBe("motion-sensor-up-and-down.csv");
    expect(fileNameFor("along", "png")).toBe("motion-sensor-along.png");
  });

  it("shows the mass as it was typed, on the screen and in the CSV's heading", () => {
    expect(restCaption(60.4)).toBe("A person of 60,4 kg; at rest, mg = 592 N.");
    expect(restCaption(60)).toBe("A person of 60 kg; at rest, mg = 588 N.");
    expect(toCsv([{ t: 0, a: 0 }], "lift", 60.4).split("\r\n")[0]).toBe("t (s);a, upwards positive (m·s⁻²);apparent weight of 60,4 kg (N)");
  });
});
