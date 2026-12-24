import { Page, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, home, openTool, test } from "./fixtures";
import { allow, askFirst, fakeTone, feel, headTo, pitchTo, stillOn, tiltTo } from "./sensorFeeds";

// The phone-sensor tools, fed made-up readings (sensorFeeds.ts): a laptop has no
// accelerometer or compass. The browser's permission is granted in playwright.config.ts.

const start = (page: Page) => page.getByRole("button", { name: "Start", exact: true }).click();
const big = (page: Page) => page.locator(".sensor-big");

test("on a laptop, a sensor tool shows a QR code of its own address, to open it on a phone", async ({ page }) => {
  await openTool(page, "Tilt Meter");
  await expect(page.locator(".sensor-tool")).toHaveClass(/is-desktop/);
  await expect(page.getByRole("heading", { name: "Open it on a phone" })).toBeVisible();
  const qr = page.getByRole("img", { name: /^QR code for / });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute("aria-label")).toMatch(/\/#\/tilt-meter$/);
  await expect(page.locator(".sensor-address")).toContainText("#/tilt-meter");
});

test("the Tilt Meter reads the ramp's angle and tan θ, keeps the largest as a trial, and zeroes on the bench", async ({ page }) => {
  await openTool(page, "Tilt Meter");
  await start(page);
  await tiltTo(page, 30);
  await expect(big(page)).toHaveText("30,0°");
  await expect(page.locator(".sensor-mid")).toHaveText("tan θ = 0,58");
  await expect(page.locator(".tm-largest")).toHaveText(/^30,0°\s+\(μₛ = 0,58\)$/);

  // Back down: the largest angle stays until it's kept.
  await tiltTo(page, 10);
  await expect(big(page)).toHaveText("10,0°");
  await page.getByRole("button", { name: "Keep this trial" }).click();
  const rows = page.locator(".tm-trials tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator("td").nth(1)).toHaveText("30,0°");
  await expect(rows.first().locator("td").nth(2)).toHaveText("0,58");
  await page.getByRole("button", { name: "Remove trial 1" }).click();
  await expect(rows).toHaveCount(0);

  await page.getByRole("button", { name: "Set zero on the bench" }).click();
  await expect(big(page)).toHaveText("0,0°");
  await expect(page.locator(".tm-zero-state")).toContainText("Zeroed");
  await page.getByRole("button", { name: "Stop" }).click();
});

test("the Motion Sensor zeroes itself, then reads a lift's acceleration and the apparent weight, and saves the run", async ({ page }) => {
  await openTool(page, "Motion Sensor");
  await start(page);
  await feel(page, 9.8);
  await expect(page.locator(".ms-reading")).toHaveText("0,00m·s⁻²");
  await feel(page, 11.8);
  await expect(page.locator(".ms-reading")).toHaveText("+2,00m·s⁻²");
  await expect(page.locator(".ms-weight")).toHaveText("Apparent weight: 708 N");

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("heading", { name: "The run" })).toBeVisible();
  await expect(page.locator(".ms-stats")).toContainText("+2,00 m·s⁻²");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save CSV…" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("motion-sensor-up-and-down.csv");
  const csv = readFileSync((await file.path())!, "utf8");
  const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
  expect(lines[0]).toBe("t (s);a, upwards positive (m·s⁻²);apparent weight of 60 kg (N)");
  // The last reading: t; a; the apparent weight, with decimal commas (the smoothing may still be settling in the third decimal).
  const last = lines[lines.length - 2].split(";").map((c) => Number(c.replace(",", ".")));
  expect(lines[lines.length - 2]).toMatch(/^\d+,\d{3};\d,\d{3};\d{3},\d$/);
  expect(last[1]).toBeCloseTo(2, 1);
  expect(last[2]).toBeCloseTo(708, -1);
});

test("the Motion Sensor's graph follows the window while the sensor is stopped", async ({ page }) => {
  await openTool(page, "Motion Sensor");
  for (const width of [560, 420, 580, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.locator(".plugin-body canvas").first().evaluate((el) => Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width)), `the graph's width at ${width}`)
      .toBeLessThan(1);
  }
});

test("the Magnetic Compass reads the heading, then how far the needle swings from zero", async ({ page }) => {
  await openTool(page, "Magnetic Compass");
  await start(page);
  await headTo(page, 10);
  await expect(page.locator(".mc-reading")).toHaveText("10°");
  await page.getByRole("button", { name: "Set zero" }).click();
  await expect(page.locator(".mc-swing-reading")).toHaveText("0°");
  // A current turns the field: the phone's heading goes up, so the needle swings anticlockwise.
  await headTo(page, 40);
  await expect(page.locator(".mc-swing-reading")).toHaveText("30° anticlockwise");
  await headTo(page, 0);
  await expect(page.locator(".mc-swing-reading")).toHaveText("10° clockwise");
  await expect(page.locator(".mc-swings b")).toHaveText(["10°", "30°"]);
  await page.getByRole("button", { name: "Stop" }).click();
});

test("a sensor tool on a laptop says so when no readings come", async ({ page }) => {
  await openTool(page, "Magnetic Compass");
  await start(page);
  await expect(page.getByRole("alert")).toContainText("No readings are coming in", { timeout: 6_000 });
});

test.describe("the Pitch Meter", () => {
  test.beforeEach(async ({ page }) => {
    await fakeTone(page);
    await page.reload();
  });

  test("reads a tone's pitch, keeps the highest and lowest, and works out the source's speed", async ({ page }) => {
    await openTool(page, "Pitch Meter");
    await start(page);
    await expect(page.locator(".pm-reading")).toHaveText(/^(999,\d|1\s000|1\s001)Hz$/);
    // It averages the last second, so it needs a second of the note first.
    await expect(async () => {
      await page.getByRole("button", { name: "Measure the source at rest" }).click();
      await expect(page.locator(".pm-line").first()).toHaveText(/^At rest: fs = (999,\d|1\s000|1\s001)\sHz$/, { timeout: 500 });
    }).toPass();

    await page.getByRole("button", { name: "Reset the highest and lowest" }).click();
    await pitchTo(page, 1030);
    await expect(page.locator(".pm-max")).toHaveText(/^1\s03[01]\sHz$/);
    await pitchTo(page, 971);
    await expect(page.locator(".pm-min")).toHaveText(/^97[01],\d\sHz$/);
    // v_s = 340 × (1 030 − 971) / (1 030 + 971) = 10,0 m·s⁻¹
    const speed = await page.locator(".pm-vs").textContent();
    expect(Number(speed!.replace(/\s*m·s⁻¹/, "").replace(",", "."))).toBeCloseTo(10, 0);

    await page.getByRole("button", { name: "Stop" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await download).suggestedFilename()).toBe("pitch-meter.png");
  });
});

// The browser asks before it switches a microphone or a sensor on, and the answer can come late:
// whatever it then gives must go off again if nobody is using it.
test.describe("nothing stays on", () => {
  test.beforeEach(async ({ page }) => {
    await askFirst(page);
    await page.reload();
  });

  for (const tool of ["Pitch Meter", "Tilt Meter", "Magnetic Compass"]) {
    test(`the ${tool}, left while the browser is asking, stays off once it's allowed`, async ({ page }) => {
      await openTool(page, tool);
      await start(page);
      await home(page);
      await allow(page, "microphone", "sensors", "screen");
      await expect.poll(() => stillOn(page)).toEqual([]);
    });
  }

  test("the Pitch Meter, stopped while the browser is asking and started again, opens one microphone and closes it", async ({ page }) => {
    await openTool(page, "Pitch Meter");
    await start(page);
    await page.getByRole("button", { name: "Stop" }).click();
    await start(page);
    await allow(page, "microphone", "screen");
    await expect.poll(() => stillOn(page)).toEqual(["microphone", "screen"]);
    await home(page);
    await expect.poll(() => stillOn(page)).toEqual([]);
  });

  test("the Tilt Meter, left before the screen is kept on, lets the screen go dark again", async ({ page }) => {
    await openTool(page, "Tilt Meter");
    await start(page);
    await allow(page, "sensors");
    await expect.poll(() => stillOn(page)).toEqual(["devicemotion"]);
    await home(page);
    await allow(page, "screen");
    await expect.poll(() => stillOn(page)).toEqual([]);
  });

  // Firefox does this when the microphone's sample rate isn't the speakers'.
  for (const [tool, problem] of [["Pitch Meter", ".sensor-problem"], ["Noise Meter", ".nm-error"]]) {
    test(`the ${tool} closes the microphone when its sound can't be read, and says so`, async ({ page }) => {
      await openTool(page, tool);
      await page.evaluate(() => {
        AudioContext.prototype.createMediaStreamSource = () => {
          throw new DOMException("different sample-rate", "NotSupportedError");
        };
      });
      await page.locator("main button.primary", { hasText: "Start" }).click();
      await allow(page, "microphone", "screen");
      await expect(page.locator(problem)).toContainText("The microphone couldn't be opened");
      await expect.poll(() => stillOn(page)).toEqual([]);
    });
  }
});

test.describe("on a phone", () => {
  const phone: Partial<(typeof devices)[string]> = { ...devices["iPhone 13"] };
  delete phone.defaultBrowserType;
  test.use(phone);

  test("the tool comes first, and the QR code is folded away at the bottom", async ({ page }) => {
    await openTool(page, "Tilt Meter");
    await expect(page.locator(".sensor-tool")).toHaveClass(/is-phone/);
    const qr = page.getByRole("img", { name: /^QR code for / });
    await expect(qr).toBeHidden();
    await page.getByText("Open it on another phone").click();
    await expect(qr).toBeVisible();
  });
});
