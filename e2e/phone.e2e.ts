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

test.describe("on the narrowest phone (320 pixels)", () => {
  test.use(phone("iPhone SE"));

  test("every tool, and every tab of the chemistry reference, fits the screen", async ({ page }) => {
    for (const id of ALL_TOOLS) {
      await page.goto(`/#/${id}`);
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
    for (const address of ["/", "/#/photoelectric-effect"]) {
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

test.describe("on a phone", () => {
  test.use(phone("iPhone 13"));

  test("the full periodic table has squares to read and tap, and slides sideways; the simplified one fits", async ({ page }) => {
    await openTool(page, "Periodic Table");
    const grid = page.locator(".pt-grid.full");
    const iron = page.locator(".pt-cell[data-z='26']");
    expect((await iron.boundingBox())!.width).toBeGreaterThanOrEqual(38);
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
