import { Locator, Page, devices } from "@playwright/test";
import { expect, test } from "./fixtures";

// The simulations on every screen (src/tools/simulations.css, and the trampoline's own
// stylesheet): a big screen, a laptop, a projector, a tablet, and a phone either way up.
// The order of a phone's page is in phone.e2e.ts.

/** Each simulation (and a tab of one, after a colon): its picture, its second panel of settings and its memo. */
const SIMULATIONS: [id: string, picture: string, settings: string, memo: string][] = [
  ["inclined-plane", ".sl-board", ".sl-controls > .panel:nth-child(2)", ".sl-memo"],
  ["collisions", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["trampoline", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["ac-generator", ".gen-board", ".gen-controls > .panel:nth-child(2)", ".gen-notes"],
  ["faradays-law", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["faradays-law:Drop", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["circuits", ".cb-stage", ".cb-controls > .panel:nth-child(2)", ".cb-memo"],
  ["photoelectric-effect", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["fields", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["collision-theory", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["chemical-equilibrium", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["ph-curves", ".ti-bench", ".ti-controls > .panel:nth-child(2)", ".ti-memo"],
  ["galvanic-cells", ".gc-stage", ".gc-controls > .panel:nth-child(2)", ".gc-analysis"],
  ["electrolytic-cells", ".gc-stage", ".gc-controls > .panel:nth-child(2)", ".gc-analysis"],
  ["particle-model:Heating and cooling", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["limiting-reactants", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["dc-motor", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["gas-laws", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["molecular-shape", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["energy-track", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["refraction", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
  ["wave-machine", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
];

/** The simulations whose Show to class opens teacher mode (src/plugins/shared/TeacherMode.tsx) in place of the class view. */
const TEACHER_MODE = new Set(["inclined-plane", "circuits", "collisions", "trampoline", "ac-generator", "faradays-law", "photoelectric-effect", "fields", "limiting-reactants", "dc-motor", "gas-laws", "molecular-shape", "energy-track", "refraction", "wave-machine", "ph-curves", "chemical-equilibrium", "collision-theory", "galvanic-cells", "electrolytic-cells", "particle-model"]);

/** What Show to class opens for a simulation, and the button that closes it again. */
function shownView(id: string) {
  return TEACHER_MODE.has(id.split(":")[0])
    ? { view: ".teacher-mode", close: "Close teacher mode" }
    : { view: ".class-view", close: "Back to the controls" };
}

/** A phone's screen, touch and user agent, kept in Chromium (the descriptors would pick each phone's own browser). */
function phone(name: string) {
  const device: Partial<(typeof devices)[string]> = { ...devices[name] };
  delete device.defaultBrowserType;
  return device;
}

async function open(page: Page, id: string) {
  const [tool, tab] = id.split(":");
  await page.goto(`./#/${tool}`);
  await expect(page.locator(".plugin-loading")).toHaveCount(0);
  if (tab) await page.getByRole("button", { name: tab, exact: true }).click();
  await expect(page.locator(".plugin-body :is(canvas, svg)").first()).toBeVisible();
}

interface Box { x: number; y: number; w: number; h: number }

/**
 * The pictures (canvases and drawings at least 100 pixels each way) inside `within`, in the
 * page's order, once the tool has fitted them to their boxes: the same two frames running.
 */
async function pictures(page: Page, within: string): Promise<Box[]> {
  const read = () => page.evaluate(async (within) => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return [...document.querySelectorAll(`${within} :is(canvas, svg)`)]
      .map((e) => e.getBoundingClientRect())
      .filter((b) => b.width >= 100 && b.height >= 100)
      .map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height }));
  }, within);
  let last = await read();
  for (let i = 0; i < 20; i++) {
    const now = await read();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  return last;
}

/**
 * Scroll a button into view and measure it in one step, in the page: a running simulation can
 * change the text above it (Particle Model's line as the ice melts), and between two steps the
 * button would have moved.
 */
async function scrolledTo(button: Locator) {
  return button.evaluate((e) => {
    e.scrollIntoView({ block: "nearest" });
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
}

function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
}

for (const viewport of [{ width: 1920, height: 960 }, { width: 1366, height: 650 }]) {
  test.describe(`on a ${viewport.width} × ${viewport.height} screen`, () => {
    test.use({ viewport });

    test("each simulation's pictures fit in the window whole, under the header", async ({ page }) => {
      for (const [id] of SIMULATIONS) {
        await open(page, id);
        const shown = await pictures(page, ".plugin-body");
        expect(shown.length, id).toBeGreaterThan(0);
        for (const p of shown) expect(p.h, id).toBeLessThanOrEqual(viewport.height - 100);
      }
    });
  });
}

test.describe("on a tablet held upright", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("each simulation's settings come straight after its picture, and the memo after them", async ({ page }) => {
    for (const [id, picture, settings, memo] of SIMULATIONS) {
      await open(page, id);
      const y = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
      const [p, s, m] = [await y(picture), await y(settings), await y(memo)];
      expect(p, id).toBeLessThan(s);
      expect(s, id).toBeLessThan(m);
    }
  });
});

test.describe("on a phone", () => {
  test.use(phone("iPhone 13"));

  test("each memo's headings stand over their working, which has the whole width", async ({ page }) => {
    for (const [id] of SIMULATIONS) {
      await open(page, id);
      const memos = page.locator(".plugin-body :is(.sim-steps, .sl-steps, .gen-facts, .ti-facts, .gc-memo, .cb-facts)");
      expect(await memos.count(), id).toBeGreaterThan(0);
      for (const memo of await memos.all()) {
        const dt = (await memo.locator("dt").first().boundingBox())!;
        const dd = (await memo.locator("dd").first().boundingBox())!;
        expect(Math.abs(dd.x - dt.x), id).toBeLessThan(2);
        expect(dd.y, id).toBeGreaterThan(dt.y);
        expect(dd.width, id).toBeGreaterThan(300);
      }
    }
  });

  test("every button, toggle and check box is big enough to tap", async ({ page }) => {
    for (const [id] of SIMULATIONS) {
      await open(page, id);
      const small = await page.evaluate(() => [...document.querySelectorAll(".plugin-body :is(button, [role=button], label:is(.sim-check, .sl-check, .gen-check, .cb-check, .gc-check, .ti-check))")]
        .filter((e) => {
          const b = e.getBoundingClientRect();
          if (!b.width || !b.height) return false;
          return b.height < 40 || (e.tagName === "BUTTON" && b.width < 40);
        })
        .map((e) => `${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30)}"`));
      expect(small, id).toEqual([]);
    }
  });

  test("shown to the class, the pictures go one above the other, and every button is on the screen, clear of them", async ({ page }) => {
    for (const [id] of SIMULATIONS) {
      await open(page, id);
      const { view: within, close } = shownView(id);
      await page.getByRole("button", { name: "Show to class" }).first().click();
      const view = page.locator(within).first();
      await expect(view).toBeVisible();
      const shown = (await pictures(page, within)).sort((a, b) => a.y - b.y);
      for (let i = 1; i < shown.length; i++) expect(shown[i].y, id).toBeGreaterThanOrEqual(shown[i - 1].y + shown[i - 1].h - 1);
      for (const button of await view.getByRole("button").all()) {
        if (!(await button.isVisible())) continue;
        // Wholly on the screen: teacher mode scrolls on a phone, and a half-shown button counts as shown to Playwright.
        const b = await scrolledTo(button);
        const name = `${id}: ${(await button.textContent())?.trim() || (await button.getAttribute("aria-label"))}`;
        expect(b.x, name).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, name).toBeLessThanOrEqual(390);
        // Within a pixel: a scrolled view stops on a whole pixel, the button may not.
        expect(b.y, name).toBeGreaterThanOrEqual(-1);
        expect(b.y + b.height, name).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
        for (const p of await pictures(page, within)) expect(overlap({ x: b.x, y: b.y, w: b.width, h: b.height }, p), name).toBe(false);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBeLessThanOrEqual(390);
      await page.getByRole("button", { name: close }).click();
      await expect(page.locator(within)).toHaveCount(0);
    }
  });
});

test.describe("on a phone held sideways", () => {
  test.use({ ...phone("iPhone 13 landscape") });

  test("shown to the class, every button is on the screen, clear of the pictures; the trampoline's picture keeps a readable width", async ({ page }) => {
    const { width, height } = page.viewportSize()!;
    for (const [id] of SIMULATIONS) {
      await open(page, id);
      const { view: within, close } = shownView(id);
      await page.getByRole("button", { name: "Show to class" }).first().click();
      const view = page.locator(within).first();
      await expect(view).toBeVisible();
      const shown = await pictures(page, within);
      for (const button of await view.getByRole("button").all()) {
        if (!(await button.isVisible())) continue;
        // Wholly on the screen: teacher mode scrolls on a phone, and a half-shown button counts as shown to Playwright.
        const b = await scrolledTo(button);
        const name = `${id}: ${(await button.textContent())?.trim() || (await button.getAttribute("aria-label"))}`;
        expect(b.x >= 0 && b.x + b.width <= width && b.y >= -1 && b.y + b.height <= height + 1, name).toBe(true);
        for (const p of await pictures(page, within)) expect(overlap({ x: b.x, y: b.y, w: b.width, h: b.height }, p), name).toBe(false);
      }
      if (id === "trampoline") expect(shown[0].w).toBeGreaterThanOrEqual(110);
      await page.getByRole("button", { name: close }).click();
      await expect(page.locator(within)).toHaveCount(0);
    }
  });
});

test.describe("on a 4 : 3 projector", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("shown to the class, two wide pictures go one above the other where that makes them bigger", async ({ page }) => {
    for (const [id, stacked] of [["faradays-law", true], ["collisions", true], ["collision-theory", true], ["chemical-equilibrium", true], ["particle-model:Heating and cooling", true], ["ac-generator", true], ["photoelectric-effect", true], ["fields", true]] as const) {
      await open(page, id);
      const { view, close } = shownView(id);
      await page.getByRole("button", { name: "Show to class" }).first().click();
      await expect(page.locator(view).first()).toBeVisible();
      const [a, b] = await pictures(page, view);
      if (stacked) {
        expect(b.y, id).toBeGreaterThanOrEqual(a.y + a.h - 1);
        // Wider than either could be side by side.
        expect(Math.max(a.w, b.w), id).toBeGreaterThan(1024 / 2);
      } else {
        expect(b.x, id).toBeGreaterThanOrEqual(a.x + a.w - 1);
      }
      await page.getByRole("button", { name: close }).click();
    }
  });

  test("shown to the class, the readings are big enough for the back of the room", async ({ page }) => {
    await open(page, "collisions");
    await page.getByRole("button", { name: "Show to class" }).first().click();
    const size = await page.locator(".teacher-mode .tm-readout-value").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(size).toBeGreaterThanOrEqual(24);
  });
});
