import { BrowserContext, Page, expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { Server, createServer } from "node:http";
import { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { home, openTool } from "./fixtures";

// What a visitor gets when the site is updated (src/tools/sw.js). A small stand-in for GitHub Pages serves the
// built site, then "deploys" the next version: the same site with every script and stylesheet under a new
// name, as a real update gives them, and the old names gone. Like GitHub Pages, it lets the browser keep
// each file for ten minutes. ClassKernel Science's own.

/** The built site, which the browser tests run against (`npm run build`). */
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const FOLDER = "/ClassKernel-Science/";
const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json", woff: "font/woff", woff2: "font/woff2" };

type Files = Map<string, Buffer>;

function builtSite(): Files {
  const files: Files = new Map();
  const add = (folder: string) => {
    for (const entry of readdirSync(DIST + folder, { withFileTypes: true })) {
      if (entry.isDirectory()) add(`${folder}${entry.name}/`);
      else files.set(folder + entry.name, readFileSync(DIST + folder + entry.name));
    }
  };
  add("");
  return files;
}

const nextName = (name: string) => name.replace(/\.(js|css)$/, "-next.$1");

/** The next version of the site, as a deploy would replace the files. */
function nextVersion(files: Files): Files {
  const names = Array.from(files.keys()).flatMap((file) => /^assets\/(.+\.(?:js|css))$/.exec(file)?.[1] ?? []);
  const anyName = new RegExp(names.map((name) => name.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|"), "g");
  return new Map(
    Array.from(files, ([file, body]): [string, Buffer] => {
      if (!/\.(html|js|css)$/.test(file)) return [file, body];
      const text = body.toString("utf8").replace(anyName, nextName);
      return [file.startsWith("assets/") ? nextName(file) : file, Buffer.from(file === "sw.js" ? text.replace('const VERSION = "', "$&next-") : text)];
    }),
  );
}

let server: Server;
let address: string;
/** What the site holds now, and what has been asked for since the last deploy. */
let site: Files;
let asked: string[] = [];
const deploy = (files: Files) => {
  site = files;
  asked = [];
};

test.beforeEach(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url!, "http://localhost").pathname;
    const file = path.startsWith(FOLDER) ? path.slice(FOLDER.length) || "index.html" : path;
    asked.push(file);
    const body = site.get(file);
    if (!body) return response.writeHead(404, { "content-type": "text/html" }).end(site.get("404.html") ?? "Not found");
    // The page for unknown addresses, asked for by name: some servers send it as a 404 all the same.
    response.writeHead(file === "404.html" ? 404 : 200, { "content-type": TYPES[file.split(".").pop()!], "cache-control": "max-age=600" }).end(body);
  });
  await new Promise<void>((listening) => server.listen(0, "localhost", listening));
  address = `http://localhost:${(server.address() as AddressInfo).port}${FOLDER}`;
});

test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((closed) => server.close(closed));
});

/** The script the open page runs, which says which version it is. */
const running = (page: Page) => page.evaluate(() => document.querySelector<HTMLScriptElement>("script[type=module]")!.src.split("/").pop()!);
const notice = (page: Page) => page.locator(".toast", { hasText: "A new version of ClassKernel Science is ready." });

/** Open the site for the first time, and wait until this browser has its offline copy. */
async function firstVisit(page: Page) {
  await page.goto(address);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  await expect(page.locator(".site-tool").first()).toBeVisible();
}

/** The ten minutes are over: the browser's own copies of the files are gone. */
async function tenMinutesLater(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
}

/** Another tab, which switches this browser to the version published by then. */
async function updateInAnotherTab(context: BrowserContext) {
  const other = await context.newPage();
  await other.goto(address);
  const before = await running(other);
  await notice(other).getByRole("button", { name: "Reload" }).click({ timeout: 15_000 });
  await expect.poll(() => running(other).catch(() => "")).toBe(nextName(before));
  await other.close();
}

/** Notes in the tab, over a reload, whether a tool ever says that it stopped working. */
const watchForBroken = (page: Page) =>
  page.addInitScript(() =>
    new MutationObserver(() => {
      if (document.body?.textContent?.includes("stopped working")) sessionStorage.setItem("broken", "yes");
    }).observe(document, { subtree: true, childList: true, characterData: true }),
  );
const saidBroken = (page: Page) => page.evaluate(() => sessionStorage.getItem("broken"));

test("an update minutes after a visit: Reload brings the new version, and it goes on opening", async ({ page }) => {
  const now = builtSite();
  deploy(now);
  await firstVisit(page);
  const before = await running(page);

  deploy(nextVersion(now));
  await page.reload();
  await expect(notice(page)).toBeVisible({ timeout: 15_000 });
  await notice(page).getByRole("button", { name: "Reload" }).click();
  await expect.poll(() => running(page).catch(() => "")).toBe(nextName(before));
  await expect(page.locator(".site-tool").first()).toBeVisible();

  await tenMinutesLater(page);
  await page.reload();
  await expect(page.locator(".site-tool").first()).toBeVisible();
  expect(await running(page)).toBe(nextName(before));
  await page.locator(".site-tool").filter({ has: page.getByText("Clock", { exact: true }) }).click();
  await expect(page.locator(".top-bar-title")).toHaveText("Clock");
  await expect(page.getByText("stopped working")).toHaveCount(0);
});

test("an update whose page isn't out yet: the version here stays, and the new one comes on a later visit", async ({ page }) => {
  const now = builtSite();
  const next = nextVersion(now);
  deploy(now);
  await firstVisit(page);
  const before = await running(page);

  // The new files are there, but the site still sends the old page.
  deploy(new Map(next).set("index.html", now.get("index.html")!));
  await page.reload();
  await expect.poll(() => asked, { timeout: 15_000 }).toContain("index.html");
  await page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration())!.installing);
  await expect(notice(page)).toHaveCount(0);
  expect(await running(page)).toBe(before);
  expect(asked.filter((file) => file.startsWith("assets/")), "nothing more is downloaded").toEqual([]);

  // Now the new page is out too.
  deploy(next);
  await page.reload();
  await expect(notice(page)).toBeVisible({ timeout: 15_000 });
  await notice(page).getByRole("button", { name: "Reload" }).click();
  await expect.poll(() => running(page).catch(() => "")).toBe(nextName(before));
  await expect(page.locator(".site-tool").first()).toBeVisible();
});

test("a tab left open while another one updates: a tool opens in the new version, and the work and the timer are still there", async ({ page, context }) => {
  await watchForBroken(page);
  const now = builtSite();
  deploy(now);
  await firstVisit(page);
  const before = await running(page);
  await openTool(page, "Test Timer");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await openTool(page, "Plot Data");
  await page.getByLabel("Title").fill("Force against extension");
  await home(page);

  deploy(nextVersion(now));
  await updateInAnotherTab(context);
  await tenMinutesLater(page);
  expect(await running(page)).toBe(before);
  await openTool(page, "Clock");
  await expect.poll(() => running(page).catch(() => "")).toBe(nextName(before));
  await expect(page.locator(".top-bar-title")).toHaveText("Clock");
  await expect(page.locator(".timer-mini")).toContainText("Reading time");
  await openTool(page, "Plot Data");
  await expect(page.getByLabel("Title")).toHaveValue("Force against extension");
  expect(await saidBroken(page)).toBeNull();
});

test("a tab left open while another one updates: its own Reload works too", async ({ page, context }) => {
  const now = builtSite();
  deploy(now);
  await firstVisit(page);
  const before = await running(page);
  deploy(nextVersion(now));
  await updateInAnotherTab(context);
  await notice(page).getByRole("button", { name: "Reload" }).click();
  await expect.poll(() => running(page).catch(() => "")).toBe(nextName(before));
  await expect(notice(page)).toHaveCount(0);
});

/** The ways someone may type or share the address of Clock, which is really …/#/clock. */
const WITHOUT_HASH = ["clock", "clock/", "tools/clock", "clock?from=notes"];

async function opensClock(page: Page, typed: string) {
  await page.goto(address + typed);
  await expect(page.locator(".top-bar-title"), typed).toHaveText("Clock");
  expect(page.url(), typed).toBe(`${address}#/clock`);
}

test("an address without the # opens the tool from the offline copy, with the network on and off", async ({ page }) => {
  deploy(builtSite());
  await firstVisit(page);
  for (const typed of WITHOUT_HASH) await opensClock(page, typed);
  await page.context().setOffline(true);
  await new Promise((closed) => {
    server.closeAllConnections();
    server.close(closed);
  });
  for (const typed of WITHOUT_HASH) await opensClock(page, typed);
  await page.goto(`${address}no-such-tool`);
  await expect(page.locator(".site-tool").first()).toBeVisible();
  await page.goto(`${address}notes.pdf`);
  await expect(page.getByRole("heading")).toHaveText("Page not found");
});

test("the notice stays until it is answered, and out of the way", async ({ page }) => {
  await page.clock.install();
  const now = builtSite();
  deploy(now);
  await firstVisit(page);
  deploy(nextVersion(now));

  // Left open. Someone comes back to it, within the hour and then after it.
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.clock.fastForward("50:00");
  await comeBack();
  await page.waitForTimeout(300);
  expect(asked, "it doesn't look more than once an hour").toEqual([]);
  await page.clock.fastForward("15:00");
  await comeBack();
  await expect(notice(page)).toBeVisible({ timeout: 15_000 });
  await page.clock.fastForward("30:00");
  await expect(notice(page)).toBeVisible();

  // A short message only covers it for a moment, and the class doesn't see it.
  await openTool(page, "Inclined Plane");
  await page.getByRole("switch", { name: "Explanations" }).click();
  await expect(page.locator(".toast")).toHaveText("Explanations hidden");
  await page.clock.fastForward("00:05");
  await expect(notice(page)).toBeVisible();
  await page.getByRole("button", { name: "Show to class" }).click();
  await expect(notice(page)).toBeHidden();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(notice(page)).toBeVisible();

  // On a phone it is above a running timer, not over it.
  await openTool(page, "Test Timer");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await home(page);
  await page.setViewportSize({ width: 390, height: 800 });
  const [message, timer] = [await notice(page).boundingBox(), await page.locator(".timer-mini").boundingBox()];
  expect(message!.y + message!.height).toBeLessThan(timer!.y);

  await notice(page).getByRole("button", { name: "Not now" }).click();
  await expect(notice(page)).toHaveCount(0);
});

test.describe("with no offline copy, such as in a private window", () => {
  test.use({ serviceWorkers: "block" });

  test("an address without the # opens the tool, and a file that isn't there says so", async ({ page }) => {
    deploy(builtSite());
    for (const typed of WITHOUT_HASH) await opensClock(page, typed);
    await page.goto(`${address}notes.pdf`);
    await expect(page.getByRole("heading")).toHaveText("Page not found");
    await expect(page.getByRole("link")).toHaveAttribute("href", FOLDER);
  });

  test("a page left open over an update: a tool opens in the new version", async ({ page }) => {
    await watchForBroken(page);
    const now = builtSite();
    deploy(now);
    await page.goto(address);
    const before = await running(page);
    deploy(nextVersion(now));
    await openTool(page, "Clock");
    await expect.poll(() => running(page).catch(() => "")).toBe(nextName(before));
    await expect(page.locator(".top-bar-title")).toHaveText("Clock");
    expect(await saidBroken(page)).toBeNull();
  });

  test("a tool whose code is missing for another reason says so after one reload", async ({ page }) => {
    const now = builtSite();
    deploy(new Map(Array.from(now).filter(([file]) => !file.startsWith("assets/ClockView"))));
    await page.goto(address);
    await openTool(page, "Clock");
    await expect(page.getByText("Clock stopped working")).toBeVisible();
    expect(asked.filter((file) => file === "index.html")).toHaveLength(2);
    await openTool(page, "Stopwatch");
    await expect(page.locator(".sw-panel")).toBeVisible();
  });
});
