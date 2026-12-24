import { Page, expect, test as base } from "@playwright/test";
import { ALL_TOOLS } from "./fixtures";

// The site: the tools grouped on the front page, each at an address of its
// own, in navy and gold.

const SITE = "./";
const WEB_TOOLS = ALL_TOOLS;

/** Fails a test if anything reaches the browser console as an error. */
const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await use(page);
    expect(errors, "errors in the browser console").toEqual([]);
  },
});

const title = (page: Page) => page.locator(".top-bar-title");
const overline = (page: Page) => page.locator(".site-overline");
const hash = (page: Page) => page.evaluate(() => location.hash);
const tools = (page: Page) => page.locator(".site-tool");

test("lists every tool, under the site's name", async ({ page }) => {
  await page.goto(SITE);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await expect(tools(page).filter({ hasText: "dashboards" })).toHaveCount(0);
  await expect(tools(page).filter({ hasText: "Parent reports" })).toHaveCount(0);
  await expect(page).toHaveTitle("ClassKernel Science");
  await expect(overline(page)).toHaveText("science tools");
  await expect(title(page)).toHaveText("ClassKernel");
});

test("a shared link has a title, a sentence and a picture, which is the site's own icon", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-ZA");
  const live = "https://kurthilder.github.io/ClassKernel-Science/";
  const tag = (name: string) => page.locator(`meta[property="og:${name}"]`);
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", live);
  await expect(tag("url")).toHaveAttribute("content", live);
  await expect(tag("title")).toHaveAttribute("content", "ClassKernel Science");
  await expect(tag("description")).toHaveAttribute("content", /simulations/);
  const picture = (await tag("image").getAttribute("content"))!;
  expect(picture.startsWith(live)).toBe(true);
  const icon = await page.request.get(SITE + picture.slice(live.length));
  expect(icon.headers()["content-type"]).toBe("image/png");
});

test("the header's two lines are in Roboto Mono, the same size, on the front page and in a tool", async ({ page }) => {
  await page.goto(SITE);
  const look = () =>
    page.evaluate(() =>
      [".site-overline", ".top-bar-title"].map((sel) => {
        const css = getComputedStyle(document.querySelector(sel)!);
        return { font: css.fontFamily.split(",")[0].replace(/"/g, ""), size: css.fontSize };
      }),
    );
  for (const where of ["front page", "a tool"]) {
    if (where === "a tool") await page.goto(`${SITE}#/clock`);
    await expect(title(page)).toHaveText(where === "a tool" ? "Clock" : "ClassKernel");
    const [over, name] = await look();
    expect(over.font, where).toBe("Roboto Mono");
    expect(name.font, where).toBe("Roboto Mono");
    expect(over.size, where).toBe(name.size);
  }
  // The font is the site's own copy, and arrives (once the page's fonts have loaded: on a busy
  // machine the check can otherwise come before the download finishes).
  expect(await page.evaluate(async () => (await document.fonts.ready).check('500 18px "Roboto Mono"'))).toBe(true);
});

test("a line says the site is opening until its code arrives, and then goes", async ({ page }) => {
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/assets/index-*.js", async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(SITE, { waitUntil: "commit" });
  const line = page.getByText("Opening ClassKernel Science…");
  await expect(line).toBeVisible();
  arrive();
  await expect(tools(page).first()).toBeVisible();
  await expect(line).toHaveCount(0);
});

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the page says that it needs it, and not that it is opening", async ({ page }) => {
    await page.goto(SITE);
    await expect(page.locator("noscript p", { hasText: "ClassKernel Science needs JavaScript." })).toBeVisible();
    await expect(page.getByText("Opening ClassKernel Science…")).toBeHidden();
  });
});

test("the footer says the code is open source under the MIT licence, with links to it on GitHub", async ({ page }) => {
  await page.goto(SITE);
  const foot = page.locator(".site-foot");
  await expect(foot.getByRole("link", { name: "MIT licence" })).toHaveAttribute(
    "href",
    "https://github.com/KurtHilder/ClassKernel-Science/blob/main/LICENSE",
  );
  await expect(foot.getByRole("link", { name: "Source code on GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/KurtHilder/ClassKernel-Science",
  );
});

test("the footer says which pull request the site was published from, and when, with a link to it", async ({ page }) => {
  // As it is built from a merge on GitHub, whatever this build is from.
  await page.route("**/", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<meta name="site-version" content=")[^"]*/, "$1#32 2026-12-22");
    await route.fulfill({ response, body });
  });
  await page.goto(SITE);
  const foot = page.locator(".site-foot");
  await expect(foot).toContainText("Source code on GitHub · Version: PR #32, 22 Dec 2026");
  await expect(foot.getByRole("link", { name: "PR #32" })).toHaveAttribute("href", "https://github.com/KurtHilder/ClassKernel-Science/pull/32");
});

test("the front page groups the tools: Classroom, Assessment Tools, Physics, Chemistry, Phone Sensors", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Classroom", "Assessment Tools", "Physics", "Chemistry", "Phone Sensors"]);
  const group = (name: string) => page.getByRole("region", { name }).locator(".site-tool-name");
  await expect(group("Classroom")).toHaveText(["Test Timer", "Clock", "Stopwatch", "Noise Meter"]);
  await expect(group("Assessment Tools")).toHaveText(["Graph Paper", "Plot Data", "Kinematic Graphs", "Free-Body Diagrams", "Energy Profiles", "Question Variants"]);
  await expect(group("Physics")).toContainText(["Inclined Plane", "Collisions", "AC Generator", "Circuits", "Fields"]);
  await expect(group("Chemistry")).toContainText(["Periodic Table", "Collision Theory", "Chemical Equilibrium", "pH Curves", "Galvanic Cells"]);
  await expect(group("Phone Sensors")).toHaveText(["Tilt Meter", "Motion Sensor", "Magnetic Compass", "Pitch Meter"]);
  // Every tool is in view at once on a classroom screen.
  for (const row of await tools(page).all()) await expect(row).toBeInViewport();
});

test("on a 1366 px laptop, every tool's and group's line fits on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(SITE);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await page.evaluate(() => document.fonts.ready);
  const wrapped = await page.evaluate(() =>
    [...document.querySelectorAll(".site-tool-tagline, .site-group-head p")]
      .filter((el) => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight) * 1.5)
      .map((el) => el.textContent),
  );
  expect(wrapped).toEqual([]);
});

test("the site is in navy and gold", async ({ page }) => {
  await page.goto(SITE);
  expect(await page.evaluate(() => document.documentElement.dataset.palette)).toBe("navy");
  await expect(page.locator(".site-bar")).toHaveCSS("background-color", "rgb(50, 50, 118)");
  await expect(page.locator(".site-bar")).toHaveCSS("border-bottom-color", "rgb(209, 173, 83)");
});

test("Dark darkens the site and is remembered by this browser; Match this device follows the device", async ({ page }) => {
  await page.goto(SITE);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const colours = page.getByRole("group", { name: "Colours" });
  expect(await theme()).toBe("light");
  await colours.getByRole("button", { name: "Dark" }).click();
  expect(await theme()).toBe("dark");
  await page.reload();
  expect(await theme()).toBe("dark");

  await page.emulateMedia({ colorScheme: "light" });
  await colours.getByRole("button", { name: "Match this device" }).click();
  expect(await theme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(theme).toBe("dark");

  // Printing is always in the light colours.
  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--md-primary").trim())).toBe("#323276");
});

test("every tool opens at its own address, under its group's name, and Back returns to it", async ({ page }) => {
  await page.goto(SITE);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  const ids = await tools(page).evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tool")));
  expect([...ids].sort()).toEqual([...WEB_TOOLS].sort());
  for (const id of ids) {
    const row = page.locator(`.site-tool[data-tool="${id}"]`);
    const name = await row.locator(".site-tool-name").innerText();
    const group = await row.locator("xpath=ancestor::section").locator("h2").innerText();
    await row.click();
    await expect(title(page)).toHaveText(name);
    await expect(page.locator(".site-overline")).toHaveText(group, { ignoreCase: true });
    expect(await hash(page)).toBe(`#/${id}`);
    await expect(page.locator(".plugin-loading")).toHaveCount(0);
    await expect(page.getByText("stopped working")).toHaveCount(0);
    await page.getByRole("button", { name: "Back to all tools" }).click();
    await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
    expect(await hash(page)).toBe("");
    // Back on the front page beside the tool just closed.
    await expect(row).toBeFocused();
  }
});

test("finds a tool by its topic: Enter opens the only match, Escape shows them all again", async ({ page }) => {
  await page.goto(SITE);
  const search = page.getByRole("searchbox", { name: "Find a tool" });
  await expect(search).toBeVisible();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("Nernst");
  await expect(tools(page)).toHaveCount(1);
  await expect(tools(page)).toHaveText(/Galvanic Cells/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Chemistry"]);
  await search.press("Escape");
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await search.fill("momentum");
  await expect(tools(page).filter({ hasText: "Collisions" })).toHaveCount(1);
  await search.fill("no such topic");
  await expect(tools(page)).toHaveCount(0);
  await expect(page.getByText("No tool matches")).toBeVisible();
  await page.getByRole("button", { name: "show all the tools" }).click();
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await search.fill("pH");
  await search.fill("titration");
  await search.press("Enter");
  await expect(title(page)).toHaveText("pH Curves");
  expect(await hash(page)).toBe("#/ph-curves");
});

test("a tool's address opens it directly, and Back and Forward move between the list and the tool", async ({ page }) => {
  await page.goto(`${SITE}#/galvanic-cells`);
  await expect(title(page)).toHaveText("Galvanic Cells");
  await expect(page).toHaveTitle("Galvanic Cells — ClassKernel Science");
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(title(page)).toHaveText("ClassKernel");
  await page.goBack();
  await expect(title(page)).toHaveText("Galvanic Cells");
  await page.goForward();
  await expect(title(page)).toHaveText("ClassKernel");
});

test("arriving by a tool's address adds nothing to the history: Back leaves the site", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto(`${SITE}#/clock`);
  await expect(title(page)).toHaveText("Clock");
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("a renamed tool's old address opens it at its new address, adding nothing to the history", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto(`${SITE}#/titration`);
  await expect(title(page)).toHaveText("pH Curves");
  expect(await hash(page)).toBe("#/ph-curves");
  await page.goBack();
  expect(page.url()).toBe("about:blank");

  // An old address followed from inside the site (a link, or typed while a tool is open).
  await page.goto(`${SITE}#/clock`);
  await page.evaluate(() => (location.hash = "#/slope-simulator"));
  await expect(title(page)).toHaveText("Inclined Plane");
  expect(await hash(page)).toBe("#/inclined-plane");
  await page.goBack();
  await expect(title(page)).toHaveText("Clock");
});

// As the front page first appears, the site is still starting to follow its address. A change in the
// moments just after used to be missed, or written over with the front page's own address.
for (const moment of ["at once", "in the next task", "in the next frame"]) {
  test(`an address changed as the front page appears, ${moment}, opens its tool`, async ({ page }) => {
    await page.addInitScript((moment) => {
      const change = () => {
        location.hash = "#/stopwatch";
      };
      new MutationObserver((_changes, observer) => {
        if (!document.querySelector(".site-tool")) return;
        observer.disconnect();
        if (moment === "at once") change();
        else if (moment === "in the next task") setTimeout(change, 0);
        else requestAnimationFrame(change);
      }).observe(document, { childList: true, subtree: true });
    }, moment);
    await page.goto(SITE);
    await expect(title(page)).toHaveText("Stopwatch");
    expect(await hash(page)).toBe("#/stopwatch");
  });
}

test("an address that names no tool, or one of ClassKernel's class-record tools, shows the list", async ({ page }) => {
  await page.goto(`${SITE}#/class-dashboards`);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  await page.goto(`${SITE}#/no-such-tool`);
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
});

test("a damaged address shows the list, and an untidy one opens its tool at its proper address", async ({ page }) => {
  // By way of an empty page: otherwise only the end of the address changes, and the site isn't loaded again.
  const open = async (address: string) => {
    await page.goto("about:blank");
    await page.goto(SITE + address);
  };
  for (const damaged of ["#/100%", "#/circuits%"]) {
    await open(damaged);
    await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
  }
  for (const untidy of ["#/CIRCUITS", "#/circuits/", "#/circuits?x=1"]) {
    await open(untidy);
    await expect(title(page)).toHaveText("Circuits");
    expect(await hash(page)).toBe("#/circuits");
  }
  // The same when the address is changed in the open page.
  await page.evaluate(() => (location.hash = "#/100%"));
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
});

// Without the check for errors in the console: this one is meant to be there.
base("if the site itself stops, it says so and leads back to the tools", async ({ page }) => {
  await page.addInitScript(() => {
    // What Safari does to a page that changes its address too often.
    history.pushState = () => {
      throw new DOMException("Attempt to use history.pushState() more than 100 times per 30 seconds", "SecurityError");
    };
  });
  await page.goto(`${SITE}#/clock`);
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(page.getByRole("alert")).toContainText("Something went wrong");
  await page.getByRole("button", { name: "Back to all the tools" }).click();
  await expect(tools(page)).toHaveCount(WEB_TOOLS.length);
});

test("the test timer's presets are remembered by the browser", async ({ page }) => {
  await page.goto(`${SITE}#/test-timer`);
  await page.getByRole("button", { name: "Save current settings" }).click();
  await page.locator(".modal input").fill("Physics P1");
  await page.locator(".modal button.primary").click();
  await expect(page.locator("main select option", { hasText: "Physics P1" })).toHaveCount(1);
  await page.reload();
  await expect(title(page)).toHaveText("Test Timer");
  await expect(page.locator("main select option", { hasText: "Physics P1" })).toHaveCount(1);
});

test("a running timer follows to the list as a pop-up that opens the timer again", async ({ page }) => {
  await page.goto(`${SITE}#/test-timer`);
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await page.getByRole("button", { name: "Back to all tools" }).click();
  await expect(page.locator(".timer-mini")).toBeVisible();
  await page.locator(".timer-mini").getByRole("button", { name: "Open the test timer" }).click();
  await expect(title(page)).toHaveText("Test Timer");
  expect(await hash(page)).toBe("#/test-timer");
});

test("Explanations: a switch in each simulation's header hides the notes under its settings, and the browser remembers it", async ({ page }) => {
  const SIMULATIONS = ["inclined-plane", "collisions", "trampoline", "ac-generator", "faradays-law", "circuits", "photoelectric-effect", "fields", "collision-theory", "chemical-equilibrium", "ph-curves", "galvanic-cells", "electrolytic-cells", "particle-model", "limiting-reactants", "dc-motor", "gas-laws", "molecular-shape", "energy-track", "refraction", "wave-machine"];
  const explanations = page.getByRole("switch", { name: "Explanations" });
  // The grey notes in the settings column, as they are seen.
  const shownNotes = page
    .locator(".plugin-body :is(.sim-controls, .sl-controls, .gen-controls, .cb-controls, .ti-controls, .gc-controls) p.muted:is(.sim-note, .sl-note, .gen-note, .cb-note, .gc-note, .ti-note)")
    .filter({ visible: true });

  // Not on the front page, nor on a tool that isn't a simulation.
  await page.goto(SITE);
  await expect(explanations).toHaveCount(0);
  await page.goto(`${SITE}#/stopwatch`);
  await expect(title(page)).toHaveText("Stopwatch");
  await expect(explanations).toHaveCount(0);

  await page.goto(`${SITE}#/galvanic-cells`);
  await expect(explanations).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Pick what goes in each beaker.", { exact: false })).toBeVisible();
  await explanations.click();
  await expect(explanations).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".toast")).toContainText("Explanations hidden");
  await expect(page.getByText("Pick what goes in each beaker.", { exact: false })).toBeHidden();

  // Off in every simulation. Left: the generator's note on its dashed graphs (it reports, not explains),
  // and the slope's note with its "Make it horizontal" button (a setting).
  for (const id of SIMULATIONS) {
    await page.goto(`${SITE}#/${id}`);
    await expect(explanations).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".plugin-body canvas, .plugin-body svg").first()).toBeVisible();
    if (id === "ac-generator") await expect(shownNotes).toHaveText(["Turn it first: then keep its graphs dashed, change something and turn it again."]);
    else if (id === "inclined-plane") await expect(shownNotes).toHaveText([/Make it horizontal$/]);
    else await expect(shownNotes, id).toHaveCount(0);
  }
  // The memo's notes stay.
  await page.goto(`${SITE}#/inclined-plane`);
  await expect(page.getByText("as on the data sheet. The free-body diagrams are drawn to scale.")).toBeVisible();
  // The mystery tube's answer stays too.
  await page.goto(`${SITE}#/photoelectric-effect`);
  await page.getByRole("button", { name: "Emission spectra" }).click();
  await page.getByRole("button", { name: "Element fingerprints" }).click();
  await page.getByRole("button", { name: "Mystery tube" }).click();
  await page.getByRole("button", { name: "Reveal" }).click();
  await expect(page.getByText(/The mystery tube is \w+: its lines match line for line\./)).toBeVisible();

  // Remembered; and back on.
  await page.reload();
  await expect(explanations).toHaveAttribute("aria-checked", "false");
  await explanations.click();
  await expect(page.locator(".toast")).toContainText("Explanations shown under the settings");
  await expect(shownNotes.first()).toBeVisible();
  await page.reload();
  await expect(explanations).toHaveAttribute("aria-checked", "true");
});
