import { Page, devices } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// The camera at the top of a phone's screen (a notch or a hole): what fills the whole screen stays clear of it
// (src/tools/phone.css). Chromium with a phone's screen, and a camera made up with its own developer tools.

const galaxy: Partial<(typeof devices)[string]> = { ...devices["Galaxy S24"] };
delete galaxy.defaultBrowserType;

/** A camera that takes this many pixels off the top or the left of the screen. */
async function camera(page: Page, side: "top" | "left", deep: number) {
  const browser = await page.context().newCDPSession(page);
  const insets = side === "top" ? { top: deep, topMax: deep } : { left: deep, leftMax: deep };
  await browser.send("Emulation.setSafeAreaInsetsOverride" as never, { insets } as never);
}

/** How far the first thing that is drawn or can be pressed is from the top or the left of the screen. */
function room(page: Page, view: string, side: "top" | "left"): Promise<number> {
  return page.evaluate(
    ([view, side]) => {
      const things = document.querySelector(view)!.querySelectorAll("canvas, svg, button, h2, td, p");
      const boxes = [...things].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 1 && b.height > 1);
      return Math.min(...boxes.map((b) => b[side as "top" | "left"]));
    },
    [view, side],
  );
}

const VIEWS = [
  { tool: "Photoelectric Effect", press: "Show to class", view: ".teacher-mode" },
  { tool: "Gas Laws", press: "Show to class", view: ".teacher-mode" },
  { tool: "Periodic Table", press: "Show to class", view: ".chemistry.class-view" },
  { tool: "Noise Meter", press: "Show to class", view: ".nm-display.class-view" },
  { tool: "Stopwatch", press: "Fullscreen", view: ".stopwatch-plugin" },
  { tool: "Clock", press: "Fullscreen", view: ".clock-plugin" },
];

/** Fills the screen with a tool. */
async function fill(page: Page, { tool, press, view }: (typeof VIEWS)[number]) {
  await openTool(page, tool);
  if (tool === "Noise Meter") await page.getByRole("button", { name: /^Start/ }).first().click();
  await page.getByRole("button", { name: press }).first().click();
  await expect(page.locator(view)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
}

test.describe("on a phone with a camera in its screen", () => {
  test.use(galaxy);
  for (const v of VIEWS) {
    test(`${v.tool}: ${v.press} stays clear of the camera`, async ({ page }) => {
      await camera(page, "top", 50);
      await fill(page, v);
      await expect.poll(() => room(page, v.view, "top")).toBeGreaterThanOrEqual(50);
    });
  }

  test("a browser that doesn't say where the camera is: 32 pixels stay free", async ({ page }) => {
    await fill(page, VIEWS[0]);
    await expect.poll(() => room(page, ".teacher-mode", "top")).toBeGreaterThanOrEqual(32);
  });

  test("the picture doesn't slide under the camera when the view is scrolled", async ({ page }) => {
    await camera(page, "top", 50);
    await fill(page, VIEWS[0]);
    const strip = await page.locator(".teacher-mode").evaluate((view) => {
      view.scrollTop = 60;
      return { scrolled: view.scrollTop, under: view.contains(document.elementFromPoint(innerWidth / 2, 20)?.closest("canvas") ?? null) };
    });
    expect(strip).toEqual({ scrolled: 60, under: false });
  });
});

test.describe("held sideways", () => {
  test.use({ ...galaxy, viewport: { width: 780, height: 360 } });
  test("the camera is at the side: teacher mode stays clear of it there", async ({ page }) => {
    await camera(page, "left", 40);
    await fill(page, VIEWS[1]);
    await expect.poll(() => room(page, ".teacher-mode", "left")).toBeGreaterThanOrEqual(40);
  });
});

test("on a laptop there is no strip", async ({ page }) => {
  await fill(page, VIEWS[0]);
  await expect(page.locator(".teacher-mode")).toHaveCSS("border-top-width", "0px");
  await expect(page.locator(".teacher-mode")).toHaveCSS("padding-left", "0px");
});
