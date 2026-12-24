import { readFile } from "node:fs/promises";
import { Page, devices } from "@playwright/test";
import { Label, cutOff, onEachOther } from "../src/plugins/shared/writing.fixture";
import { expect, openTool, test } from "./fixtures";
import { fakeTone, feel, pitchTo } from "./sensorFeeds";

// The lettering in the pictures on a phone (AUDIT_PLAN.md, HIGH-09): big enough to read, whole, and none of it on other
// lettering. These tools draw their pictures for a phone; add a tool here once it does too.

/** The tool, the button that sets it going, whether it has a teacher mode, and its other tabs. */
const TOOLS: Array<[name: string, go: string, teacherMode: boolean, tabs?: string[]]> = [
  ["Inclined Plane", "Run", true],
  ["Circuits", "Run", true],
  ["Energy on a Track", "Let go", true],
  ["DC Motor", "Close the switch", true],
  ["Fields", "Gravitational", true, ["Electric"]],
  ["Faraday's Law", "Push it in", true, ["Drop", "Mutual"]],
  ["Photoelectric Effect", "Light off", true, ["Emission spectra", "Element fingerprints"]], // its light is on as it opens
  ["Refraction and TIR", "sin θ₂ against sin θ₁", true, ["Semicircular block", "Optical fibre", "Prism"]], // its other graph
  ["Wave Machine", "Longitudinal", true, ["Pulses", "Reflection", "Standing waves"]],
  ["Collisions", "Run", true],
  ["AC Generator", "Turn it", true],
  ["Collision Theory", "Run", true],
  ["Chemical Equilibrium", "Run", true],
  ["Particle Model", "Try to squash them", true, ["Heating and cooling", "Diffusion", "Gas pressure"]],
  ["Molecular Shape", "Stop turning", true, ["Build one"]], // its model turns as it opens
  ["Galvanic Cells", "Run the cell", true],
  ["Electrolytic Cells", "Switch on", true],
  ["Limiting Reactants", "React", true, ["Rowing crews"]],
  ["Gas Laws", "Record a reading", true, ["Charles' law", "Pressure law"]],
  ["Energy Profiles", "Endothermic", false],
  ["Kinematic Graphs", "+ Stage", false],
  ["Motion Sensor", "Start", false],
  ["Pitch Meter", "Start", false],
  ["pH Curves", "+5,00", true],
];

type Said = Map<HTMLCanvasElement, Label[]>;

/** In the page: remembers what is written on each canvas since it was last cleared, in the canvas's own pixels. */
function remember() {
  const said: Said = new Map();
  (window as unknown as { said: Said }).said = said;
  const { fillRect, fillText } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
    const { a, d } = this.getTransform();
    if (Math.round(a * w) === this.canvas.width && Math.round(d * h) === this.canvas.height) said.set(this.canvas, []);
    fillRect.call(this, x, y, w, h);
  };
  CanvasRenderingContext2D.prototype.fillText = function (words, x, y) {
    const size = parseFloat(/([\d.]+)px/.exec(this.font)![1]);
    const { a, b, c, d, e, f } = this.getTransform();
    const { actualBoundingBoxLeft, actualBoundingBoxRight } = this.measureText(words);
    // Capitals and digits are 0,72 of the letters' size high.
    const top = y - size * (this.textBaseline === "middle" ? 0.36 : this.textBaseline === "top" ? -0.1 : 0.72);
    const [left, right, foot] = [x - actualBoundingBoxLeft, x + actualBoundingBoxRight, top + 0.72 * size];
    const corners = [[left, top], [right, top], [right, foot], [left, foot]].map(([px, py]): [number, number] => [a * px + c * py + e, b * px + d * py + f]);
    // Not what is written unseen, only to measure it.
    if (words.trim() && this.fillStyle !== "rgba(0, 0, 0, 0)") said.get(this.canvas)?.push({ words, size: size * Math.hypot(c, d), corners });
    fillText.call(this, words, x, y);
  };
}

/** What every picture says now, in pixels of the screen. */
function pictures(page: Page, within: string): Promise<Array<{ w: number; h: number; labels: Label[] }>> {
  return page.evaluate((root) => {
    const { said } = window as unknown as { said: Said };
    return [...document.querySelectorAll<HTMLCanvasElement | SVGSVGElement>(`${root} canvas, ${root} svg[role=img]`)].map((picture) => {
      const box = picture.getBoundingClientRect();
      const labels =
        picture instanceof HTMLCanvasElement
          ? (said.get(picture) ?? []).map((label) => {
              const k = box.width / picture.width;
              return { ...label, size: label.size * k, corners: label.corners.map(([x, y]): [number, number] => [x * k, y * k]) };
            })
          : [...picture.querySelectorAll("text")].map((text) => {
              const size = parseFloat(getComputedStyle(text).fontSize);
              const { a, b, c, d, e, f } = text.getScreenCTM()!;
              const { x, width } = text.getBBox();
              const foot = Number(text.getAttribute("y"));
              const corners = [[x, foot - 0.72 * size], [x + width, foot - 0.72 * size], [x + width, foot], [x, foot]];
              return {
                words: text.textContent!,
                size: size * Math.hypot(c, d),
                corners: corners.map(([px, py]): [number, number] => [a * px + c * py + e - box.x, b * px + d * py + f - box.y]),
              };
            });
      return { w: box.width, h: box.height, labels };
    });
  }, within);
}

async function check(page: Page, within: string, when: string) {
  const all = await pictures(page, within);
  const sizes = all.flatMap(({ labels }) => labels.map((label) => label.size)).sort((a, b) => a - b);
  expect(sizes.length, when).toBeGreaterThan(5);
  expect(sizes[Math.floor(sizes.length / 2)], `${when}: the typical label, in pixels`).toBeGreaterThanOrEqual(9);
  expect(sizes[0], `${when}: the smallest one, a subscript`).toBeGreaterThanOrEqual(6);
  for (const { w, h, labels } of all) expect({ when, cutOff: cutOff(labels, w, h), onEachOther: onEachOther(labels) }).toEqual({ when, cutOff: [], onEachOther: [] });
}

test.describe("on a phone", () => {
  const device: Partial<(typeof devices)[string]> = { ...devices["iPhone 13"] };
  delete device.defaultBrowserType; // Chromium, not the phone's own browser
  test.use({ ...device, viewport: { width: 390, height: 844 } });

  for (const [name, go, teacherMode, tabs = []] of TOOLS) {
    test(`${name}: the pictures' lettering is big enough to read, whole and clear of other lettering`, async ({ page }) => {
      await page.evaluate(remember);
      await openTool(page, name);
      await expect.poll(async () => (await pictures(page, ".plugin-body")).flatMap((p) => p.labels).length).toBeGreaterThan(5);
      await check(page, ".plugin-body", "as it opens");
      await page.getByRole("button", { name: go, exact: true }).click();
      for (const at of [1, 2, 3]) {
        await page.waitForTimeout(400);
        await check(page, ".plugin-body", `at work, look ${at}`);
      }
      for (const tab of tabs) {
        await page.locator(".plugin-body").getByRole("button", { name: tab, exact: true }).click();
        await page.waitForTimeout(400);
        await check(page, ".plugin-body", `on the tab ${tab}`);
      }
      if (!teacherMode) return;
      await page.getByRole("button", { name: "Show to class" }).click();
      await expect(page.locator(".teacher-mode")).toBeVisible();
      await page.waitForTimeout(400);
      await check(page, ".teacher-mode", "in teacher mode");
    });
  }

  test("Motion Sensor: a lift's run can be read, while it runs and after", async ({ page }) => {
    await page.evaluate(remember);
    await openTool(page, "Motion Sensor");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await feel(page, 9.8);
    await expect(page.locator(".ms-reading")).toHaveText("0,00m·s⁻²");
    for (const g of [55, -20]) {
      await feel(page, g);
      await page.waitForTimeout(500);
      await check(page, ".plugin-body", `at ${g} m·s⁻²`);
    }
    await page.getByRole("button", { name: "Stop" }).click();
    await check(page, ".plugin-body", "the whole run");
  });

  test("Pitch Meter: the highest and the lowest pitch can be read, while it listens and after", async ({ page }) => {
    await fakeTone(page);
    await page.reload();
    await page.evaluate(remember);
    await openTool(page, "Pitch Meter");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    for (const hz of [1000, 1010, 2500]) {
      await pitchTo(page, hz);
      await page.waitForTimeout(700);
      await check(page, ".plugin-body", `at ${hz} Hz`);
    }
    await page.getByRole("button", { name: "Stop" }).click();
    const said = (await pictures(page, ".plugin-body")).flatMap((p) => p.labels.map((l) => l.words));
    expect(said).toEqual(expect.arrayContaining(["max", "min"]));
    await check(page, ".plugin-body", "the whole run");
  });

  test("Kinematic Graphs: a figure saved on a phone is as wide as it is set, not as on the page", async ({ page }) => {
    await openTool(page, "Kinematic Graphs");
    await expect.poll(() => page.locator(".mg-canvas").evaluate((c: HTMLCanvasElement) => c.width)).toBe(1122); // 95 mm at 300 dpi
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    const png = await readFile(await (await download).path());
    expect(png.readUInt32BE(16)).toBe(1772); // 150 mm at 300 dpi
  });

  test("Plot Data: the graph can be read, with short names and long ones", async ({ page }) => {
    await page.evaluate(remember);
    await openTool(page, "Plot Data");
    await page.getByRole("button", { name: "Try an example" }).click();
    await expect.poll(async () => (await pictures(page, ".plugin-body")).flatMap((p) => p.labels).length).toBeGreaterThan(5);
    await check(page, ".plugin-body", "the example");
    await page.getByLabel("Title").fill("The potential difference across a resistor against the current through it");
    await page.getByLabel("y-axis").fill("Potential difference across the resistor and the connecting wires");
    await page.waitForTimeout(400);
    await check(page, ".plugin-body", "long names");
  });

  const FIGURES: Array<[name: string, canvas: string, first: string | null, wide: number]> = [
    ["Energy Profiles", ".ep-canvas", null, 1417], // 120 mm at 300 dpi
    ["Plot Data", ".pg-canvas", "Try an example", 1890], // 160 mm
  ];
  for (const [name, canvas, first, wide] of FIGURES) test(`${name}: a figure saved on a phone is the laptop's, to the last pixel`, async ({ page, browser }) => {
    const save = async (on: Page) => {
      await openTool(on, name);
      if (first) await on.getByRole("button", { name: first }).click();
      await expect(on.locator(canvas)).toBeVisible();
      const download = on.waitForEvent("download");
      await on.getByRole("button", { name: "Save PNG…" }).click();
      const png = await readFile(await (await download).path());
      await expect(on.locator(".plugin-body canvas")).toHaveCount(1);
      return png;
    };
    const small = await save(page);
    expect(small.readUInt32BE(16)).toBe(wide);
    const context = await browser.newContext({ ...device, viewport: { width: 1366, height: 768 }, isMobile: false, storageState: await page.context().storageState(), baseURL: new URL(page.url()).origin });
    const laptop = await context.newPage();
    await laptop.goto(page.url());
    expect(small.equals(await save(laptop))).toBe(true);
    await context.close();
  });
});

// A laptop zoomed to 150 %, or a window that isn't full size: narrow, but no phone (src/plugins/shared/usePhone.ts).
test.describe("in a small window on a laptop", () => {
  /** The pictures that run out of their boxes, over what comes below them. */
  const outside = (page: Page, within: string) =>
    page.locator(`${within} canvas`).evaluateAll((all) =>
      all.flatMap((picture) => {
        const [is, box] = [picture, picture.parentElement!].map((e) => e.getBoundingClientRect());
        const out = is.width > box.width + 1 || is.height > box.height + 1;
        return out ? [`${Math.round(is.width)} × ${Math.round(is.height)} in ${Math.round(box.width)} × ${Math.round(box.height)}`] : [];
      }),
    );

  for (const name of ["Collisions", "AC Generator", "Collision Theory"]) {
    test(`${name}: the pictures stay in their boxes, and in teacher mode they aren't a phone's`, async ({ page }) => {
      await page.setViewportSize({ width: 911, height: 512 });
      await openTool(page, name);
      await expect(page.locator(".plugin-body canvas").first()).toBeVisible();
      await page.waitForTimeout(400);
      expect(await outside(page, ".plugin-body"), "on the page").toEqual([]);

      await page.setViewportSize({ width: 900, height: 700 });
      await page.getByRole("button", { name: "Show to class" }).click();
      await expect(page.locator(".teacher-mode")).toBeVisible();
      await page.waitForTimeout(400);
      expect(await outside(page, ".teacher-mode"), "in teacher mode").toEqual([]);
      // Those are taller than they are wide, or nearly: here, where the height is short, they came out much smaller.
      const { width, height } = (await page.locator(".teacher-mode canvas").first().boundingBox())!;
      expect(width / height).toBeGreaterThan(1.6);
    });
  }
});
