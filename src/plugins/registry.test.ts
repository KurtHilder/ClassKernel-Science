import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLUGINS, TOOL_GROUPS, pluginById, webToolGroups, webTools } from "./registry";

describe("plugin catalogue", () => {
  it("gives every plugin a unique, stable-looking id and the text the UI needs", () => {
    const ids = PLUGINS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PLUGINS) {
      // Ids are the tools' addresses (…/#/galvanic-cell), so keep them to a plain slug.
      expect(p.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.tagline.length).toBeGreaterThan(0);
      expect(p.description.length).toBeGreaterThan(0);
      expect(p.icon.length).toBeGreaterThan(0);
      expect(pluginById(p.id)).toBe(p);
    }
  });

  it("keeps the line under each tool's name and each group's heading to a short plain phrase, with no full stop", () => {
    // Short enough for one line on a 1366 px laptop (e2e/tools-site.e2e.ts checks that on the page itself).
    for (const line of [...PLUGINS.map((p) => p.tagline), ...TOOL_GROUPS.map((g) => g.blurb)]) {
      expect(line.length, line).toBeLessThanOrEqual(36);
      expect(line, line).not.toMatch(/[.;]$/);
    }
  });

  it("puts every tool on the site", () => {
    expect(webTools()).toEqual(PLUGINS);
    expect(PLUGINS.length).toBe(36);
  });

  it("files every tool under a group, keeps each group's tools together, and leaves no group empty on the website", () => {
    const groups = TOOL_GROUPS.map((g) => g.id);
    expect(new Set(groups).size).toBe(groups.length);
    for (const p of PLUGINS) expect(groups).toContain(p.group);
    // The catalogue runs group by group, in TOOL_GROUPS order, so every list of tools reads the same way.
    const runs = PLUGINS.map((p) => p.group).filter((g, i, all) => i === 0 || all[i - 1] !== g);
    expect(runs).toEqual(groups);
    const web = webToolGroups();
    expect(web.map((g) => g.id)).toEqual(groups);
    expect(web.flatMap((g) => g.tools)).toEqual(webTools());
    expect(web.find((g) => g.id === "classroom")?.tools.map((t) => t.id)).toContain("noise-meter");
    expect(web.find((g) => g.id === "assessment")?.tools.map((t) => t.id)).toEqual(["graph-paper", "plot-data", "kinematic-graphs", "free-body-diagrams", "energy-profiles", "question-variants"]);
    expect(web.find((g) => g.id === "sensors")?.tools.map((t) => t.id)).toEqual(["tilt-meter", "motion-sensor", "magnetic-compass", "pitch-meter"]);
  });
});

describe("source file names", () => {
  it("never lets two files in a folder differ only in case", () => {
    // Development happens on Linux, where GraphPaper.tsx and graphPaper.ts are
    // two files; the release is built on Windows, where they are one, and the
    // build fails with a casing collision. Catch it here instead of in CI.
    const clashes: string[] = [];
    const walk = (dir: string) => {
      // Modules are keyed without their extension, because that is what an
      // import resolves: "./GraphPaper" can land on graphPaper.ts.
      const modules = new Map<string, string>();
      const folders = new Map<string, string>();
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const [names, key] = entry.isDirectory()
          ? [folders, entry.name.toLowerCase()]
          : [modules, entry.name.toLowerCase().replace(/\.tsx?$/, "")];
        const first = names.get(key);
        if (first) clashes.push(`${dir}: ${first} vs ${entry.name}`);
        else names.set(key, entry.name);
        if (entry.isDirectory()) walk(join(dir, entry.name));
      }
    };
    walk("src");
    expect(clashes).toEqual([]);
  });
});

describe("plugin views", () => {
  it("loads a component for every plugin in the catalogue", async () => {
    for (const p of PLUGINS) {
      const View = await p.load();
      // React components are functions here; a module namespace or a stray
      // default export would break the lazy() in PluginView.
      expect(typeof View).toBe("function");
    }
    // Every tool's code at once takes 3 to 4 s, and longer on a busy computer: Vitest's own limit is 5 s.
  }, 30_000);
});
