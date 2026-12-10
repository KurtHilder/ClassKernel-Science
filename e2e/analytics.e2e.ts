import { Route, expect, test } from "@playwright/test";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Visit counts (src/tools/analytics.ts): Cloudflare's script on the live site,
// and nowhere else. The live address is answered from the built site on disk,
// and Cloudflare's script with an empty one, so nothing is counted and nothing
// is fetched from either (Chromium may still open a connection ahead of time,
// but asks for nothing over it). ClassKernel Science's own.

const LIVE = "https://kurthilder.github.io/ClassKernel-Science/";
const BEACON = "https://static.cloudflareinsights.com/beacon.min.js";
/** The built site, which the browser tests run against (`npm run build`). */
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));

// The live site's own service worker is not the one under test.
test.use({ serviceWorkers: "block" });

test.describe("visit counts", () => {
  test("Cloudflare's script on the live site, with the site's token, and none on any other address", async ({ page }) => {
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
    await page.route(`${LIVE}**`, (route: Route) => {
      const file = DIST + (new URL(route.request().url()).pathname.slice("/ClassKernel-Science/".length) || "index.html");
      return existsSync(file) && statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
    });

    // Here, on the computer running the tests: nothing.
    await page.goto("/");
    await expect(page.locator(".site-tool").first()).toBeVisible();
    await expect(page.locator("script[data-cf-beacon]")).toHaveCount(0);

    // On the live site: Cloudflare's script, once, with the site's token.
    await page.goto(LIVE);
    await expect(page.locator(".site-tool").first()).toBeVisible();
    const script = page.locator("script[data-cf-beacon]");
    await expect(script).toHaveCount(1);
    await expect(script).toHaveAttribute("src", BEACON);
    await expect(script).toHaveAttribute("type", "module");
    expect(JSON.parse((await script.getAttribute("data-cf-beacon"))!)).toEqual({ token: expect.stringMatching(/^[0-9a-f]{32}$/) });
    await expect.poll(() => beacons).toEqual([BEACON]);
    expect(errors, "errors in the browser console").toEqual([]);
    // Anything still on its way when the test ends (a font, the icon) no longer matters.
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});
