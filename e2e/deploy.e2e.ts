import { Page, expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { Server, createServer } from "node:http";
import { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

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
  const anyName = new RegExp(names.map((name) => name.replace(/[.$]/g, "\\$&")).join("|"), "g");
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
    if (!body) return response.writeHead(404, { "content-type": "text/html" }).end("Not found");
    response.writeHead(200, { "content-type": TYPES[file.split(".").pop()!], "cache-control": "max-age=600" }).end(body);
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

test("an update minutes after a visit: Reload brings the new version, and it goes on opening", async ({ page, context }) => {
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

  // Once the ten minutes are over, the browser's own copies of the old files are gone as well.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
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
