import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillServiceWorker, precacheList } from "./precache";

const file = (name: string, content = name) => ({ name, content });

describe("the offline cache", () => {
  it("takes every file of the build, sorted, but not the service worker or source maps", () => {
    const { files } = precacheList([file("index.html"), file("sw.js"), file("assets/b.js"), file("assets/a.js.map"), file("icons/icon-192.png"), file(".nojekyll")]);
    expect(files).toEqual(["assets/b.js", "icons/icon-192.png", "index.html"]);
  });

  it("takes each font once: the .woff2, not the older .woff", () => {
    expect(precacheList([file("assets/roboto.woff"), file("assets/roboto.woff2")]).files).toEqual(["assets/roboto.woff2"]);
  });

  it("gets a new version when any file changes, and keeps it when nothing does", () => {
    const one = precacheList([file("index.html", "a"), file("assets/x.js", "1")]).version;
    expect(precacheList([file("assets/x.js", "1"), file("index.html", "a")]).version).toBe(one);
    expect(precacheList([file("index.html", "a"), file("assets/x.js", "2")]).version).not.toBe(one);
    expect(precacheList([file("index.html", "a"), file("assets/y.js", "1")]).version).not.toBe(one);
  });

  it("fills the real service worker's placeholders, and refuses a template without them", () => {
    const template = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
    const filled = fillServiceWorker(template, "abc123", ["index.html", "assets/a.js"]);
    expect(filled).toContain('const VERSION = "abc123";');
    expect(filled).toContain('const FILES = ["index.html","assets/a.js"];');
    expect(filled).not.toMatch(/__VERSION__|__FILES__/);
    expect(() => fillServiceWorker("const VERSION = 1;", "x", [])).toThrow();
  });
});
