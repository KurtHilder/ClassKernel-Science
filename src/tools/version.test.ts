import { describe, expect, it } from "vitest";
import { readVersion, versionMark } from "./version";

const COMMIT = "29d9f71c0ffee00000000000000000000000beef";

describe("which version of the site this is", () => {
  it("is the pull request that was merged, however it was merged", () => {
    expect(versionMark(COMMIT, "2026-12-22", "Merge pull request #32 from KurtHilder/claude/some-branch")).toBe("#32 2026-12-22");
    expect(versionMark(COMMIT, "2026-12-22", "Inclined Plane: the slope goes up to 90° (#32)")).toBe("#32 2026-12-22");
    expect(readVersion("#32 2026-12-22")).toEqual({
      name: "PR #32",
      url: "https://github.com/KurtHilder/ClassKernel-Science/pull/32",
      day: "22 Dec 2026",
    });
  });

  it("is the commit when it didn't come from a pull request, even one that mentions another", () => {
    expect(versionMark(COMMIT, "2026-01-05", "Undo #32 (it was too slow)")).toBe("29d9f71 2026-01-05");
    expect(readVersion("29d9f71 2026-01-05")).toEqual({
      name: "29d9f71",
      url: "https://github.com/KurtHilder/ClassKernel-Science/commit/29d9f71",
      day: "5 Jan 2026",
    });
  });

  it("is left out when the page doesn't say", () => {
    expect(readVersion(undefined)).toBeNull();
    expect(readVersion("")).toBeNull();
    expect(readVersion("#32")).toBeNull();
  });
});
