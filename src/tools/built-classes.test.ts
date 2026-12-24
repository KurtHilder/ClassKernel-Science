import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILT_CLASSES } from "./built-classes";

const SRC = new URL("../", import.meta.url);

/** The first part of every class name put together in this code: "tm-" from className={`teacher-mode tm-${layout}`}. */
function builtClasses(code: string): string[] {
  return code
    .split("\n")
    .filter((line) => /class/i.test(line))
    .flatMap((line) => Array.from(line.replace(/\b(id|key|htmlFor|aria-\w+)=\{`[^`]*`\}/g, "").matchAll(/([A-Za-z][\w-]*-)\$\{/g), (found) => found[1]));
}

describe("class names the code puts together", () => {
  it("are found in a line of code, and an id or a key isn't one", () => {
    expect(builtClasses("<div className={`teacher-mode tm-${layout}`} role=\"dialog\">")).toEqual(["tm-"]);
    expect(builtClasses("<select id={`gc-tm-${side}`} className=\"sim-select\">")).toEqual([]);
  });

  it("are all kept by the build, so none loses its styles", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."));
    const built = new Set(files.flatMap((name) => builtClasses(readFileSync(new URL(name.replaceAll("\\", "/"), SRC), "utf8"))));
    expect(built.size).toBeGreaterThan(5);
    for (const part of built) expect(BUILT_CLASSES.some((kept) => kept.test(`${part}x`)), `${part} in src/tools/built-classes.ts`).toBe(true);
  });
});
