import { describe, expect, it } from "vitest";
import { PLUGINS, webTools } from "../plugins/registry";
import { RENAMED_TOOLS, parsePresets, toolFromHash, toolHash } from "./routing";

describe("the site", () => {
  it("shows every tool, and none of them needs a class's records", () => {
    const ids = webTools().map((t) => t.id);
    expect(PLUGINS.some((p) => p.needsClassData)).toBe(false);
    expect(ids).toHaveLength(PLUGINS.length);
    expect(ids).not.toContain("class-dashboards");
    expect(ids).not.toContain("parent-reports");
    expect(ids).toContain("galvanic-cells");
  });

  it("reads a tool from the address and writes it back", () => {
    const tools = webTools();
    expect(toolFromHash("#/galvanic-cells", tools)).toBe("galvanic-cells");
    expect(toolFromHash("#galvanic-cell", tools)).toBe("galvanic-cells");
    expect(toolFromHash(toolHash("clock"), tools)).toBe("clock");
    expect(toolHash(null)).toBe("");
  });

  it("opens a renamed tool from its old address (a bookmark or link from before the renaming)", () => {
    const tools = webTools();
    const ids = tools.map((t) => t.id);
    expect(toolFromHash("#/circuit-builder", tools)).toBe("circuits");
    expect(toolFromHash("#titration", tools)).toBe("ph-curves");
    for (const [old, now] of RENAMED_TOOLS) {
      // Each old address leads to a tool that exists, and no tool has an old address as its own.
      expect(ids, now).toContain(now);
      expect(ids, old).not.toContain(old);
      expect(toolFromHash(`#/${old}`, tools)).toBe(now);
    }
    expect(toolFromHash("#/constructor", tools)).toBeNull();
  });

  it("shows the list for an empty, unknown or desktop-only address", () => {
    const tools = webTools();
    expect(toolFromHash("", tools)).toBeNull();
    expect(toolFromHash("#/no-such-tool", tools)).toBeNull();
    expect(toolFromHash("#/class-dashboards", tools)).toBeNull();
  });

  it("keeps only well-formed timer presets", () => {
    const good = { name: "Test", readingMinutes: 10, writingMinutes: 60, display: "circle", chime: true };
    expect(parsePresets(JSON.stringify([good, { name: "Broken" }, null]))).toEqual([good]);
    expect(parsePresets(null)).toBeNull();
    expect(parsePresets("not json")).toBeNull();
    expect(parsePresets('{"name":"x"}')).toBeNull();
  });
});
