import { Page } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// The six simulations that draw only when something has changed (src/plugins/shared/useRedraw.ts):
// with nothing moving they draw nothing at all, which spares a laptop's battery and keeps a phone
// cool, and after every change the picture follows.

/** Counts, for each picture on the page, how often anything is drawn on it. */
async function countDrawing(page: Page) {
  await page.evaluate(() => {
    const lines = new WeakMap<HTMLCanvasElement, number>();
    const real = CanvasRenderingContext2D.prototype.beginPath;
    CanvasRenderingContext2D.prototype.beginPath = function () {
      lines.set(this.canvas, (lines.get(this.canvas) ?? 0) + 1);
      real.call(this);
    };
    Object.assign(window, { linesOn: (canvas: HTMLCanvasElement) => lines.get(canvas) ?? 0 });
  });
}

/** The pictures drawn on within half a second (30 frames), by number, from the top of the page. */
function drawnOn(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const { linesOn } = window as unknown as { linesOn: (canvas: HTMLCanvasElement) => number };
    const pictures = [...document.querySelectorAll<HTMLCanvasElement>(".plugin-body canvas")];
    const before = pictures.map(linesOn);
    for (let i = 0; i < 30; i++) await new Promise((next) => requestAnimationFrame(next));
    return pictures.flatMap((picture, i) => (linesOn(picture) === before[i] ? [] : [i]));
  });
}

async function expectRest(page: Page) {
  await expect.poll(() => drawnOn(page), "pictures drawn on with nothing moving").toEqual([]);
}

/** The simulation's picture (its first canvas in the page's order), as it looks now. */
function picture(page: Page): Promise<string> {
  return page.locator(".plugin-body canvas").first().evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
}

/** Do something, and check that the picture follows and then rests again. */
async function expectFollows(page: Page, change: () => Promise<void>) {
  const before = await picture(page);
  await change();
  await expect.poll(() => picture(page), "the picture after a change").not.toBe(before);
  await expectRest(page);
}

/** Every picture is drawn, and as wide as its box or as high. */
async function expectFits(page: Page) {
  const misfits = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLCanvasElement>(".plugin-body canvas")].flatMap((canvas, i) => {
        const box = canvas.parentElement!.getBoundingClientRect();
        const own = canvas.getBoundingClientRect();
        const fits = Math.abs(own.width - box.width) < 1 || Math.abs(own.height - box.height) < 1;
        return fits && canvas.style.width ? [] : [i];
      }),
    );
  await expect.poll(misfits, "pictures that are blank or don't fit their boxes").toEqual([]);
}

const slider = (page: Page, name: string, value: string) => page.getByRole("slider", { name, exact: true }).fill(value);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Puts the mouse on the simulation's picture, at a part of its width and height. */
async function pointAt(page: Page, x: number, y: number) {
  const box = (await page.locator(".plugin-body canvas").first().boundingBox())!;
  await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
}

interface Simulation {
  name: string;
  /** What to do for nothing to move, where something moves as the tool opens. */
  toRest?: (page: Page) => Promise<void>;
  /** Changes that the picture must follow. */
  changes: Array<(page: Page) => Promise<void>>;
}

const SIMULATIONS: Simulation[] = [
  {
    name: "Energy on a Track",
    // The mouse over the track's lowest point, which then grows; another starting place.
    changes: [(page) => pointAt(page, 0.5, 0.859), (page) => slider(page, "Let go at x slider", "6")],
  },
  {
    name: "DC Motor",
    changes: [(page) => page.getByLabel("Swap the poles").check(), (page) => page.getByLabel("The forces").uncheck()],
  },
  {
    name: "Wave Machine",
    toRest: (page) => button(page, "Pause").click(),
    changes: [(page) => slider(page, "The red particle at slider", "2"), (page) => button(page, "Longitudinal").click()],
  },
  {
    name: "Molecular Shape",
    toRest: (page) => button(page, "Stop turning").click(),
    changes: [
      async (page) => {
        await pointAt(page, 0.5, 0.5);
        await page.mouse.down();
        await pointAt(page, 0.7, 0.6);
        await page.mouse.up();
      },
      (page) => button(page, "Reset the view").click(),
    ],
  },
  {
    name: "Gas Laws",
    toRest: (page) => page.getByLabel("The particles", { exact: true }).uncheck(),
    changes: [(page) => slider(page, "Volume, V slider", "70"), (page) => button(page, "Charles' law").click()],
  },
  {
    name: "Faraday's Law",
    toRest: (page) => button(page, "Drop").click(),
    changes: [(page) => slider(page, "Drop height above the coil slider", "20"), (page) => button(page, "800 turns").click()],
  },
];

for (const { name, toRest, changes } of SIMULATIONS) {
  test(`${name}: draws nothing at rest, and follows every change`, async ({ page }) => {
    await countDrawing(page);
    await openTool(page, name);
    await toRest?.(page);
    await expectRest(page);
    for (const change of changes) await expectFollows(page, () => change(page));

    // A narrower window, then teacher mode and its other layout, which puts new canvases in.
    await page.setViewportSize({ width: 900, height: 700 });
    await expectFits(page);
    await expectRest(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await button(page, "Show to class").click();
    for (const layout of ["Floating", "Side panel"]) {
      await button(page, layout).click();
      await expectFits(page);
      await expectRest(page);
    }
  });
}

test("Gas Laws and Molecular Shape: the graph rests while the picture moves", async ({ page }) => {
  await countDrawing(page);
  for (const [name, change] of [["Gas Laws", "p–1/V"], ["Molecular Shape", "Build one"]]) {
    await openTool(page, name);
    await expect.poll(() => drawnOn(page), name).toEqual([0]);
    const graph = page.locator(".plugin-body canvas").nth(1);
    const looks = () => graph.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    const before = await looks();
    await button(page, change).click();
    await expect.poll(looks, `${name}: the graph after a change`).not.toBe(before);
    await expect.poll(() => drawnOn(page), name).toEqual([0]);
  }
});
