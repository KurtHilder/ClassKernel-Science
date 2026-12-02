import { describe, expect, it } from "vitest";
import { formatDuration } from "./stats";

describe("formatDuration", () => {
  it("formats seconds as m:ss and hours as h:mm:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(270)).toBe("4:30");
    expect(formatDuration(3661)).toBe("1:01:01");
  });

  it("never goes below zero, and rounds to the second", () => {
    expect(formatDuration(-5)).toBe("0:00");
    expect(formatDuration(59.6)).toBe("1:00");
  });
});
