import { ALL_TOOLS, expect, home, openTool, test } from "./fixtures";

// A few key tests in WebKit, the engine of Safari and of every browser on an iPhone or iPad, with an iPhone's screen
// and touch ("safari" in playwright.config.ts). All the other tests use Chromium.

/** Chromium's pretend microphone has no match in WebKit, so the two tools that listen are left out. */
const LISTENS = ["noise-meter", "pitch-meter"];

test("every tool opens and draws, and fits the screen", async ({ page }) => {
  for (const id of ALL_TOOLS.filter((tool) => !LISTENS.includes(tool))) {
    await page.goto(`./#/${id}`);
    await expect(page.locator(".plugin-loading")).toHaveCount(0);
    await expect(page.locator(".plugin-body > *").first(), id).toBeVisible();
    // Two frames: a picture is drawn on the first. One that fails reports an error, which fails the test (fixtures.ts).
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    await expect(page.getByText("stopped working"), id).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0);
  }
});

test("the front page: a search finds a tool, and Dark is remembered", async ({ page }) => {
  await page.getByRole("searchbox").fill("titration");
  await expect(page.locator(".site-tool")).toHaveCount(1);
  await page.locator(".site-tool").tap();
  await expect(page.locator(".top-bar-title")).toHaveText("pH Curves");
  await home(page);
  await page.getByRole("button", { name: "Dark", exact: true }).tap();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("a simulation: a number with a decimal comma, a run, Show to class, and its settings after a reload", async ({ page }) => {
  await openTool(page, "Inclined Plane");
  const mass = page.getByLabel("Mass of the block in kg");
  await mass.fill("2,5");
  await mass.blur();
  await expect(mass).toHaveValue("2,5");
  await page.getByRole("button", { name: "Run", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Run again" })).toBeVisible();
  await page.getByRole("button", { name: "Show to class" }).tap();
  await expect(page.locator(".teacher-mode")).toBeVisible();
  await page.getByRole("button", { name: "Close teacher mode" }).tap();
  await page.reload();
  await expect(mass).toHaveValue("2,5");
});

test("a figure for a test is saved as a picture", async ({ page }) => {
  await openTool(page, "Graph Paper");
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: /Save/ }).first().tap();
  expect((await saved).suggestedFilename()).toMatch(/\.png$/);
});
