import { Page } from "@playwright/test";
import { ALL_TOOLS, expect, openTool, test } from "./fixtures";

// Browsers that lack something the tools ask for: an iPhone's can't fill the screen with a page (src/lib/fullscreen.ts),
// and Safari before version 16, as on an older iPad, can't draw rounded corners (src/lib/roundRect.ts). Chromium stands
// in for them, with the same commands taken away before the page loads.

const fullscreen = (page: Page) => page.getByRole("button", { name: "Fullscreen" });
/** The part of the page that fills the screen now: its class, or nothing. */
const filled = (page: Page) => page.evaluate(() => document.fullscreenElement?.className ?? "");

/** The three tools with a Fullscreen button, and how to get to it. */
const TOOLS: Array<{ name: string; part: string; open?: (page: Page) => Promise<void> }> = [
  { name: "Stopwatch", part: "stopwatch-plugin" },
  { name: "Test Timer", part: "timer-run", open: (page) => page.getByRole("button", { name: "Start", exact: true }).click() },
  { name: "Clock", part: "clock-plugin" },
];

test("Fullscreen fills the screen, and brings the page back", async ({ page }) => {
  for (const { name, part, open } of TOOLS) {
    await openTool(page, name);
    await open?.(page);
    await fullscreen(page).click();
    await expect.poll(() => filled(page), name).toContain(part);
    // The clock shows nothing but itself then: there it takes Esc.
    if (name === "Clock") await expect(fullscreen(page)).toHaveCount(0);
    else {
      await fullscreen(page).click();
      await expect.poll(() => filled(page), name).toBe("");
    }
  }
});

test("an iPhone, which can't fill the screen: no Fullscreen button, and Show to class still works", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["fullscreenEnabled", "fullscreenElement", "exitFullscreen"]) Reflect.deleteProperty(Document.prototype, name);
    Reflect.deleteProperty(Element.prototype, "requestFullscreen");
  });
  await page.reload();
  for (const { name, open } of TOOLS) {
    await openTool(page, name);
    await open?.(page);
    await expect(page.locator(".plugin-body > *").first()).toBeVisible();
    await expect(fullscreen(page), name).toHaveCount(0);
  }
  await openTool(page, "Inclined Plane");
  await page.getByRole("button", { name: "Show to class" }).click();
  await expect(page.locator(".teacher-mode")).toBeVisible();
  await page.getByRole("button", { name: "Close teacher mode" }).click();
  await expect(page.locator(".teacher-mode")).toHaveCount(0);
});

test("a browser that refuses to fill the screen: the page stays as it is, without an error", async ({ page }) => {
  await page.evaluate(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("Permissions check failed"));
  });
  await openTool(page, "Clock");
  await fullscreen(page).click();
  await expect(fullscreen(page)).toBeVisible();
  expect(await filled(page)).toBe("");
});

test("a browser that can't draw rounded corners: it draws them all the same, and every tool's pictures", async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(CanvasRenderingContext2D.prototype, "roundRect"));
  await page.reload();
  // A box with rounded corners: ink in the middle and along the edges, none in the corners.
  const ink = await page.evaluate(() => {
    const pen = document.createElement("canvas").getContext("2d")!;
    pen.beginPath();
    pen.roundRect(10, 10, 80, 40, 12);
    pen.fill();
    const inked = (x: number, y: number) => pen.getImageData(x, y, 1, 1).data[3] > 127;
    return { edges: [inked(50, 30), inked(11, 30), inked(88, 30), inked(50, 11), inked(50, 48)], corners: [inked(11, 11), inked(88, 11), inked(11, 48), inked(88, 48)] };
  });
  expect(ink).toEqual({ edges: [true, true, true, true, true], corners: [false, false, false, false] });
  // A simulation that stops half-way through its picture reports an error, which fails the test (fixtures.ts).
  for (const id of ALL_TOOLS) {
    await page.goto(`./#/${id}`);
    await expect(page.locator(".plugin-loading")).toHaveCount(0);
    await expect(page.locator(".plugin-body > *").first()).toBeVisible();
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
  }
});
