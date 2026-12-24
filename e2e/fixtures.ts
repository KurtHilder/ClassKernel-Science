import { Page, expect, test as base } from "@playwright/test";

/**
 * Every test opens the site fresh on its front page, and fails if anything
 * reaches the browser console as an error, even when its own checks pass.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto("./");
    await expect(page.locator(".site-tool").first()).toBeVisible();
    await use(page);
    expect(errors, "errors in the browser console").toEqual([]);
  },
});

export { expect };

/** From a tool, back to the front page. */
export async function home(page: Page) {
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(page.locator(".site-tool").first()).toBeVisible();
}

/**
 * Open a tool from the front page, by its exact name, so a name that also
 * appears in another tool's text never opens the wrong tool.
 */
export async function openTool(page: Page, name: string) {
  const back = page.getByRole("button", { name: "Back to all tools" });
  if (await back.count()) await home(page);
  await page.locator(".site-tool").filter({ has: page.getByText(name, { exact: true }) }).click();
  await expect(page.locator(".top-bar-title")).toHaveText(name);
}

/** Every tool, in catalogue order (the ids in src/plugins/registry.ts). */
export const ALL_TOOLS = [
  "test-timer",
  "clock",
  "stopwatch",
  "noise-meter",
  "graph-paper",
  "plot-data",
  "kinematic-graphs",
  "free-body-diagrams",
  "energy-profiles",
  "question-variants",
  "inclined-plane",
  "collisions",
  "trampoline",
  "energy-track",
  "ac-generator",
  "dc-motor",
  "faradays-law",
  "circuits",
  "photoelectric-effect",
  "fields",
  "refraction",
  "wave-machine",
  "periodic-table",
  "collision-theory",
  "chemical-equilibrium",
  "ph-curves",
  "galvanic-cells",
  "electrolytic-cells",
  "particle-model",
  "limiting-reactants",
  "gas-laws",
  "molecular-shape",
  "tilt-meter",
  "motion-sensor",
  "magnetic-compass",
  "pitch-meter",
];
