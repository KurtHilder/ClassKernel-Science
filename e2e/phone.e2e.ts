import { Page, devices } from "@playwright/test";
import { ALL_TOOLS, expect, openTool, test } from "./fixtures";

// ClassKernel Science on a phone (src/tools/phone.css and phone.ts) and installed as an
// app (src/tools/pwa.ts, sw.js): Chromium with a phone's screen, touch and user agent.

/** A phone's screen, touch and user agent, kept in Chromium (the descriptors would pick each phone's own browser). */
function phone(name: string) {
  const device: Partial<(typeof devices)[string]> = { ...devices[name] };
  delete device.defaultBrowserType;
  return device;
}

const CHEMISTRY_TABS = ["Periodic table", "Substances & bonds", "Polyatomic ions", "Quiz", "Data sheet", "Equations"];

async function chemistryTab(page: Page, tab: string) {
  await page.locator(".chemistry .md-tab", { hasText: tab }).click();
}

/**
 * What reaches past the right-hand edge of the page's content, other than inside the
 * periodic table and the chemistry tabs, which slide sideways on purpose. Measured once
 * the page has drawn two frames: a simulation fits its pictures to the screen as it
 * first draws them, and until then a canvas is the browser's 300 pixels wide.
 */
function pastTheEdge(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const pane = document.querySelector(".main-pane")!;
    const edge = pane.getBoundingClientRect().right - parseFloat(getComputedStyle(pane).paddingRight);
    const out = [...document.querySelectorAll(".plugin-body *")].filter((e) => {
      if (e.closest(".md-tabs, .pt-grid")) return false;
      const box = e.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.right > edge + 1;
    });
    return out.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} "${(e.textContent ?? "").trim().slice(0, 24)}"`);
  });
}

type Spot = { x: number; y: number };

/** Waits until nothing has scrolled for 10 frames: after a flick the page glides on, and a tap would only stop it. */
function stillness(page: Page) {
  return page.evaluate(async () => {
    const places = () => [...document.querySelectorAll("*")].map((e) => e.scrollTop).join();
    let last = places();
    for (let still = 0; still < 10; ) {
      await new Promise((next) => requestAnimationFrame(next));
      const now = places();
      still = now === last ? still + 1 : 0;
      last = now;
    }
  });
}

/** Fingers that drag, scroll and zoom: Playwright's own can only tap. */
async function fingers(page: Page) {
  const browser = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", spots: Spot[]) =>
    browser.send("Input.dispatchTouchEvent", { type, touchPoints: spots.map((spot, id) => ({ ...spot, id })) });
  return {
    /** One finger, put down at one spot, moved to another and lifted; then waits for the page to lie still. */
    async drag(from: Spot, to: Spot) {
      await touch("touchStart", [from]);
      for (let i = 1; i <= 8; i++) {
        await touch("touchMove", [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }]);
        await page.waitForTimeout(16);
      }
      await touch("touchEnd", []);
      await stillness(page);
    },
    /** Two fingers, one after the other, on either side of a spot, then moved apart: zooms in. */
    async spread(at: Spot) {
      const apart = (d: number) => [{ x: at.x - d, y: at.y }, { x: at.x + d, y: at.y }];
      await touch("touchStart", apart(18).slice(0, 1));
      await touch("touchStart", apart(18));
      for (let d = 30; d <= 130; d += 10) {
        await touch("touchMove", apart(d));
        await page.waitForTimeout(16);
      }
      await touch("touchEnd", []);
    },
    zoomOut: () => browser.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 }),
  };
}

/** Brings a picture to the middle of the screen, and finds a place on it (across and down, in the units it is drawn in: `w` × `h`). */
async function onPicture(page: Page, selector: string, w = 1, h = 1) {
  const picture = page.locator(selector).first();
  await expect.poll(async () => (await picture.boundingBox())?.height ?? 0).toBeGreaterThan(60);
  await picture.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const box = (await picture.boundingBox())!;
  return (x: number, y: number): Spot => ({ x: box.x + (x / w) * box.width, y: box.y + (y / h) * box.height });
}

/** Where on a picture something can be grabbed: the middle of the places where the mouse pointer turns into a hand, and
 *  half their reach across and down, all as parts of the picture. */
async function handle(page: Page, selector: string) {
  await onPicture(page, selector);
  return page.locator(selector).evaluate((picture: HTMLElement) => {
    const box = picture.getBoundingClientRect();
    const [xs, ys]: [number[], number[]] = [[], []];
    for (let x = 0.01; x < 1; x += 0.02)
      for (let y = 0.01; y < 1; y += 0.02) {
        picture.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: box.x + x * box.width, clientY: box.y + y * box.height }));
        if (picture.style.cursor !== "grab") continue;
        xs.push(x);
        ys.push(y);
      }
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { x: (left + right) / 2, y: (top + bottom) / 2, dx: (right - left) / 4, dy: (bottom - top) / 4 };
  });
}

test.describe("on the narrowest phone (320 pixels)", () => {
  test.use(phone("iPhone SE"));

  test("every tool, and every tab of the chemistry reference, fits the screen", async ({ page }) => {
    for (const id of ALL_TOOLS) {
      await page.goto(`./#/${id}`);
      await expect(page.locator(".plugin-loading")).toHaveCount(0);
      await expect(page.locator(".plugin-body > *").first()).toBeVisible();
      const tabs = id === "periodic-table" ? CHEMISTRY_TABS : [null];
      for (const tab of tabs) {
        if (tab) await chemistryTab(page, tab);
        expect(await pastTheEdge(page), `${id}${tab ? ` › ${tab}` : ""}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      }
    }
  });
});

test.describe("the header on the narrowest phone (320 pixels)", () => {
  test.use(phone("iPhone SE"));

  test("its two lines fit, on the front page and in the tool with the longest name", async ({ page }) => {
    for (const address of ["./", "./#/photoelectric-effect"]) {
      await page.goto(address);
      for (const line of [page.locator(".site-overline"), page.locator(".top-bar-title")]) {
        const box = (await line.boundingBox())!;
        expect(box.x + box.width, address).toBeLessThanOrEqual(320);
      }
      const sizes = await page.evaluate(() =>
        [".site-overline", ".top-bar-title"].map((sel) => getComputedStyle(document.querySelector(sel)!).fontSize),
      );
      expect(sizes[0], address).toBe(sizes[1]);
    }
  });
});

test.describe("fingers on the pictures", () => {
  test.use(phone("iPhone 13"));

  const scrolled = (page: Page) => page.evaluate(() => Math.max(...[...document.querySelectorAll("*")].map((e) => e.scrollTop)));
  const zoom = (page: Page) => page.evaluate(() => window.visualViewport!.scale);
  const magnet = (page: Page) => page.getByRole("slider", { name: "Magnet's position" }).inputValue();
  const angle = (page: Page) => page.getByLabel("Angle of incidence in °", { exact: true }).inputValue();

  for (const [subject, names] of [
    ["physics", ["Collisions", "Trampoline", "Energy on a Track", "AC Generator", "DC Motor", "Faraday's Law", "Circuits", "Photoelectric Effect", "Fields", "Refraction and TIR", "Wave Machine"]],
    ["chemistry", ["Collision Theory", "Chemical Equilibrium", "Particle Model", "Limiting Reactants", "Gas Laws", "Molecular Shape"]],
  ] as const) {
    test(`one finger scrolls the page from a picture, and two zoom in on it (${subject})`, async ({ page }) => {
      const hand = await fingers(page);
      for (const name of names) {
        await openTool(page, name);
        const middle = async () => (await onPicture(page, ".sim-picture, .gen-app, .cb-canvas"))(0.5, 0.5);
        const spot = await middle();
        const before = await scrolled(page);
        await hand.drag(spot, { x: spot.x, y: spot.y - 90 });
        // Molecular Shape's model turns under a finger anywhere on it.
        if (name === "Molecular Shape") expect(await scrolled(page), name).toBe(before);
        else await expect.poll(() => scrolled(page), name).toBeGreaterThan(before + 20);
        await hand.spread(await middle());
        await expect.poll(() => zoom(page), name).toBeGreaterThan(1.5);
        await hand.zoomOut();
        await expect.poll(() => zoom(page), name).toBe(1);
      }
    });
  }

  test("Molecular Shape: a finger under the model scrolls the page", async ({ page }) => {
    const hand = await fingers(page);
    await openTool(page, "Molecular Shape");
    const spot = await onPicture(page, ".ms-model");
    const before = await scrolled(page);
    await hand.drag(spot(0.5, 0.9), spot(0.5, 0.75));
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 20);
  });

  test("a finger drags what can be dragged, and the page stays where it is", async ({ page }) => {
    const hand = await fingers(page);
    /** From one place on the picture to another: what a tool shows about it changes, and the page doesn't scroll. */
    const drags = async (about: () => Promise<unknown>, selector: string, [w, h]: [number, number], from: [number, number], to: [number, number]) => {
      const tool = await page.locator(".top-bar-title").innerText();
      const spot = await onPicture(page, selector, w, h);
      const [top, was] = [await scrolled(page), JSON.stringify(await about())];
      await hand.drag(spot(...from), spot(...to));
      await expect.poll(async () => JSON.stringify(await about()), tool).not.toBe(was);
      expect(await scrolled(page), tool).toBe(top);
    };
    const readout = (label: string) => () => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value").innerText();

    // The track's middle point.
    await openTool(page, "Energy on a Track");
    await drags(() => page.getByLabel("The track", { exact: true }).inputValue(), ".et-scene", [440, 402], [233, 288], [233, 222]);
    // The crank, a quarter turn.
    await openTool(page, "AC Generator");
    const { x, y, dx, dy } = await handle(page, ".gen-app");
    await drags(() => page.locator(".gen-app").getAttribute("aria-label"), ".gen-app", [1, 1], [x, y + dy], [x + dx, y]);
    // The magnet, halfway to the coil.
    await openTool(page, "Faraday's Law");
    await drags(() => magnet(page), ".sim-picture", [460, 384], [34, 140], [200, 160]);
    // A charge, from 4 squares away from P to 2.
    await openTool(page, "Fields");
    await page.getByLabel("The set-up").first().selectOption("one");
    await drags(readout("at P"), ".fields canvas", [840, 564], [320, 270], [420, 270]);
    // The syringe's plunger.
    await openTool(page, "Particle Model");
    await page.getByRole("button", { name: "Gas pressure" }).click();
    await drags(readout("Volume"), ".sim-picture", [480, 430], [408, 118], [280, 130]);
    // The ray.
    await openTool(page, "Refraction and TIR");
    await drags(() => angle(page), ".rf-aim", [450, 570], [90, 178], [30, 248]);
    // The molecule.
    await openTool(page, "Molecular Shape");
    await drags(() => page.locator(".ms-model").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()), ".ms-model", [1, 1], [0.5, 0.5], [0.7, 0.8]);
    // A resistor, to an open part of the board: the wires it leaves behind end in nothing.
    await openTool(page, "Circuits");
    await page.getByLabel("Example circuit").selectOption("parallel-ammeters");
    await page.getByRole("button", { name: "Build", exact: true }).click();
    await page.waitForTimeout(1200); // the view glides out to the whole board
    await drags(() => page.getByText("joined to nothing").count(), ".cb-canvas", [24, 16], [10, 7], [20, 14]);
  });

  test("a second finger lets go, so that two fingers zoom without moving anything", async ({ page }) => {
    const hand = await fingers(page);
    await openTool(page, "Faraday's Law");
    const onMagnet = (await onPicture(page, ".sim-picture", 460, 384))(34, 140);
    const at = await magnet(page);
    await hand.spread({ x: onMagnet.x + 18, y: onMagnet.y });
    await expect.poll(() => zoom(page)).toBeGreaterThan(1.5);
    expect(await magnet(page)).toBe(at);
    await hand.zoomOut();

    // One finger aims the ray at once, so the first of two has its press taken back.
    await openTool(page, "Refraction and TIR");
    const aimed = await angle(page);
    await hand.spread((await onPicture(page, ".rf-aim", 450, 570))(60, 240));
    await expect.poll(() => zoom(page)).toBeGreaterThan(1.5);
    expect(await angle(page)).toBe(aimed);
  });

  test("the graphs take their compact shape, with bigger lettering", async ({ page }) => {
    for (const name of ["Energy on a Track", "DC Motor", "Refraction and TIR", "Wave Machine", "Limiting Reactants", "Gas Laws", "Molecular Shape"]) {
      await openTool(page, name);
      const graph = page.locator(".sim-canvas-box .sim-canvas:not(.sim-picture)").first();
      const shape = async () => {
        const box = await graph.boundingBox();
        return box ? box.height / box.width : 0;
      };
      // 330 : 420, or taller for a graph laid out for a phone; on a laptop, 0,34 to 0,46.
      await expect.poll(shape, name).toBeGreaterThan(0.75);
      expect(await shape(), name).toBeLessThan(1);
    }
  });

  test("teacher mode: a finger scrolls from the picture down to the panel, and still drags the magnet", async ({ page }) => {
    const hand = await fingers(page);
    await openTool(page, "Faraday's Law");
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Faraday's Law: teacher mode" });
    await expect(tm).toBeVisible();
    const position = async () => Number(await tm.getByRole("slider", { name: "Magnet's position" }).inputValue());
    const at = await position();
    const spot = await onPicture(page, ".teacher-mode .sim-picture", 460, 384);
    const top = await scrolled(page);
    await hand.drag(spot(34, 140), spot(200, 180));
    await expect.poll(position).toBeGreaterThan(at);
    expect(await scrolled(page)).toBe(top);
    const beside = spot(200, 330);
    await hand.drag(beside, { x: beside.x, y: beside.y - 90 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(top + 20);
  });

  test("a finger that scrolls from a switch or an energy level doesn't press it; a tap does", async ({ page }) => {
    const hand = await fingers(page);
    await openTool(page, "Faraday's Law");
    await page.getByRole("button", { name: "Mutual" }).click();
    const close = page.getByRole("button", { name: "Close the switch" });
    await expect(close).toBeVisible();
    let spot = (await onPicture(page, ".sim-picture", 460, 442))(130, 330);
    let before = await scrolled(page);
    await hand.drag(spot, { x: spot.x, y: spot.y - 90 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 20);
    await expect(close).toBeVisible();
    spot = (await onPicture(page, ".sim-picture", 460, 442))(130, 330);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect(page.getByRole("button", { name: "Open the switch" })).toBeVisible();

    await openTool(page, "Photoelectric Effect");
    await page.getByRole("button", { name: "Emission spectra" }).click();
    const levels = page.locator("canvas[aria-label^=\"Hydrogen's energy levels\"]");
    const was = (await levels.getAttribute("aria-label"))!;
    const onLevel5 = async () => (await onPicture(page, "canvas[aria-label^=\"Hydrogen's energy levels\"]", 1, 646))(0.3, 60 + 0.2 * 460);
    spot = await onLevel5();
    before = await scrolled(page);
    await hand.drag(spot, { x: spot.x, y: spot.y - 90 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 20);
    await expect(levels).toHaveAttribute("aria-label", was);
    spot = await onLevel5();
    await page.touchscreen.tap(spot.x, spot.y);
    await expect(levels).toHaveAttribute("aria-label", /n = 5$/);
  });
});

test.describe("on a phone", () => {
  test.use(phone("iPhone 13"));

  test("the full periodic table has squares to read and tap, and slides sideways; the simplified one fits", async ({ page }) => {
    await openTool(page, "Periodic Table");
    const grid = page.locator(".pt-grid.full");
    const iron = page.locator(".pt-cell[data-z='26']");
    expect((await iron.boundingBox())!.width).toBeGreaterThanOrEqual(38);
    // There's no room for its name, but a screen reader still hears it.
    await expect(iron).toHaveAccessibleName(/^Atomic number 26 ?, electronegativity 1,8 ?, Fe ?, Iron ?, relative atomic mass 56$/);
    // Every symbol whole, not cut off by its square.
    const cut = await grid.locator(".pt-symbol").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(cut).toBe(0);
    expect(await grid.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
    await iron.click();
    await expect(page.getByRole("dialog")).toContainText("Iron");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();

    await page.locator(".chemistry .seg button", { hasText: /^\s*Simplified\s*$/ }).click();
    const simple = page.locator(".pt-grid.simplified");
    expect(await simple.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });

  test("the chemistry reference scrolls as one page, its tabs one row held at the top", async ({ page }) => {
    await openTool(page, "Periodic Table");
    await chemistryTab(page, "Data sheet");
    const tabs = page.locator(".chemistry > .md-tabs");
    expect((await tabs.boundingBox())!.height).toBeLessThan(60);
    const pane = page.locator(".main-pane");
    const top = (await pane.boundingBox())!.y;
    await pane.evaluate((e) => (e.scrollTop = 1200));
    expect(await pane.evaluate((e) => e.scrollTop)).toBeGreaterThan(1000);
    expect(Math.round((await tabs.boundingBox())!.y)).toBe(Math.round(top));
  });

  test("the data sheet shows every electrode potential in full", async ({ page }) => {
    await openTool(page, "Periodic Table");
    await chemistryTab(page, "Data sheet");
    const box = page.locator(".ds-table-box").first();
    expect(await box.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await expect(page.locator(".ds-table tbody tr").first()).toContainText("+2,87 V");
  });

  test("a substance tapped far down the list brings its details into view", async ({ page }) => {
    await openTool(page, "Periodic Table");
    await chemistryTab(page, "Substances & bonds");
    const card = page.locator(".sub-card", { hasText: "Potassium nitrate" });
    await card.scrollIntoViewIfNeeded();
    await card.click();
    const detail = page.locator(".sub-detail");
    await expect(detail).toContainText("KNO");
    await expect(detail).toBeInViewport();
  });

  test("a simulation's settings come straight after its picture, and the memo after them", async ({ page }) => {
    for (const [name, picture, settings, memo] of [
      ["Photoelectric Effect", ".sim-board", ".sim-controls > .panel:nth-child(2)", ".sim-notes"],
      ["Inclined Plane", ".sl-board", ".sl-controls > .panel:nth-child(2)", ".sl-memo"],
      ["Galvanic Cells", ".gc-stage", ".gc-controls > .panel:nth-child(2)", ".gc-analysis"],
      ["pH Curves", ".ti-bench", ".ti-controls > .panel:nth-child(2)", ".ti-memo"],
    ]) {
      await openTool(page, name);
      const y = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
      const [p, s, m] = [await y(picture), await y(settings), await y(memo)];
      expect(p, name).toBeLessThan(s);
      expect(s, name).toBeLessThan(m);
    }
  });

  test("typing in a field doesn't zoom an iPhone in: every field is 16 px", async ({ page }) => {
    for (const name of ["Test Timer", "Plot Data", "pH Curves"]) {
      await openTool(page, name);
      const fields = page.locator(".plugin-body :is(input[type='text'], input[type='number'], input:not([type]), select)");
      // The tool's code arrives after its name: wait for its first field.
      await expect(fields.first()).toBeVisible();
      const sizes = await fields.evaluateAll((all) =>
        all.map((e) => parseFloat(getComputedStyle(e).fontSize)),
      );
      expect(sizes.length, name).toBeGreaterThan(0);
      for (const size of sizes) expect(size, name).toBeGreaterThanOrEqual(16);
    }
  });

  test("the front page explains installing it on an iPhone, after the tools", async ({ page }) => {
    const bar = page.locator(".site-install");
    await expect(bar).toContainText("Add to Home Screen");
    await expect(bar.getByRole("button", { name: "Install", exact: true })).toHaveCount(0);
    // At the bottom of the page: below the last group of tools, above the footer.
    const groups = await page.locator(".site-groups").boundingBox();
    const box = await bar.boundingBox();
    const foot = await page.locator(".site-foot").boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(groups!.y + groups!.height);
    expect(foot!.y).toBeGreaterThanOrEqual(box!.y + box!.height);
    await expect(page.locator(".site-foot-install")).toHaveCount(0);
  });

  test("the install bar's × hides it for good on this device; Install the app in the footer brings it back", async ({ page }) => {
    const bar = page.locator(".site-install");
    const link = page.getByRole("button", { name: "Install the app" });
    await bar.getByRole("button", { name: "Close (don't show this again)" }).click();
    await expect(bar).toHaveCount(0);
    await expect(link).toBeFocused();

    await page.reload();
    await expect(page.locator(".site-tool").first()).toBeVisible();
    await expect(bar).toHaveCount(0);
    await expect(link).toBeVisible();

    await link.click();
    await expect(bar).toBeFocused();
    await expect(bar).toContainText("Add to Home Screen");
    await expect(link).toHaveCount(0);
    await page.reload();
    await expect(bar).toBeVisible();
  });
});

test.describe("installed on Android", () => {
  test.use(phone("Pixel 7"));

  test("offers Install when the browser can install it, and hands over to the browser's own dialog", async ({ page }) => {
    await expect(page.locator(".site-install")).toHaveCount(0);
    // Chrome raises this itself on a real phone; an automated browser never does.
    await page.evaluate(() => {
      const w = window as Window & { prompted?: number };
      w.prompted = 0;
      const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => void (w.prompted! += 1),
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(offer);
    });
    await page.locator(".site-install").getByRole("button", { name: "Install", exact: true }).click();
    expect(await page.evaluate(() => (window as Window & { prompted?: number }).prompted)).toBe(1);
    await expect(page.locator(".site-install")).toHaveCount(0);
  });

  test("is installable, and opens and runs its tools with no signal once visited", async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    // Chrome won't install from a private window, which is what a test runs in; anything else is the site's.
    expect(installabilityErrors.filter((e) => e.errorId !== "in-incognito")).toEqual([]);
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href)).json());
    expect(manifest).toMatchObject({ name: "ClassKernel Science", short_name: "ClassKernel", display: "standalone" });

    // The service worker has the whole site once it controls the page.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".site-tool")).toHaveCount(ALL_TOOLS.length);
    // Tools never opened online come from the cache too.
    await openTool(page, "pH Curves");
    await expect(page.locator(".ti-bench")).toBeVisible();
    await openTool(page, "Periodic Table");
    await expect(page.locator(".pt-cell[data-z='1']")).toBeVisible();
    await expect(page.getByText("stopped working")).toHaveCount(0);
  });
});
