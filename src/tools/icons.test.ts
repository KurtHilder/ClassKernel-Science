import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../public/${path}`, import.meta.url), "utf8");

describe("the app's icons", () => {
  it("draws the header's logo from the favicon's prism (rerun scripts/icons/make-icons.mjs after changing it)", () => {
    const prism = read("favicon.svg").match(/<g id="prism">([\s\S]*?)<\/g>/)?.[1];
    expect(prism).toBeTruthy();
    expect(read("icons/prism.svg")).toBe(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${prism}</svg>\n`);
  });
});
