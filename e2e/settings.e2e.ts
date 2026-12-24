import { Page } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// The settings that a tool remembers on this computer (src/lib/saved.ts): written once after a slider is dragged, there
// again after a reload, and never able to stop a tool from opening.

/** Counts the times each setting is written. */
const countWrites = (page: Page) =>
  page.evaluate(() => {
    const writes: string[] = [];
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (this === localStorage) writes.push(key);
      real.call(this, key, value);
    };
    Object.assign(window, { writes });
  });
const writes = (page: Page) => page.evaluate(() => (window as unknown as { writes: string[] }).writes);

for (const [name, slider, key] of [
  ["Trampoline", "How high the child bounces", "classkernel.trampoline.params"],
  ["Inclined Plane", "Angle θ", "classkernel.slope.params"],
])
  test(`${name}: dragging a slider saves the settings once, and a reload keeps the last value`, async ({ page }) => {
    await openTool(page, name);
    await countWrites(page);
    const range = page.locator(`input[type=range][aria-label^="${slider}"]`).first();
    const box = (await range.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.2, y);
    await page.mouse.down();
    for (let i = 0; i < 40; i++) await page.mouse.move(box.x + box.width * (0.2 + i / 80), y);
    await page.mouse.up();
    const value = await range.inputValue();
    await expect.poll(() => writes(page)).toEqual([key]);
    // Another change, and the page reloaded before the 0,3 s are over.
    await range.press("ArrowRight");
    const next = await range.inputValue();
    expect(next).not.toBe(value);
    await page.reload();
    await expect(range).toHaveValue(next);
  });

test("damaged settings: Trampoline, AC Generator and Clock open with their own", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("classkernel.trampoline.params", '{"bounceHeight":-5}');
    localStorage.setItem("classkernel.generator.params", '{"speed":-1,"turns":"many","start":"sideways"}');
    localStorage.setItem("classkernel.clock", '{"zone":"Africa/Nowhere","face":7}');
  });
  await page.reload();
  await openTool(page, "Trampoline");
  await expect(page.locator('input[type=range][aria-label^="How high the child bounces"]').first()).toHaveValue("1.2");
  await openTool(page, "AC Generator");
  await expect(page.locator(".plugin-body")).toContainText("Speed");
  await expect(page.locator(".plugin-body")).not.toContainText("NaN");
  await openTool(page, "Clock");
  await expect(page.locator(".analog-clock")).toBeVisible();
});
