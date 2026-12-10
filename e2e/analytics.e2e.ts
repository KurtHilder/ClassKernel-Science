import { Page, Route, expect, test } from "@playwright/test";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { home, openTool } from "./fixtures";

// Visit counts (src/tools/analytics.ts): Cloudflare's and GoatCounter's
// scripts on the live site, and nowhere else, and a GoatCounter view for each
// tool opened. The live address is answered from the built site on disk,
// Cloudflare's script with an empty one and GoatCounter's with one that only
// notes the views, so nothing is counted and nothing is fetched from any of
// them (Chromium may still open a connection ahead of time, but asks for
// nothing over it). ClassKernel Science's own.

const LIVE = "https://kurthilder.github.io/ClassKernel-Science/";
const BEACON = "https://static.cloudflareinsights.com/beacon.min.js";
const GOATCOUNTER = "https://gc.zgo.at/count.js";
/** GoatCounter's script, standing in: it keeps the views it is sent, in the page. */
const GOATCOUNTER_STAND_IN = "window.goatcounter = Object.assign(window.goatcounter || {}, { count: (v) => (window.views = window.views || []).push(v.path) });";
/** The built site, which the browser tests run against (`npm run build`). */
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));

// The live site's own service worker is not the one under test.
test.use({ serviceWorkers: "block" });

/** The views GoatCounter has been sent on this page. */
const views = (page: Page) => page.evaluate(() => (window as unknown as { views?: string[] }).views ?? []);

test.describe("visit counts", () => {
  test("Cloudflare's and GoatCounter's scripts on the live site, with the site's token, and none on any other address; a view for each tool opened", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const beacons: string[] = [];
    await page.route("https://static.cloudflareinsights.com/**", (route: Route) => {
      beacons.push(route.request().url());
      // A module script from another site loads only if that site allows it.
      return route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "" });
    });
    const goatScripts: string[] = [];
    await page.route("https://gc.zgo.at/**", (route: Route) => {
      goatScripts.push(route.request().url());
      return route.fulfill({ contentType: "text/javascript", body: GOATCOUNTER_STAND_IN });
    });
    // Never reached (the stand-in sends nothing), but never let through either.
    await page.route("https://*.goatcounter.com/**", (route: Route) => route.fulfill({ status: 204 }));
    await page.route(`${LIVE}**`, (route: Route) => {
      const file = DIST + (new URL(route.request().url()).pathname.slice("/ClassKernel-Science/".length) || "index.html");
      return existsSync(file) && statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
    });

    // Here, on the computer running the tests: nothing.
    await page.goto("/");
    await expect(page.locator(".site-tool").first()).toBeVisible();
    await expect(page.locator("script[data-cf-beacon], script[data-goatcounter]")).toHaveCount(0);

    // On the live site: Cloudflare's script, once, with the site's token.
    await page.goto(LIVE);
    await expect(page.locator(".site-tool").first()).toBeVisible();
    const script = page.locator("script[data-cf-beacon]");
    await expect(script).toHaveCount(1);
    await expect(script).toHaveAttribute("src", BEACON);
    await expect(script).toHaveAttribute("type", "module");
    expect(JSON.parse((await script.getAttribute("data-cf-beacon"))!)).toEqual({ token: expect.stringMatching(/^[0-9a-f]{32}$/) });
    await expect.poll(() => beacons).toEqual([BEACON]);

    // GoatCounter's script, for the site's GoatCounter, counting only what the site sends it.
    const goat = page.locator("script[data-goatcounter]");
    await expect(goat).toHaveCount(1);
    await expect(goat).toHaveAttribute("src", GOATCOUNTER);
    await expect(goat).toHaveAttribute("data-goatcounter", "https://classkernel-science.goatcounter.com/count");
    expect(JSON.parse((await goat.getAttribute("data-goatcounter-settings"))!)).toEqual({ no_onload: true });

    // A view of the front page, then one for each tool opened, Back, and the browser's Back.
    const front = "/ClassKernel-Science/";
    await expect.poll(() => views(page)).toEqual([front]);
    await openTool(page, "Collisions and impulse");
    await expect.poll(() => views(page)).toEqual([front, `${front}#/collisions`]);
    await home(page);
    await expect.poll(() => views(page)).toEqual([front, `${front}#/collisions`, front]);
    await page.goBack();
    await expect(page.locator(".top-bar-title")).toHaveText("Collisions and impulse");
    await expect.poll(() => views(page)).toEqual([front, `${front}#/collisions`, front, `${front}#/collisions`]);

    // A link straight to a tool, from somewhere else: one view, of that tool.
    await page.goto("about:blank");
    await page.goto(`${LIVE}#/trampoline`);
    await expect(page.locator(".top-bar-title")).toHaveText("Trampoline and teddy");
    await expect.poll(() => views(page)).toEqual([`${front}#/trampoline`]);
    expect(beacons).toHaveLength(2);
    expect(goatScripts).toHaveLength(2);
    expect(errors, "errors in the browser console").toEqual([]);
    // Anything still on its way when the test ends (a font, the icon) no longer matters.
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});

test("the front page says visits are counted, and links to GitHub to report a problem or suggest an idea", async ({ page }) => {
  await page.goto("/");
  const foot = page.locator(".site-foot");
  await expect(foot).toContainText("counted anonymously, without cookies");
  const link = foot.getByRole("link", { name: "Report a problem or suggest an idea (on GitHub)" });
  await expect(link).toHaveAttribute("href", "https://github.com/KurtHilder/ClassKernel-Science/issues/new/choose");
  await expect(link).toHaveAttribute("target", "_blank");
});
