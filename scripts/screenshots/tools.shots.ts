import { Locator, Page, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { expect, home, openTool, test } from "../../e2e/fixtures";
import { fakeTone, feel, headTo, swingTone, tiltTo } from "../../e2e/sensorFeeds";
import { ACCESS_KEY, PASSWORD_HASH } from "../../src/tools/access";

// Every picture in the tools guide (docs/tools-guide.md) and the README. The
// site is opened fresh, as the browser tests do; each tool is set up the way
// the guide describes it and photographed into docs/images/.

const OUT = fileURLToPath(new URL("../../docs/images/", import.meta.url));
const VIEW = { width: 1280, height: 800 };

/** Keep stray toasts out of the pictures. */
async function prep(page: Page) {
  await page.addStyleTag({ content: "html.no-toasts .toast{display:none!important}" });
  await page.evaluate(() => document.documentElement.classList.add("no-toasts"));
}

async function settle(page: Page, ms = 300) {
  // Park the pointer in a corner, so no hover styles or tooltips show.
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

/** Scroll a scrolling column back to the top. */
async function toTop(page: Page, selector = ".main-pane") {
  await page.locator(selector).first().evaluate((e) => (e.scrollTop = 0));
}

/** The whole window. */
async function shot(page: Page, name: string, ms?: number) {
  await settle(page, ms);
  await page.screenshot({ path: `${OUT}${name}.png` });
}

/** A close-up: the box around one or more elements, with a margin. */
async function shotOf(page: Page, targets: Locator | Locator[], name: string, pad = 8, ms?: number) {
  const list = Array.isArray(targets) ? targets : [targets];
  await list[0].scrollIntoViewIfNeeded();
  await settle(page, ms);
  const boxes = [];
  for (const l of list) {
    const b = await l.boundingBox();
    if (!b) throw new Error(`${name}: nothing to photograph`);
    boxes.push(b);
  }
  const vp = page.viewportSize() ?? VIEW;
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.min(vp.width, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
  const bottom = Math.min(vp.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
  await page.screenshot({ path: `${OUT}${name}.png`, clip: { x, y, width: right - x, height: bottom - y } });
}

/** Forget the unlock (as a first visit), or remember it again, and start the page afresh. */
async function setUnlocked(page: Page, unlocked: boolean) {
  await page.evaluate(([key, hash, on]) => (on ? localStorage.setItem(key, hash) : localStorage.removeItem(key)), [ACCESS_KEY, PASSWORD_HASH, unlocked] as const);
  await page.reload();
  await expect(page.locator(".site-tool").first()).toBeVisible();
  await prep(page);
}

test.describe("the front page, as a visitor first sees it", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the front page, and Log in", async ({ page }) => {
    await prep(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await shot(page, "home");
    await page.locator(".site-tool.is-locked", { hasText: "Circuits" }).click();
    await shotOf(page, page.locator(".modal"), "access-login", 12);
  });
});

test("the tools", async ({ page }) => {
  await prep(page);

  await openTool(page, "Test Timer");
  await shot(page, "test-timer-setup");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await page.waitForTimeout(2500);
  await shot(page, "test-timer-running");
  await home(page);
  await shotOf(page, page.locator(".mini-stack .timer-mini"), "timer-mini", 4);
  await page.locator(".timer-mini").getByRole("button", { name: "Open the test timer" }).click();
  await page.locator("main button", { hasText: "Stop" }).click();

  await openTool(page, "Clock");
  await page.locator(".clock-toolbar button", { hasText: "Analog" }).click();
  await shot(page, "clock-analog");
  await page.locator(".clock-toolbar button", { hasText: "Digital" }).click();
  await shot(page, "clock-digital", 800);

  await openTool(page, "Stopwatch");
  await page.locator("main .sw-main").click();
  await page.waitForTimeout(1300);
  await page.locator("main button", { hasText: "Lap" }).click();
  await page.waitForTimeout(1100);
  await page.locator("main button", { hasText: "Lap" }).click();
  await page.waitForTimeout(1500);
  await page.locator("main button", { hasText: "Lap" }).click();
  await page.waitForTimeout(600);
  await page.locator("main .sw-main").click();
  await shot(page, "stopwatch");

  await openTool(page, "Graph Paper");
  await shot(page, "graph-paper", 800);

  await openTool(page, "Plot Data");
  await page.getByLabel("Title", { exact: true }).fill("Force vs extension of a spring");
  await page.getByLabel("x-axis", { exact: true }).fill("Extension");
  await page.getByLabel("x unit", { exact: true }).fill("m");
  await page.getByLabel("y-axis", { exact: true }).fill("Force");
  await page.getByLabel("y unit", { exact: true }).fill("N");
  const readings: Array<[string, string]> = [
    ["0", "0"],
    ["0,02", "1,1"],
    ["0,04", "2,0"],
    ["0,06", "3,1"],
    ["0,08", "3,9"],
    ["0,10", "5,1"],
  ];
  const rows = page.locator("main .pg-table tbody tr");
  for (const [i, [x, y]] of readings.entries()) {
    await rows.nth(i).locator("input").nth(0).fill(x);
    await rows.nth(i).locator("input").nth(1).fill(y);
  }
  await toTop(page, ".pg-controls");
  await shot(page, "practical-graph", 800);

  await openTool(page, "Kinematic Graphs");
  await shot(page, "motion-graph", 800);

  await openTool(page, "Free-Body Diagrams");
  await page.getByRole("button", { name: "Memo: with values" }).click();
  await toTop(page, ".fb-controls");
  await shot(page, "free-body", 800);
  // Two blocks joined by a string: tension and friction both point left on the 5 kg block, side by side from a bigger dot.
  await page.getByLabel("Set-up").selectOption("two-blocks");
  await shotOf(page, page.locator(".fb-canvas"), "free-body-two-blocks", 8, 600);

  await openTool(page, "Energy Profiles");
  await page.getByLabel("Catalysed path (dashed)").check();
  await toTop(page, ".ep-controls");
  await shot(page, "energy-profile", 800);

  await openTool(page, "Question Variants");
  await toTop(page, ".qv-controls");
  await shot(page, "question-variants", 800);

  await openTool(page, "Inclined Plane");
  await page.getByLabel("Example").selectOption("pulled-angle");
  await toTop(page, ".sl-controls");
  await shot(page, "slope-simulator", 800);

  await openTool(page, "Collisions");
  await page.getByLabel("Example").selectOption("given-bounce");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible({ timeout: 15_000 });
  await toTop(page, ".sim-controls");
  await page.locator(".sim-main").evaluate((e) => (e.scrollTop = 40));
  await shot(page, "collisions", 400);

  await openTool(page, "Trampoline");
  await page.getByLabel("When the teddy is let go").selectOption("leave");
  await page.getByRole("button", { name: "Real time" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible({ timeout: 15_000 });
  await toTop(page, ".sim-controls");
  await shot(page, "trampoline", 400);

  await openTool(page, "AC Generator");
  await page.getByRole("button", { name: "Turn it" }).click();
  await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Compare at half speed" }).click();
  await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 10_000 });
  await toTop(page, ".gen-controls");
  await page.locator(".gen-main").evaluate((e) => (e.scrollTop = 330));
  await shot(page, "generator", 400);

  await openTool(page, "Faraday's Law");
  await shot(page, "induction", 800);

  await openTool(page, "Circuits");
  await page.getByLabel("Example circuit").selectOption("series-parallel-lamps");
  await toTop(page, ".cb-controls");
  await shot(page, "circuit-builder", 1200);
  // Five minutes after switch-on, at a hundred times the speed: the resistors in their heat colours, and the Heat panel.
  await page.getByLabel("Example circuit").selectOption("heating");
  await page.getByRole("button", { name: "×100", exact: true }).click();
  await expect(page.locator(".cb-time .cb-clock")).toHaveText(/^t = [3-9]\d\d s$/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator(".cb-controls").evaluate((e) => (e.scrollTop = 266));
  await shot(page, "circuit-builder-heat", 300);

  await openTool(page, "Photoelectric Effect");
  await page.getByLabel("Compare with").selectOption("zinc");
  await page.waitForTimeout(1500);
  await toTop(page, ".sim-controls");
  await page.locator(".sim-main").evaluate((e) => (e.scrollTop = 60));
  await shot(page, "photoelectric", 300);
  await page.getByRole("button", { name: "Emission spectra" }).click();
  for (const [from, to] of [["5", "2"], ["4", "2"], ["2", "1"], ["4", "3"], ["3", "2"]]) {
    await page.getByLabel("From level").selectOption(from);
    await page.getByLabel("To level").selectOption(to);
    await page.getByRole("button", { name: "Fall", exact: true }).click();
  }
  await page.waitForTimeout(1300);
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "emission-spectra", 300);

  // Three charges at right angles (the tool's first set-up): the vectors added tail to head, and the memo.
  await openTool(page, "Fields");
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "fields", 300);
  const fieldNotes = page.locator(".sim-notes");
  await shotOf(page, [fieldNotes.locator("h3", { hasText: "The memo" }), fieldNotes.locator(".sim-steps").first()], "fields-memo", 8, 300);
  // Mars, with the object one radius up: twice as far from the centre, a quarter of g.
  await page.getByRole("button", { name: "Gravitational", exact: true }).click();
  await page.getByLabel("The set-up").first().selectOption("planet");
  await page.getByLabel("The planet").selectOption("mars");
  await page.getByLabel("Height above the surface in km", { exact: true }).fill("3400");
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "fields-planet", 300);

  await openTool(page, "Collision Theory");
  await page.getByRole("button", { name: "×8" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Keep this run and start again" }).click();
  await page.getByLabel("Temperature in °C").fill("75");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Pause" }).click();
  await toTop(page, ".sim-controls");
  await page.locator(".sim-main").evaluate((e) => (e.scrollTop = 250));
  await shot(page, "reaction-rates", 300);

  await openTool(page, "Chemical Equilibrium");
  await page.getByRole("button", { name: "Skip to equilibrium" }).click();
  await page.getByRole("button", { name: "Add 0,02 mol" }).click();
  await page.getByRole("button", { name: "Skip to equilibrium" }).click();
  await page.getByRole("button", { name: "Halve the volume" }).click();
  await page.getByRole("button", { name: "Skip to equilibrium" }).click();
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "chemical-equilibrium", 300);
  const notes = page.locator(".sim-notes");
  await shotOf(page, [notes.locator("h3", { hasText: "Change 2" }), notes.locator(".ce-change").first()], "chemical-equilibrium-notes", 8, 300);
  await shotOf(page, notes.locator(".ce-memo"), "chemical-equilibrium-memo", 8, 300);

  await openTool(page, "Galvanic Cells");
  await page.waitForTimeout(1500);
  await shot(page, "galvanic-cell", 800);

  await openTool(page, "Electrolytic Cells");
  await page.getByLabel("Set-up").selectOption("brine");
  await page.getByRole("button", { name: "×600" }).click();
  await page.getByRole("button", { name: "Switch on" }).click();
  await shot(page, "electrolytic-cell", 1000);
  await page.getByRole("button", { name: "Switch off" }).click();

  // The particle model: the three states with the forces and one particle's path; water heated until it boils;
  // two gases mixing at 25 °C and 80 °C; the NH₃ and HCl tube; the syringe pushed in to half.
  await openTool(page, "Particle Model");
  await page.getByLabel("Trace one particle").check();
  await page.getByLabel("Show the forces between the particles").check();
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Pause" }).click();
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "particle-model", 300);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Heating and cooling" }).click();
  await page.getByRole("button", { name: "×60", exact: true }).click();
  await page.getByRole("button", { name: "Start as a solid" }).click();
  await page.waitForTimeout(5500);
  await page.getByRole("button", { name: "Pause" }).click();
  await shot(page, "particle-model-heating", 300);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Diffusion" }).click();
  await page.getByRole("button", { name: "×4", exact: true }).click();
  await page.getByRole("button", { name: "Lift the partition" }).click();
  await page.waitForTimeout(7000);
  // The next run starts from the same place and waits: set the temperature, then lift the partition.
  await page.getByRole("button", { name: "Keep to compare" }).click();
  await page.getByLabel("Temperature in °C").fill("80");
  await page.getByRole("button", { name: "Lift the partition" }).click();
  await page.waitForTimeout(7000);
  await page.getByRole("button", { name: "Pause" }).click();
  await shot(page, "particle-model-diffusion", 300);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByLabel("The set-up").selectOption("tube");
  await page.getByLabel("Temperature in °C").fill("25");
  await expect(page.locator(".sim-readout", { hasText: "The white ring" })).toContainText("cm from the NH₃ end", { timeout: 40_000 });
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Pause" }).click();
  await shotOf(page, page.locator(".sim-board"), "particle-model-tube", 8, 300);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Gas pressure" }).click();
  await page.waitForTimeout(4000);
  await page.getByLabel("Volume in cm³").fill("50");
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Pause" }).click();
  await shot(page, "particle-model-pressure", 300);

  await openTool(page, "Periodic Table");
  await shot(page, "periodic-table", 400);
  await page.locator(".pt-cell[data-z='26']").click();
  await shot(page, "periodic-table-element", 400);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.locator("main .md-tab", { hasText: "Substances & bonds" }).click();
  await page.locator("main .seg button", { hasText: /^Organic$/ }).click();
  await page.getByRole("option", { name: "CH₃COOH Ethanoic acid", exact: true }).click();
  await shot(page, "substances", 400);
  await page.locator("main .md-tab", { hasText: "Polyatomic ions" }).click();
  await page.locator(".ion-card[data-ion='nitrate']").click();
  await shot(page, "polyatomic-ions", 400);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.locator("main .md-tab", { hasText: "Equations" }).click();
  await page.locator("main .chip", { hasText: "Permanganate and iron(II)" }).click();
  await shot(page, "equations", 400);

  await openTool(page, "pH Curves");
  await page.getByLabel("Solution in the flask").selectOption("ch3cooh");
  for (let i = 0; i < 5; i++) await page.locator(".ti-add button", { hasText: "+5,00" }).click();
  await page.locator(".ti-add button", { hasText: "+0,50" }).click();
  await page.waitForTimeout(600);
  await shot(page, "titration", 600);

  await openTool(page, "Noise Meter");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await expect(page.locator(".nm-reading")).toContainText(/\d/, { timeout: 10_000 });
  await page.waitForTimeout(3000);
  await shot(page, "noise-meter");
  await page.getByRole("button", { name: "Show to class" }).click();
  await shot(page, "noise-meter-class-view", 600);
  await page.getByRole("button", { name: "Back to the controls" }).click();
  await home(page);
  await shotOf(page, page.locator(".mini-stack .noise-mini"), "noise-mini", 4);
  await page.locator(".noise-mini").getByRole("button", { name: "Stop listening" }).click();
});

test("the new simulations, and teacher mode", async ({ page }) => {
  await prep(page);

  // Limiting reactants: Mg with HCl in grams, reacted; the rowing crews built; and teacher mode's side panel.
  await openTool(page, "Limiting Reactants");
  await page.getByRole("button", { name: "Rowing crews" }).click();
  await page.getByRole("group", { name: "Which runs out first?" }).getByRole("button", { name: "Oars" }).click();
  await page.getByRole("button", { name: "Build the crews" }).click();
  await expect(page.locator(".sim-readout", { hasText: "Crews made" })).toContainText("3", { timeout: 10_000 });
  await shotOf(page, page.locator(".sim-board"), "limiting-reactants-rowing", 8, 400);
  await page.getByRole("button", { name: "Reactions" }).click();
  await page.getByLabel("The reaction").selectOption("magnesium");
  await page.getByRole("button", { name: "Grams", exact: true }).click();
  await page.getByLabel("Mg in g", { exact: true }).fill("12");
  await page.getByLabel("HCl in g", { exact: true }).fill("29,2");
  await page.getByRole("group", { name: "Which runs out first?" }).getByRole("button", { name: "HCl" }).click();
  await page.getByRole("button", { name: "React", exact: true }).click();
  await expect(page.locator(".sim-readout", { hasText: "Limiting reactant" })).toContainText("HCl", { timeout: 10_000 });
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "limiting-reactants", 400);
  await page.getByRole("button", { name: "Show to class" }).click();
  await page.getByRole("button", { name: "Side panel" }).click();
  await shot(page, "teacher-mode-side", 600);
  await page.getByRole("button", { name: "Close teacher mode" }).click();

  // The DC motor running, with the right-hand rule; then teacher mode's floating panels on the speed graph.
  await openTool(page, "DC Motor");
  await page.getByText("Show a hand rule").click();
  await page.getByRole("button", { name: "Close the switch" }).click();
  await page.waitForTimeout(4000);
  await toTop(page, ".sim-controls");
  await toTop(page, ".sim-main");
  await shot(page, "dc-motor", 300);
  await page.getByText("Back emf", { exact: true }).click();
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Speed–time" }).click();
  await page.getByRole("button", { name: "Show to class" }).click();
  await page.getByRole("button", { name: "Floating" }).click();
  await page.getByRole("button", { name: "Close the switch" }).click();
  await page.waitForTimeout(7000);
  await shot(page, "teacher-mode-floating", 300);
  await page.getByRole("button", { name: "Side panel" }).click();
  await page.getByRole("button", { name: "Close teacher mode" }).click();
  await page.getByRole("button", { name: "Open the switch" }).click();

  // Gas Laws: Charles' law, six readings with small errors, and the V–θ line back to absolute zero.
  await openTool(page, "Gas Laws");
  await page.getByRole("button", { name: "Charles' law" }).click();
  await page.getByText("Small errors in the readings", { exact: false }).click();
  for (const t of ["0", "20", "40", "60", "80", "100"]) {
    await page.getByLabel("Water bath, θ in °C").fill(t);
    await page.getByRole("button", { name: "Record a reading" }).click();
  }
  await page.getByLabel("Water bath, θ in °C").fill("50");
  // Tall enough for the apparatus and the whole graph.
  await page.setViewportSize({ width: VIEW.width, height: 1250 });
  await shotOf(page, page.locator(".sim-board"), "gas-laws", 8, 400);
  await page.setViewportSize(VIEW);
  await page.getByText("Small errors in the readings", { exact: false }).click();
  await page.getByRole("button", { name: "Boyle's law" }).click();

  // Molecular Shape: water, held still, with its lone pairs, bond dipoles and net dipole.
  await openTool(page, "Molecular Shape");
  await page.getByLabel("Spin the model").uncheck();
  await page.getByRole("button", { name: "Reset the view" }).click();
  await page.getByLabel("The molecule").selectOption("h2o");
  await page.setViewportSize({ width: VIEW.width, height: 1150 });
  await shotOf(page, page.locator(".sim-board"), "molecular-shape", 8, 400);
  await page.setViewportSize(VIEW);
  await page.getByLabel("Spin the model").check();

  // Energy on a Track: G12 with friction, run until the cart comes to rest, on the energy–time graph.
  await openTool(page, "Energy on a Track");
  await page.getByRole("button", { name: "G12: with friction" }).click();
  await page.getByLabel("Friction, μ in").fill("0,2");
  await page.getByLabel("Friction, μ in").blur();
  await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Energy–time" }).click();
  await page.getByRole("button", { name: "Let go" }).click();
  await expect(page.getByRole("button", { name: "Let go" })).toBeVisible({ timeout: 20000 });
  await page.setViewportSize({ width: VIEW.width, height: 1250 });
  await shotOf(page, page.locator(".sim-board"), "energy-track", 8, 400);
  await page.setViewportSize(VIEW);
  await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Energy bars" }).click();
  await page.getByRole("button", { name: "G10: no friction" }).click();

  await openTool(page, "Refraction and TIR");
  await page.getByLabel("Angle of incidence in °").fill("50");
  await page.getByLabel("Angle of incidence in °").blur();
  await page.setViewportSize({ width: VIEW.width, height: 1250 });
  await shotOf(page, page.locator(".sim-board"), "refraction", 8, 400);
  await page.setViewportSize(VIEW);
  await page.getByLabel("Angle of incidence in °").fill("40");
  await page.getByLabel("Angle of incidence in °").blur();

  await openTool(page, "Wave Machine");
  await page.getByRole("group", { name: "The wave machine" }).getByRole("button", { name: "Pulses" }).click();
  await page.getByLabel("The right pulse's amplitude in").fill("-0,3");
  await page.getByLabel("The right pulse's amplitude in").blur();
  await page.getByRole("button", { name: "Send both" }).click();
  // Halfway through overlapping: the pulses meet in the middle 3 s after they're sent.
  await page.waitForTimeout(2800);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.setViewportSize({ width: VIEW.width, height: 1250 });
  await shotOf(page, page.locator(".sim-board"), "wave-machine", 8, 400);
  await page.setViewportSize(VIEW);
  await page.getByLabel("The right pulse's amplitude in").fill("0,3");
  await page.getByLabel("The right pulse's amplitude in").blur();
  await page.getByRole("group", { name: "The wave machine" }).getByRole("button", { name: "Waves", exact: true }).click();
});

test("the phone-sensor tools", async ({ page }) => {
  // Made-up readings stand in for a phone's sensors (e2e/sensorFeeds.ts), and a tone for the microphone.
  await fakeTone(page);
  await page.reload();
  await prep(page);
  const start = () => page.getByRole("button", { name: "Start", exact: true }).click();
  const big = page.locator(".sensor-big");

  // Three trials of the friction practical, the phone still on the ramp.
  await openTool(page, "Tilt Meter");
  await start();
  for (const deg of [23.6, 24.8, 24.1]) {
    await tiltTo(page, deg);
    await expect(big).toHaveText(`${String(deg).replace(".", ",")}°`);
    await page.getByRole("button", { name: "Keep this trial" }).click();
  }
  await tiltTo(page, 18.4);
  await expect(big).toHaveText("18,4°");
  await shot(page, "tilt-meter", 400);
  await page.getByRole("button", { name: "Stop" }).click();

  // A ride up in a lift: speeding up, steady, slowing down.
  await openTool(page, "Motion Sensor");
  await start();
  for (const [g, ms] of [[9.8, 1500], [11.0, 2000], [9.8, 3000], [8.6, 2000], [9.8, 1500]]) {
    await feel(page, g, 0.15);
    await page.waitForTimeout(ms);
  }
  await page.getByRole("button", { name: "Stop" }).click();
  await shot(page, "motion-sensor", 400);

  // Oersted: zeroed under the wire, then the current switched on.
  await openTool(page, "Magnetic Compass");
  await start();
  await headTo(page, 2);
  await expect(page.locator(".mc-reading")).toHaveText("2°");
  await page.getByRole("button", { name: "Set zero" }).click();
  await headTo(page, 36);
  await expect(page.locator(".mc-swing-reading")).toHaveText("34° anticlockwise");
  await shot(page, "magnetic-compass", 400);
  await page.getByRole("button", { name: "Stop" }).click();

  // A buzzer at rest, then swung round at 10 m·s⁻¹.
  await openTool(page, "Pitch Meter");
  await start();
  await expect(page.locator(".pm-reading")).toContainText("Hz");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Measure the source at rest" }).click();
  await expect(page.locator(".pm-line").first()).toContainText("At rest");
  await page.getByRole("button", { name: "Reset the highest and lowest" }).click();
  await swingTone(page, 10, 6);
  await page.waitForTimeout(6300);
  await page.getByRole("button", { name: "Stop" }).click();
  await toTop(page, ".sensor-tool");
  await shot(page, "pitch-meter", 400);
  await shotOf(page, page.locator(".panel", { has: page.getByRole("heading", { name: "The Doppler sums" }) }), "pitch-meter-sums", 8, 300);
});

test.describe("on a phone", () => {
  // An iPhone 13's screen, at its own pixel density so the README's pictures are sharp.
  test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent });

  test("the phone pictures", async ({ page }) => {
    // The front page as a visitor first sees it; then unlocked, for the tools.
    await setUnlocked(page, false);
    await shot(page, "phone-home");
    await setUnlocked(page, true);
    await openTool(page, "Periodic Table");
    // The table's top just under the tabs held at the top of the page.
    await page.locator(".pt-grid.full").evaluate((grid) => {
      const pane = document.querySelector(".main-pane")!;
      pane.scrollTop += grid.getBoundingClientRect().top - pane.getBoundingClientRect().top - 60;
    });
    await shot(page, "phone-periodic-table", 400);
    await openTool(page, "Photoelectric Effect");
    await page.locator(".photoelectric").evaluate((e) => (e.scrollTop = 200));
    await shot(page, "phone-photoelectric", 1200);
    await openTool(page, "Tilt Meter");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await tiltTo(page, 24.3);
    await expect(page.locator(".sensor-big")).toHaveText("24,3°");
    await shot(page, "phone-tilt-meter", 400);
  });
});
