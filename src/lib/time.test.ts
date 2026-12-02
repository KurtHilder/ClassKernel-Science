import { describe, expect, it } from "vitest";
import { currentTimeZone, deviceTimeZone, isValidTimeZone, listTimeZones } from "./time";

describe("time zones", () => {
  it("knows a real zone from a made-up or blank one", () => {
    expect(isValidTimeZone("Africa/Johannesburg")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("follows the device's own zone", () => {
    expect(currentTimeZone()).toBe(deviceTimeZone());
    expect(isValidTimeZone(currentTimeZone())).toBe(true);
  });

  it("offers a sorted zone list that includes UTC and the device zone", () => {
    const zones = listTimeZones();
    expect(zones).toContain("UTC");
    expect(zones).toContain(deviceTimeZone());
    expect(zones).toEqual([...zones].sort());
    expect(new Set(zones).size).toBe(zones.length);
  });
});
