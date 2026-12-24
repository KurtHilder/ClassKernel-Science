import { readFile } from "node:fs/promises";
import { Page } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// The shape, sharpness and size of the pictures: circles stay round, a preview has as many pixels as the screen can
// show, and a picture follows the window.

/** How much wider the picture looks than it was drawn, in per cent, and how many of the screen's pixels it fills. */
function looks(page: Page, canvas: string) {
  return page.locator(canvas).evaluate((el: HTMLCanvasElement) => {
    const [w, h] = [el.clientWidth, el.clientHeight];
    return { stretch: Math.abs(w / h / (el.width / el.height) - 1) * 100, sharp: el.width / (w * window.devicePixelRatio), wide: w };
  });
}

for (const name of ["Galvanic Cells", "Electrolytic Cells"])
  test(`${name}: the picture keeps its shape on every screen`, async ({ page }) => {
    await openTool(page, name);
    for (const [width, height] of [[1366, 768], [1920, 1080], [820, 1180], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => (await looks(page, ".gc-canvas")).stretch, `stretched, in per cent, at ${width} × ${height}`).toBeLessThan(0.6);
    }
  });

test.describe("on a sharp screen", () => {
  test.use({ deviceScaleFactor: 2 });

  for (const [name, canvas] of [["Graph Paper", ".gp-canvas"], ["Free-Body Diagrams", ".fb-canvas"], ["Energy Profiles", ".ep-canvas"]])
    test(`${name}: the preview is as sharp as the screen, and the saved picture stays as it was`, async ({ page }) => {
      await openTool(page, name);
      const sharp = () => expect.poll(async () => (await looks(page, canvas)).sharp, "the screen's pixels that the preview fills").toBeGreaterThan(0.99);
      await sharp();
      const { wide, stretch } = await looks(page, canvas);
      expect(stretch).toBeLessThan(0.6);
      const save = async () => {
        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: "Save PNG…" }).click();
        return readFile(await (await download).path());
      };
      const png = await save();
      // As wide as its millimetres at 300 dpi, whatever the screen: never the preview's pixels.
      const pixels = await page.locator(canvas).evaluate((el: HTMLCanvasElement) => parseFloat(el.style.maxWidth.split(",")[1]) - 2);
      expect(png.readUInt32BE(16)).toBe(pixels);
      await sharp();
      expect((await looks(page, canvas)).wide).toBe(wide);
      await page.setViewportSize({ width: 1800, height: 1000 });
      await sharp();
    });
});

test("Pitch Meter: the graph follows the window while the meter is stopped", async ({ page }) => {
  await openTool(page, "Pitch Meter");
  for (const width of [560, 420, 580, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.locator(".plugin-body canvas").first().evaluate((el) => Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width)), `the graph's width at ${width}`)
      .toBeLessThan(1);
  }
});

for (const name of ["Circuits", "Electrolytic Cells", "Wave Machine"])
  test(`${name}: dragging the window's edge gives no errors, and the picture follows`, async ({ page }) => {
    await openTool(page, name);
    await page.evaluate(() => {
      const seen: string[] = [];
      window.addEventListener("error", (e) => seen.push(e.message));
      Object.assign(window, { seen });
    });
    const canvas = page.locator(".plugin-body canvas").first();
    const before = await canvas.evaluate((el) => el.clientWidth);
    for (let width = 1280; width >= 1000; width -= 20) await page.setViewportSize({ width, height: 720 - (1280 - width) / 4 });
    await expect.poll(() => canvas.evaluate((el) => el.clientWidth)).toBeLessThan(before);
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
  });

test("pH Curves: the tap keeps its rate when the computer is slow", async ({ page }) => {
  await page.clock.install();
  await openTool(page, "pH Curves");
  await page.getByRole("button", { name: "Open tap" }).click();
  // Ticks that come 200 ms apart instead of 50.
  for (let i = 0; i < 25; i++) await page.clock.fastForward(200);
  await page.getByRole("button", { name: "Close tap" }).click();
  const added = await page.evaluate(() => (JSON.parse(sessionStorage.getItem("classkernel.kept.ph-curves.titration") ?? "{}") as { added?: number }).added);
  expect(added).toBeGreaterThan(4.7); // 1 cm³ a second for 5 s
  expect(added).toBeLessThan(5.6);
});
