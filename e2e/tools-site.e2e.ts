import { Page, expect, test as base } from "@playwright/test";
import { ALL_TOOLS } from "./fixtures";

// The site: the tools grouped on the front page, each at an address of its
// own, in St Benedict's navy and gold.

const SITE = "/";
const WEB_TOOLS = ALL_TOOLS;

/** Fails a test if anything reaches the browser console as an error. */
const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await use(page);
    expect(errors, "errors in the browser console").toEqual([]);
  },
});

const title = (page: Page) => page.locator(".top-bar-title");
const hash = (page: Page) => page.evaluate(() => location.hash);
const tools = (page: Page) => page.locator(".site-tool");

test("lists every tool, under the site's name", async ({ page }) => {
  await page.goto(SITE);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await expect(tools(page).filter({ hasText: "dashboards" })).toHaveCount(0);
  await expect(tools(page).filter({ hasText: "Parent reports" })).toHaveCount(0);
  await expect(page).toHaveTitle("ClassKernel Science");
  await expect(title(page)).toHaveText("ClassKernel Science");
});

test("the front page groups the tools: Classroom, Assessment tools, Physics, Chemistry", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Classroom", "Assessment tools", "Physics", "Chemistry"]);
  const group = (name: string) => page.getByRole("region", { name }).locator(".site-tool-name");
  await expect(group("Classroom")).toHaveText(["Test timer", "Clock", "Stopwatch", "Class noise meter"]);
  await expect(group("Assessment tools")).toHaveText(["Graph paper generator", "Practical graph plotter", "Motion graph builder"]);
  await expect(group("Physics")).toContainText(["Block on a slope", "Collisions and impulse", "Generator", "Circuit builder"]);
  await expect(group("Chemistry")).toContainText(["Chemistry reference", "Reaction rates", "Titration simulator", "Galvanic cell animator"]);
  // Every tool is in view at once on a classroom screen.
  for (const row of await tools(page).all()) await expect(row).toBeInViewport();
});

test("the site is in St Benedict's navy and gold", async ({ page }) => {
  await page.goto(SITE);
  expect(await page.evaluate(() => document.documentElement.dataset.palette)).toBe("navy");
  await expect(page.locator(".site-bar")).toHaveCSS("background-color", "rgb(50, 50, 118)");
  await expect(page.locator(".site-bar")).toHaveCSS("border-bottom-color", "rgb(209, 173, 83)");
});

test("Dark darkens the site and is remembered by this browser; Match this device follows the device", async ({ page }) => {
  await page.goto(SITE);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const colours = page.getByRole("group", { name: "Colours" });
  expect(await theme()).toBe("light");
  await colours.getByRole("button", { name: "Dark" }).click();
  expect(await theme()).toBe("dark");
  await page.reload();
  expect(await theme()).toBe("dark");

  await page.emulateMedia({ colorScheme: "light" });
  await colours.getByRole("button", { name: "Match this device" }).click();
  expect(await theme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(theme).toBe("dark");

  // Printing is always in the light colours.
  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--md-primary").trim())).toBe("#323276");
});

test("every tool opens at its own address, under its group's name, and Back returns to it", async ({ page }) => {
  await page.goto(SITE);
  const ids = await tools(page).evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tool")));
  expect([...ids].sort()).toEqual([...WEB_TOOLS].sort());
  for (const id of ids) {
    const row = page.locator(`.site-tool[data-tool="${id}"]`);
    const name = await row.locator(".site-tool-name").innerText();
    const group = await row.locator("xpath=ancestor::section").locator("h2").innerText();
    await row.click();
    await expect(title(page)).toHaveText(name);
    await expect(page.locator(".site-overline")).toHaveText(group, { ignoreCase: true });
    expect(await hash(page)).toBe(`#/${id}`);
    await expect(page.locator(".plugin-loading")).toHaveCount(0);
    await expect(page.getByText("stopped working")).toHaveCount(0);
    await page.getByRole("button", { name: "Back to all tools" }).click();
    await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
    expect(await hash(page)).toBe("");
    // Back on the front page beside the tool just closed.
    await expect(row).toBeFocused();
  }
});

test("finds a tool by its topic: Enter opens the only match, Escape shows them all again", async ({ page }) => {
  await page.goto(SITE);
  const search = page.getByRole("searchbox", { name: "Find a tool" });
  await expect(search).toBeVisible();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("Nernst");
  await expect(tools(page)).toHaveCount(1);
  await expect(tools(page)).toHaveText(/Galvanic cell animator/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Chemistry"]);
  await search.press("Escape");
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await search.fill("momentum");
  await expect(tools(page).filter({ hasText: "Collisions and impulse" })).toHaveCount(1);
  await search.fill("no such topic");
  await expect(tools(page)).toHaveCount(0);
  await expect(page.getByText("No tool matches")).toBeVisible();
  await page.getByRole("button", { name: "show all the tools" }).click();
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await search.fill("pH");
  await search.fill("titration");
  await search.press("Enter");
  await expect(title(page)).toHaveText("Titration simulator");
  expect(await hash(page)).toBe("#/titration");
});

test("a tool's address opens it directly, and Back and Forward move between the list and the tool", async ({ page }) => {
  await page.goto(`${SITE}#/galvanic-cell`);
  await expect(title(page)).toHaveText("Galvanic cell animator");
  await expect(page).toHaveTitle("Galvanic cell animator — ClassKernel Science");
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(title(page)).toHaveText("ClassKernel Science");
  await page.goBack();
  await expect(title(page)).toHaveText("Galvanic cell animator");
  await page.goForward();
  await expect(title(page)).toHaveText("ClassKernel Science");
});

test("arriving by a tool's address adds nothing to the history: Back leaves the site", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto(`${SITE}#/clock`);
  await expect(title(page)).toHaveText("Clock");
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("an address that names no tool, or one of ClassKernel's class-record tools, shows the list", async ({ page }) => {
  await page.goto(`${SITE}#/class-dashboards`);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await page.goto(`${SITE}#/no-such-tool`);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
});

test("the test timer's presets are remembered by the browser", async ({ page }) => {
  await page.goto(`${SITE}#/test-timer`);
  await page.getByRole("button", { name: "Save current settings" }).click();
  await page.locator(".modal input").fill("Physics P1");
  await page.locator(".modal button.primary").click();
  await expect(page.locator("main select option", { hasText: "Physics P1" })).toHaveCount(1);
  await page.reload();
  await expect(title(page)).toHaveText("Test timer");
  await expect(page.locator("main select option", { hasText: "Physics P1" })).toHaveCount(1);
});

test("a running timer follows to the list as a pop-up that opens the timer again", async ({ page }) => {
  await page.goto(`${SITE}#/test-timer`);
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(page.locator(".timer-mini")).toBeVisible();
  await page.locator(".timer-mini").getByRole("button", { name: "Open the test timer" }).click();
  await expect(title(page)).toHaveText("Test timer");
  expect(await hash(page)).toBe("#/test-timer");
});
