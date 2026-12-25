import { Locator, Page } from "@playwright/test";
import { expect, home, openTool, test } from "./fixtures";

// The tools: each one opened from the front page and used.

/** Types in a number box as a person does: the old number selected, then key by key, then on to something else. */
async function typeIn(box: Locator, text: string) {
  await box.selectText();
  await box.press("Delete");
  await box.pressSequentially(text);
  await box.blur();
}

/** A number painted by a running picture catches up with its last frame a moment after the click that stops it. */
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test("test timer: start, pause, resume, the pop-up elsewhere, stop", async ({ page }) => {
  await openTool(page, "Test Timer");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await openTool(page, "Clock");
  await expect(page.locator(".mini-stack .timer-mini")).toBeVisible();
  await page.locator(".timer-mini").getByRole("button", { name: "Open the test timer" }).click();
  await expect(page.locator(".top-bar-title")).toHaveText("Test Timer");
  await page.locator("main button", { hasText: "Stop" }).click();
  await home(page);
  await expect(page.locator(".timer-mini")).toHaveCount(0);
});

test("test timer: a phase ends on time however late the page looks, and a reload doesn't stop the timer", async ({ page }) => {
  await page.addInitScript(() => {
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      document.documentElement.dataset.beeps = String(beeps() + 1);
      start.call(this, when);
    };
    const beeps = () => Number(document.documentElement.dataset.beeps ?? 0);
  });
  const beeps = () => page.evaluate(() => Number(document.documentElement.dataset.beeps ?? 0));
  const phase = page.locator(".timer-phase");
  const popUp = page.locator(".timer-mini");
  await page.clock.install({ time: new Date("2026-11-02T07:59:00") });
  await page.clock.pauseAt(new Date("2026-11-02T08:00:00"));
  await page.reload();

  // 10 minutes' reading and 40 minutes' writing from 08:00, on a laptop that sleeps until 08:30.
  await openTool(page, "Test Timer");
  await page.locator("main button.primary", { hasText: "Start" }).click();
  await expect(phase).toHaveText("Reading time");
  await page.clock.fastForward("30:00");
  await expect(phase).toHaveText("Writing time");
  await expect(page.locator(".timer-meta")).toContainText("ends at 08:50");
  expect(await beeps()).toBe(2);

  // Reloaded: still counting, on its own page and as the pop-up elsewhere; paused, it stays paused.
  await page.reload();
  await expect(phase).toHaveText("Writing time");
  await expect(page.locator(".timer-meta")).toContainText("ends at 08:50");
  await home(page);
  await popUp.getByRole("button", { name: "Pause" }).click();
  await page.reload();
  await expect(popUp).toContainText("20:00");
  await expect(popUp).toContainText("paused");
  await popUp.getByRole("button", { name: "Resume" }).click();

  // It ends while the page is away: no late chime, and "Time's up" is there until it is closed.
  await page.goto("about:blank");
  await page.clock.fastForward("25:00");
  await page.goto("./");
  await expect(popUp).toContainText("Time's up");
  expect(await beeps()).toBe(0);
  await popUp.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.locator(".site-tool").first()).toBeVisible();
  await expect(popUp).toHaveCount(0);

  // Stopped, it is gone after a reload too.
  await page.goto("./#/test-timer");
  await page.locator("main button", { hasText: "Stop" }).click();
  await page.reload();
  await expect(page.getByLabel("Writing time (min)")).toBeVisible();
});

test("clock and stopwatch", async ({ page }) => {
  await openTool(page, "Clock");
  await expect(page.locator(".clock-plugin")).toBeVisible();

  await openTool(page, "Stopwatch");
  await page.locator("main .sw-main").click();
  await page.waitForTimeout(600);
  await page.locator("main button", { hasText: "Lap" }).click();
  await expect(page.locator(".sw-laps tbody tr:not(.current)")).toHaveCount(1);
  await page.locator("main .sw-main").click();
  await page.locator("main button", { hasText: "Restart" }).click();
  await expect(page.locator(".sw-laps")).toHaveCount(0);
});

test("graph tools: graph paper saves a PNG, the plotter takes readings, the motion graph its choices", async ({ page }) => {
  await openTool(page, "Graph Paper");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save PNG…" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);

  await openTool(page, "Plot Data");
  const remove = page.getByRole("button", { name: "Remove this reading" });
  // The tool loads on demand: count its rows once they are there.
  await expect(remove.first()).toBeVisible();
  const before = await remove.count();
  // Typing in the spare bottom row adds a new spare row under it.
  const rows = page.locator("main tbody tr");
  for (const [x, y] of [[0, 0.1], [1, 2.1], [2, 3.9], [3, 6.2]]) {
    const row = rows.nth((await rows.count()) - 1);
    await row.locator("input").nth(0).fill(String(x));
    await row.locator("input").nth(1).fill(String(y));
  }
  await expect(remove).toHaveCount(before + 4);
  await remove.first().click();
  await expect(remove).toHaveCount(before + 3);

  await openTool(page, "Kinematic Graphs");
  const choice = page.locator("main .seg.small").first();
  await choice.locator("button").nth(1).click();
  await expect(choice.locator("button.on")).toHaveCount(1);
  await expect(choice.locator("button").nth(1)).toHaveClass(/\bon\b/);
});

test("practical graph plotter: an example fills an empty sheet, and Clear empties it again", async ({ page }) => {
  await openTool(page, "Plot Data");
  await expect(page.getByRole("button", { name: "Save PNG…" })).toBeDisabled();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator("canvas.pg-canvas")).toBeVisible();
  // Six readings and the spare row under them.
  await expect(page.getByRole("button", { name: "Remove this reading" })).toHaveCount(7);
  await expect(page.locator("main tbody tr").first().locator("input").first()).toHaveValue("0,10");
  await expect(page.getByRole("button", { name: "Save PNG…" })).toBeEnabled();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("button", { name: "Try an example" })).toBeVisible();
});

test.describe("practical graph plotter: no reading is dropped without a word", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Plot Data");
  });
  const boxes = (page: Page) => page.locator("main tbody input");
  const values = (page: Page) => boxes(page).evaluateAll((all) => all.map((box) => (box as HTMLInputElement).value).filter(Boolean));
  const readings = (page: Page) => page.locator(".pg-note").first();

  test("typed: a thousands space and a true minus sign are read, and what isn't a number is outlined in red", async ({ page }) => {
    for (const [i, text] of ["0,5", "1 200", "1,0", "2 400", "1,5", "850", "2,0", "−1 150"].entries()) await boxes(page).nth(i).fill(text);
    await expect(readings(page)).toContainText("4 readings");
    await expect(page.getByRole("alert")).toHaveCount(0);

    const last = boxes(page).nth(7);
    await last.fill("1 150 V");
    await expect(readings(page)).toContainText("3 readings");
    await expect(page.getByRole("alert")).toHaveText("A reading outlined in red isn't a number, so it isn't plotted.");
    await expect(last).toHaveCSS("border-top-color", "rgb(186, 26, 26)"); // --md-error
    await expect(boxes(page).nth(6)).not.toHaveCSS("border-top-color", "rgb(186, 26, 26)");

    await last.fill("1 150");
    await expect(readings(page)).toContainText("4 readings");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("pasted: it says how many lines it read and left out; one cell goes into its box, and one column is turned away", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const paste = async (text: string) => {
      await page.evaluate((text) => navigator.clipboard.writeText(text), text);
      await boxes(page).nth(1).click();
      await page.keyboard.press("ControlOrMeta+V");
    };
    const says = page.locator(".pg-status");

    await paste("Current\tPotential difference\n0.5\t1 200\n1,0\t2 400\n1,5\t850\n2,0\t−1 150\n");
    await expect(says).toHaveText("Read 4 pairs from the clipboard; left out 1 line that isn't two numbers");
    expect(await values(page)).toEqual(["0,5", "1200", "1", "2400", "1,5", "850", "2", "−1150"]);
    await expect(readings(page)).toContainText("4 readings");

    // One column: as pairs it would be (0; 55), (0; 98), and run together in one box a single number.
    for (const column of ["0,55\n0,98\n", "200\n400\n600\n"]) {
      await paste("0,5\t1 200\n1,0\t2 400\n");
      await expect(says).toHaveText("Read 2 pairs from the clipboard");
      await paste(column);
      await expect(says).toHaveText("Nothing pasted: each line needs two numbers, x then y, with a tab or ; between them");
      expect(await values(page)).toEqual(["0,5", "1200", "1", "2400"]);
    }

    // One cell, which a spreadsheet ends with a new line, goes into its box; the rest stays.
    await boxes(page).nth(1).fill("");
    await paste("0,55\r\n");
    await expect(boxes(page).nth(1)).toHaveValue(/^0,55\s?$/);
    await expect(readings(page)).toContainText("2 readings");
  });
});

test.describe("number boxes: the number typed is the number used", () => {
  test("a number of several digits, or with a decimal comma, stays as it was typed", async ({ page }) => {
    await openTool(page, "Galvanic Cells");
    const kelvin = page.getByLabel("Temperature in kelvin");
    await typeIn(kelvin, "310");
    await expect(kelvin).toHaveValue("310");
    await expect(page.locator(".gc-memo")).toContainText("T = 310 K");
    // The memo works with the same number.
    await typeIn(kelvin, "298,5");
    await expect(kelvin).toHaveValue("298,5");
    await expect(page.locator(".gc-memo")).toContainText("T = 298,5 K");
    await typeIn(kelvin, "500");
    await expect(kelvin).toHaveValue("373");

    await openTool(page, "Electrolytic Cells");
    await page.getByLabel("Switch off after", { exact: true }).check();
    const minutes = page.getByLabel("Switch off after, in minutes");
    await typeIn(minutes, "45");
    await expect(minutes).toHaveValue("45");
    await typeIn(minutes, "0,5");
    await expect(minutes).toHaveValue("1");

    await openTool(page, "Plot Data");
    const width = page.getByLabel("Width (mm)");
    await typeIn(width, "120");
    await expect(width).toHaveValue("120");
    await typeIn(page.getByLabel("Height (mm)"), "40");
    await expect(page.getByLabel("Height (mm)")).toHaveValue("50");
  });

  test("Inclined Plane and Graph Paper: their boxes read numbers like the others", async ({ page }) => {
    await openTool(page, "Inclined Plane");
    const velocity = page.getByLabel("Starting velocity (up +) in m·s⁻¹");
    // A hyphen or a dash is a minus sign, and is shown as one.
    for (const typed of ["-2,5", "–2.5", "−2,5"]) {
      await typeIn(velocity, typed);
      await expect(velocity).toHaveValue("−2,5");
    }
    // Below the least allowed, it's the least.
    const mass = page.getByLabel("Mass of the block in kg");
    await typeIn(mass, "-5");
    await expect(mass).toHaveValue("0,1");

    await openTool(page, "Graph Paper");
    const across = page.getByLabel("Blocks across", { exact: true });
    await typeIn(across, "12");
    await page.getByRole("button", { name: "Increase Blocks across" }).click();
    await expect(across).toHaveValue("13");
  });

  test("Test Timer: 2,5 minutes is two and a half, and an emptied box leaves its phase out", async ({ page }) => {
    await openTool(page, "Test Timer");
    const reading = page.getByLabel("Reading time (min)");
    const writing = page.getByLabel("Writing time (min)");
    await typeIn(reading, "2,5");
    await expect(reading).toHaveValue("2,5");
    await typeIn(writing, "120");
    await expect(writing).toHaveValue("120");
    await page.locator("main button.primary", { hasText: "Start" }).click();
    await expect(page.locator(".timer-meta")).toContainText("2,5m reading + 120m writing");
    await page.locator("main button", { hasText: "Stop" }).click();
    await typeIn(reading, "");
    await expect(reading).toHaveValue("0");
    await page.locator("main button.primary", { hasText: "Start" }).click();
    await expect(page.locator(".timer-phase")).toHaveText("Writing time");
    await page.locator("main button", { hasText: "Stop" }).click();
  });

  test("a number over the limit is outlined, then becomes the nearest one allowed", async ({ page }) => {
    // One box of each kind the simulations have, and what it shows once it is left.
    for (const [tool, label, typed, kept] of [
      ["Inclined Plane", "Mass of the block in kg", "150", "100"],
      ["AC Generator", "Speed in rev·s⁻¹", "30", "10"],
      ["Photoelectric Effect", "Wavelength, λ in nm", "1200", "1\u00a0000"],
      ["Photoelectric Effect", "Wavelength, λ in nm", "50", "100"],
      ["DC Motor", "Voltage in V", "30", "12"],
    ] as const) {
      await openTool(page, tool);
      const box = page.getByLabel(label, { exact: true });
      await box.selectText();
      await box.pressSequentially(typed);
      await expect(box, tool).toHaveAttribute("aria-invalid", "true");
      await box.blur();
      await expect(box, tool).toHaveValue(kept);
    }
    // A number that can't be read leaves the box as it was.
    const volts = page.getByLabel("Voltage in V", { exact: true });
    await typeIn(volts, "6");
    await typeIn(volts, "6 volts");
    await expect(volts).toHaveValue("6");
    // Too steep an angle becomes the steepest slope there is.
    await openTool(page, "Inclined Plane");
    const angle = page.getByLabel("Angle θ in °", { exact: true });
    await typeIn(angle, "95");
    await expect(angle).toHaveValue((await page.getByLabel("Angle θ slider").getAttribute("max")) ?? "");
  });

  test("Electrolytic Cells: a half-typed switch-off time doesn't switch the cell off", async ({ page }) => {
    // The cell runs 10 minutes a second, on a clock that moves only when the test moves it (stopped before the tool
    // opens: stopping it while a picture is moving can put it back).
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    await openTool(page, "Electrolytic Cells");
    await page.getByLabel("Running speed").getByText("×600", { exact: true }).click();
    const minutes = page.getByLabel("Switch off after, in minutes");
    const clock = page.locator(".ec-clock");
    const off = page.getByRole("button", { name: "Switch off", exact: true });
    const on = page.getByRole("button", { name: "Switch on", exact: true });

    // The clock is past 4 minutes when the 4 of 45 is typed, and switches off at 45 without the box being left.
    await on.click();
    await page.clock.runFor(1000);
    await minutes.selectText();
    await minutes.press("4");
    await page.clock.runFor(1000);
    await expect(off).toBeVisible();
    await minutes.press("5");
    await page.clock.runFor(4000);
    await expect(clock).toContainText("t = 45 min 00 s");
    await expect(on).toBeVisible();

    // It reaches 4 minutes between the 4 and the 5: it waits there, then goes on.
    await page.getByRole("button", { name: "Reset" }).click();
    await on.click();
    await page.clock.runFor(200);
    await minutes.selectText();
    await minutes.press("4");
    await page.clock.runFor(1000);
    await expect(clock).toContainText("t = 4 min 00 s");
    await expect(off).toBeVisible();
    await minutes.press("5");
    await page.clock.runFor(1000);
    await expect(off).toBeVisible();

    // A 4 on its own does switch it off, once the box is left.
    await minutes.selectText();
    await minutes.press("4");
    await page.clock.runFor(200);
    await expect(off).toBeVisible();
    await minutes.blur();
    await page.clock.runFor(200);
    await expect(on).toBeVisible();
  });
});

test.describe("block on a slope", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Inclined Plane");
  });
  const state = (page: Page) => page.locator(".sl-state .sl-readout-value");
  const velocity = (page: Page) => page.locator(".sl-readout", { hasText: "v (up +)" }).locator(".sl-readout-value");

  test("at rest: static friction holds the block, and running it changes nothing", async ({ page }) => {
    await page.getByLabel("Example").selectOption("rest");
    await expect(state(page)).toHaveText("At rest: static friction holds it");
    await expect(page.locator(".sl-memo")).toContainText("static friction holds the block: Ff = 24,85 N up the slope");
    await expect(page.locator(".sl-memo")).toContainText("θ = tan⁻¹(0,6) = 31,0°");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.waitForTimeout(600);
    await expect(velocity(page)).toHaveText("0,00 m·s⁻¹");
  });

  test("slides down a rough slope and speeds up; question mode hides the numbers", async ({ page }) => {
    await page.getByLabel("Example").selectOption("slides");
    await expect(page.locator(".sl-readout", { hasText: "a (up +)" })).toContainText("−2,81 m·s⁻²");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(state(page)).toHaveText("Sliding down the slope, speeding up");
    await expect(velocity(page)).toHaveText(/^−/);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByLabel(/Question mode/).check();
    await expect(velocity(page)).toHaveText("?");
    await expect(page.locator(".sl-steps")).toHaveCount(0);
  });

  test("tilt the slope until the block slips at tan θ = μₛ", async ({ page }) => {
    await page.getByLabel("Example").selectOption("tilt");
    await page.getByRole("button", { name: "Tilt until it slips" }).click();
    await expect(page.locator(".sl-banner")).toContainText("It slipped at θ = 24,2°", { timeout: 15_000 });
    await expect(page.locator(".sl-banner")).toContainText("0,45 = μₛ");
    // From there again: it slips at once, at the same angle.
    const angle = page.getByLabel("Angle θ in °");
    await expect(angle).toHaveValue("24,3");
    await page.getByRole("button", { name: "Reset" }).click();
    await page.getByRole("button", { name: "Tilt until it slips" }).click();
    await expect(page.locator(".sl-banner")).toContainText("It slipped at θ = 24,2°");
    await expect(angle).toHaveValue("24,3");
    // Steeper than that already, it slides, but this isn't the angle at which it slips.
    await angle.fill("40");
    await page.getByRole("button", { name: "Tilt until it slips" }).click();
    await expect(state(page)).toHaveText(/^(Sliding down the slope, speeding up|The block reached the bottom of the slope)$/);
    await expect(page.locator(".sl-banner")).toHaveCount(0);
    await expect(angle).toHaveValue("40");
  });

  test("at 90° the slope is a wall: friction holds the block only when it is pushed into it", async ({ page }) => {
    const angle = page.getByLabel("Angle θ in °");
    const a = page.locator(".sl-readout", { hasText: "a (up +)" });
    await angle.fill("90");
    await expect(a).toContainText("−9,80 m·s⁻²");
    await expect(page.locator(".sl-memo")).toContainText("so there is no friction, whatever μₛ and μₖ are");
    // Tilting goes no further, and doesn't claim that it slipped at this angle.
    await page.getByRole("button", { name: "Tilt until it slips" }).click();
    await expect(state(page)).toHaveText("The block reached the bottom of the slope");
    await expect(angle).toHaveValue("90");
    await expect(page.locator(".sl-banner")).toHaveCount(0);
    await page.getByRole("button", { name: "Reset" }).click();
    // A horizontal push is straight into the wall.
    await page.getByRole("button", { name: "Make it horizontal" }).click();
    await expect(page.getByLabel("Angle to the slope slider")).toHaveValue("-90");
    await page.getByLabel("F in N", { exact: true }).fill("80");
    await expect(a).toContainText("−3,40 m·s⁻²");
    await page.getByLabel("F in N", { exact: true }).fill("120");
    await expect(state(page)).toHaveText("At rest: static friction holds it");
    await expect(page.locator(".sl-memo")).toContainText("static friction holds the block: Ff = 49,00 N up the slope");
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Inclined Plane: teacher mode" });
    await expect(tm.locator('[data-readout="normal"] .tm-readout-value')).toHaveText("120,00 N");
    await expect(tm.locator(".tm-slider", { hasText: "Angle θ" }).locator("input")).toHaveValue("90");
  });

  test("a hanging mass pulls the block up; cut the string and it falls freely", async ({ page }) => {
    await page.getByLabel("Example").selectOption("pulley");
    await expect(page.locator(".sl-memo")).toContainText("T = m₂(g − a) = (3)(9,8 − 3,80) = 17,99 N");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.getByRole("button", { name: "Cut the string" }).click();
    await expect(page.getByRole("button", { name: "String cut" })).toBeDisabled();
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.locator(".sl-memo")).toContainText("The string is cut: the hanging mass falls freely");
  });

  test("the hanging mass hits the floor: v and a are zero, and the speed it hit with stays beside v", async ({ page }) => {
    await page.getByLabel("Example").selectOption("pulley");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByRole("button", { name: "Run again" })).toBeVisible({ timeout: 15_000 });
    const readout = (label: string) => page.locator(".sl-readout", { hasText: label });
    await expect(readout("v (up +)").locator(".sl-readout-value")).toHaveText("0,00 m·s⁻¹");
    await expect(readout("v (up +)").locator(".sl-hit")).toHaveText(/^Hit the floor at \d+,\d\d m·s⁻¹$/);
    await expect(readout("a (up +)").locator(".sl-readout-value")).toHaveText("0,00 m·s⁻²");
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Inclined Plane: teacher mode" });
    await expect(tm.locator('[data-readout="v"] .sl-hit')).toHaveText(/^Hit the floor at/);
    await expect(tm.locator('[data-readout="net"] .tm-readout-value')).toHaveText("0,00 N");
    // At rest: friction alone can't hold the block at 20°, so static friction is at its most, μₛFN = 5,53 N.
    await expect(tm.locator('[data-readout="friction"]')).toContainText("Static friction");
    await expect(tm.locator('[data-readout="friction"] .tm-readout-value')).toHaveText("5,53 N");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(tm.locator(".sl-hit")).toHaveCount(0);
  });

  test("an applied force at an angle; the sketch and the diagrams save as PNGs", async ({ page }) => {
    await page.getByLabel("Example").selectOption("pulled-angle");
    await expect(page.locator(".sl-memo")).toContainText("FN = Fg⊥ − F sin 20° = 35,53 − 13,68 = 21,85 N");
    const sketch = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the sketch…" }).click();
    expect((await sketch).suggestedFilename()).toBe("slope_25deg.png");
    const diagrams = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the diagrams…" }).click();
    expect((await diagrams).suggestedFilename()).toBe("slope_free_body_diagrams.png");
  });
  test("teacher mode: a steeper slope flashes the forces and sets it sliding; the sheet shows one diagram or the v–t graph", async ({ page }) => {
    await page.getByLabel("Example").selectOption("rest");
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Inclined Plane: teacher mode" });
    await expect(tm).toBeVisible();
    await expect(tm.locator('[data-readout="friction"]')).toContainText("Static friction");
    await expect(tm.locator('[data-readout="friction"] .tm-readout-value')).toHaveText("24,85 N");
    await expect(tm.locator(".tm-now")).toContainText("At rest: static friction holds it");
    await tm.locator(".tm-slider", { hasText: "Angle θ" }).locator("input").fill("40");
    await expect(tm.locator('[data-readout="friction"].tm-flash')).toHaveCount(1);
    await expect(tm.locator(".tm-now")).toContainText("Starting to slide down the slope");
    await expect(tm.getByRole("img", { name: /^Free-body diagram: the block/ })).toBeVisible();
    await tm.getByRole("group", { name: "Beside the readouts" }).getByRole("button", { name: "v–t" }).click();
    await expect(tm.getByRole("img", { name: "The block's velocity against time, up the slope positive" })).toBeVisible();
    // No hanging mass, so no diagram of one.
    await expect(tm.getByRole("button", { name: "Hanging", exact: true })).toHaveCount(0);
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await expect(tm.locator('[data-readout="v"] .tm-readout-value')).toHaveText("?");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    // Question mode stays on in the full screen.
    await expect(page.getByLabel(/Question mode/)).toBeChecked();
  });
});

test.describe("AC generator", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "AC Generator");
  });
  const readout = (page: Page, label: string) => page.locator(".gen-readout", { hasText: label }).locator(".gen-readout-value");

  test("turned steadily, the graphs fill one sweep and it stops; the notes give the peak emf", async ({ page }) => {
    await expect(readout(page, "θ (B to the normal)")).toHaveText("90°");
    await expect(page.locator(".gen-notes")).toContainText("NBAω = (100)(0,5)(0,02)(2π × 1) = 6,28 V");
    await page.getByRole("button", { name: "Turn it" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    // Two seconds across the graphs at 1 rev·s⁻¹: two whole turns, back where it started.
    await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 8_000 });
    await expect(readout(page, "θ (B to the normal)")).toHaveText("90°");
  });

  test("compare at half speed keeps the first graphs, dashed", async ({ page }) => {
    // Nothing drawn yet, nothing to compare with.
    await expect(page.getByRole("button", { name: "Compare at half speed" })).toBeDisabled();
    await page.getByRole("button", { name: "Turn it" }).click();
    await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 8_000 });
    await page.getByRole("button", { name: "Compare at half speed" }).click();
    await expect(page.locator(".gen-controls")).toContainText("Dashed: the graphs at 1 rev·s⁻¹.");
    await expect(page.getByLabel("Speed in rev·s⁻¹")).toHaveValue("0,5");
    await expect(page.locator(".gen-notes")).toContainText("3,14 V at 0,5 rev·s⁻¹");
  });

  test("against the angle of rotation: it stops after one turn, and at half speed it still takes one turn", async ({ page }) => {
    await page.getByRole("button", { name: "Angle of rotation" }).click();
    await page.getByRole("button", { name: "Turn it" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 8_000 });
    await expect(readout(page, "Turned")).toHaveText("360°");
    await expect(readout(page, "θ (B to the normal)")).toHaveText("90°");
    await page.getByRole("button", { name: "Compare at half speed" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 8_000 });
    await expect(readout(page, "Turned")).toHaveText("360°");
    await expect(page.locator(".gen-notes")).toContainText("against the angle of rotation it stays one cycle per 360°");
    // Two turns across the graphs.
    await page.getByRole("button", { name: "2 turns" }).click();
    await page.getByRole("button", { name: "Turn it" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 10_000 });
    await expect(readout(page, "Turned")).toHaveText("720°");
  });

  test("a DC generator, turned by hand on the crank", async ({ page }) => {
    await page.getByRole("button", { name: "DC: commutator" }).click();
    await expect(page.locator(".gen-notes")).toContainText("The split ring swaps the coil's connections");
    const box = (await page.locator(".gen-app").boundingBox())!;
    const cx = box.x + (812 / 1000) * box.width;
    const cy = box.y + (262 / 600) * box.height;
    const r = (96 / 1000) * box.width;
    await page.mouse.move(cx, cy + r);
    await page.mouse.down();
    for (let i = 0; i <= 30; i++) {
      const a = Math.PI / 2 + (i / 30) * Math.PI;
      await page.mouse.move(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await expect(readout(page, "θ (B to the normal)")).not.toHaveText("90°");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graphs…" }).click();
    expect((await download).suggestedFilename()).toBe("dc_generator_graphs.png");
  });

  test("teacher mode: the generator beside its graphs; B and N flash the peak emf, and Turn it runs a sweep", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "AC Generator: teacher mode" });
    await expect(tm).toBeVisible();
    const reading = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    await expect(reading("theta")).toHaveText("90°");
    await expect(reading("peak")).toHaveText("6,28 V");
    await expect(tm.locator(".tm-now")).toContainText("parallel to the field");
    // Twice the field, twice the peak; half the turns, back again.
    await tm.locator(".tm-slider", { hasText: "Field, B" }).locator("input").fill("1");
    await expect(reading("peak")).toHaveText("12,6 V");
    await expect(tm.locator('[data-readout="peak"].tm-flash')).toHaveCount(1);
    await tm.locator(".tm-slider", { hasText: "Turns, N" }).locator("input").fill("50");
    await expect(reading("peak")).toHaveText("6,28 V");
    // The sliders reach 2 000 turns and 10 rev·s⁻¹: 40 × the turns and 10 × the speed.
    await tm.locator(".tm-slider", { hasText: "Turns, N" }).locator("input").fill("2000");
    await tm.locator(".tm-slider", { hasText: "Speed" }).locator("input").fill("10");
    await expect(reading("peak")).toHaveText("2 513 V");
    await tm.locator(".tm-slider", { hasText: "Speed" }).locator("input").fill("1");
    await tm.locator(".tm-slider", { hasText: "Turns, N" }).locator("input").fill("50");
    await expect(reading("peak")).toHaveText("6,28 V");
    // Two turns in the two seconds across the graphs: back where it started.
    await tm.getByRole("button", { name: "Turn it" }).click();
    await expect(tm.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(tm.getByRole("button", { name: "Turn it" })).toBeVisible({ timeout: 8_000 });
    await expect(reading("theta")).toHaveText("90°");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(reading("emf")).toHaveText("?");
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("electromagnetic induction", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Faraday's Law");
  });

  test("magnet and coil: pushing in and pulling out deflect opposite ways, and Lenz explains why", async ({ page }) => {
    await page.getByRole("button", { name: "Fast", exact: true }).click();
    await page.getByRole("button", { name: "Push it in" }).click();
    const rows = page.locator(".em-log tbody tr");
    await expect(rows).toHaveCount(1, { timeout: 5000 });
    await expect(rows.nth(0)).toContainText("N-pole pushed into the coil, fast");
    await expect(rows.nth(0)).toContainText("left");
    await page.getByRole("button", { name: "Pull it out" }).click();
    await expect(rows).toHaveCount(2, { timeout: 5000 });
    await expect(rows.nth(1)).toContainText("right");
    await expect(page.locator(".sim-notes")).toContainText("attracting the magnet");
    // At rest there is nothing to stop: Stop the magnet is only enabled while a push or pull runs.
    await expect(page.getByRole("button", { name: "Stop the magnet" })).toBeDisabled({ timeout: 5000 });
    // Question mode hides the deflections and the explanation.
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(rows.nth(0).locator("td").nth(1)).toHaveText("?");
    await expect(page.locator(".sim-notes")).not.toContainText("attracting the magnet");
  });

  test("magnet and coil: stop a slow push part-way; it is held still there and can be pulled out", async ({ page }) => {
    const stop = page.getByRole("button", { name: "Stop the magnet" });
    const position = page.getByRole("slider", { name: "Magnet's position" });
    await expect(stop).toBeDisabled();
    await page.getByRole("button", { name: "Slowly", exact: true }).click();
    await page.getByRole("button", { name: "Push it in" }).click();
    // Once the magnet is well off its start (within 1 cm it still counts as out), stop it, before the slow push can finish.
    await expect.poll(async () => Number(await position.inputValue()), { timeout: 10_000 }).toBeGreaterThan(-28);
    await expect(stop).toBeEnabled();
    await stop.click();
    const rows = page.locator(".em-log tbody tr");
    await expect(rows).toHaveCount(2, { timeout: 5000 });
    await expect(rows.nth(0)).toContainText("stopped part-way");
    await expect(rows.nth(1)).toContainText("Magnet held still");
    await expect(rows.nth(1)).toContainText("none");
    // The magnet stays where it was stopped: the slider is part-way and does not move.
    const held = Number(await position.inputValue());
    expect(held).toBeGreaterThan(-30);
    expect(held).toBeLessThan(0);
    await page.waitForTimeout(300);
    expect(Number(await position.inputValue())).toBe(held);
    await expect(page.getByRole("button", { name: "Pull it out" })).toBeEnabled();
    await expect(stop).toBeDisabled({ timeout: 5000 });
  });

  test("teacher mode: a running pull is explained while it runs, and a stopped one is not", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Faraday's Law: teacher mode" });
    await expect(tm).toBeVisible();
    const line = tm.locator(".tm-now");
    // A slow push, run to its end, so the magnet is inside the coil and Pull it out can be pressed.
    await tm.getByRole("button", { name: "Slowly", exact: true }).click();
    await tm.getByRole("button", { name: "Push it in" }).click();
    await expect(tm.getByRole("button", { name: "Pull it out" })).toBeEnabled({ timeout: 15_000 });
    await tm.getByRole("button", { name: "Pull it out" }).click();
    // While it runs, the line explains the running pull from its first frame, not the last logged move.
    await expect(tm.getByRole("button", { name: "Stop the magnet" })).toBeEnabled({ timeout: 5000 });
    await expect(line).toContainText("moves away");
    await expect(line).not.toContainText("approaches");
    await tm.getByRole("button", { name: "Stop the magnet" }).click();
    await expect(line).toContainText("not moving relative to the coil", { timeout: 5000 });
    await page.keyboard.press("Escape");
  });

  test("magnet and coil: the strength and turns sliders only take their stops, and the choice survives a reload", async ({ page }) => {
    const strength = page.getByRole("slider", { name: "Magnet strength" });
    const turns = page.getByRole("slider", { name: "Turns on the coil" });
    await expect(strength).toHaveAttribute("aria-valuetext", "Medium");
    await strength.focus();
    await page.keyboard.press("ArrowRight");
    await expect(strength).toHaveAttribute("aria-valuetext", "Strong");
    // Past the last stop, the slider stays on Strong.
    await page.keyboard.press("ArrowRight");
    await expect(strength).toHaveAttribute("aria-valuetext", "Strong");
    await page.keyboard.press("ArrowLeft");
    await expect(strength).toHaveAttribute("aria-valuetext", "Medium");
    await page.keyboard.press("Home");
    await expect(strength).toHaveAttribute("aria-valuetext", "Weak");
    await page.keyboard.press("End");
    await expect(strength).toHaveAttribute("aria-valuetext", "Strong");

    await expect(turns).toHaveAttribute("aria-valuetext", /^200$/);
    await turns.focus();
    await page.keyboard.press("Home");
    const stops = [/^100$/, /^200$/, /^300$/, /^400$/, /^500$/, /^1\s?000$/];
    for (let i = 0; i < stops.length; i++) {
      if (i > 0) await page.keyboard.press("ArrowRight");
      await expect(turns).toHaveAttribute("aria-valuetext", stops[i]);
    }
    await page.keyboard.press("ArrowRight");
    await expect(turns).toHaveAttribute("aria-valuetext", /^1\s?000$/);
    await page.keyboard.press("ArrowLeft");
    await expect(turns).toHaveAttribute("aria-valuetext", /^500$/);

    // The choice is remembered by this browser.
    await page.reload();
    await openTool(page, "Faraday's Law");
    await expect(page.getByRole("slider", { name: "Magnet strength" })).toHaveAttribute("aria-valuetext", "Strong");
    await expect(page.getByRole("slider", { name: "Turns on the coil" })).toHaveAttribute("aria-valuetext", /^500$/);
  });

  test("magnet and coil: a fast push at Strong on 1 000 turns, on the 1 500 mV range, reads its true peak, 1 488 mV", async ({ page }) => {
    await page.getByRole("slider", { name: "Magnet strength" }).focus();
    await page.keyboard.press("End");
    await page.getByRole("slider", { name: "Turns on the coil" }).focus();
    await page.keyboard.press("End");
    await page.getByRole("button", { name: /^1\s?500 mV$/ }).click();
    await page.getByRole("button", { name: "Fast", exact: true }).click();
    await page.getByRole("button", { name: "Push it in" }).click();
    const rows = page.locator(".em-log tbody tr");
    await expect(rows).toHaveCount(1, { timeout: 5000 });
    // The largest emf is the last cell of the row; its digits, without the space or the unit, give the mV.
    const largest = Number((await rows.nth(0).locator("td").last().textContent())!.replace(/\D/g, ""));
    expect(largest).toBeGreaterThanOrEqual(1470);
    expect(largest).toBeLessThanOrEqual(1490);
    await expect(rows.nth(0)).toContainText(/1\s?500 mV range/);
  });

  test("magnet and coil: dragging the position slider moves the magnet and gives an emf; at rest it is 0 mV", async ({ page }) => {
    const position = page.getByRole("slider", { name: "Magnet's position" });
    const emf = page.locator(".sim-readout", { hasText: "Induced emf" }).locator(".sim-readout-value");
    const before = Number(await position.inputValue());
    const box = (await position.boundingBox())!;
    const y = box.y + box.height / 2;
    // Press near the left end, where the magnet starts, then drag right, up to the coil (far from it the emf rounds to 0), in small steps as a finger would.
    const x0 = box.x + box.width * 0.02;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    let sawEmf = false;
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(x0 + (box.width * 0.9 * i) / 20, y);
      await page.waitForTimeout(40);
      if ((await emf.textContent()) !== "0 mV") sawEmf = true;
    }
    await page.mouse.up();
    expect(sawEmf).toBe(true);
    await expect.poll(async () => Number(await position.inputValue()), { timeout: 5000 }).toBeGreaterThan(before);
    expect(Number(await position.inputValue())).toBeLessThanOrEqual(0);
    await expect(emf).toHaveText("0 mV", { timeout: 5000 });
  });

  test("teacher mode: the strength and turns sliders, the range and the magnet's position", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Faraday's Law: teacher mode" });
    await expect(tm).toBeVisible();
    await expect(tm.getByRole("slider", { name: "Magnet strength" })).toBeVisible();
    await expect(tm.getByRole("slider", { name: "Turns on the coil" })).toBeVisible();
    await expect(tm.getByRole("button", { name: /^150 mV$/ })).toBeVisible();
    await expect(tm.getByRole("button", { name: /^1\s?500 mV$/ })).toBeVisible();
    await expect(tm.getByRole("slider", { name: "Magnet's position" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });

  test("drop: three coils, recorded peaks averaged, and the graph against N", async ({ page }) => {
    // Each drop is released up to 3 mm higher or lower than the 5 mm set, at random, as in the
    // practical; one drop per coil can then read 0,35 V and 0,63 V, exactly 1,8 times, and fail the
    // check below about one run in 75. Held at the set height, the peaks are in proportion to N.
    await page.evaluate(() => {
      Math.random = () => 0.5;
    });
    await page.getByRole("button", { name: "Drop", exact: true }).click();
    await page.getByLabel("Slow motion (a tenth of real speed)").uncheck();
    for (const turns of ["200 turns", "400 turns", "800 turns"]) {
      await page.getByRole("button", { name: turns }).click();
      await page.getByRole("button", { name: "Drop it" }).click();
      await expect(page.getByRole("button", { name: "Record the first peak" })).toBeEnabled({ timeout: 5000 });
      await page.getByRole("button", { name: "Record the first peak" }).click();
    }
    const averages = page.locator(".em-trials tbody tr td:last-child");
    await expect(averages).toHaveCount(3);
    const values = (await averages.allTextContents()).map((t) => Number(t.replace(",", ".")));
    expect(values[0]).toBeGreaterThan(0.25);
    expect(values[0]).toBeLessThan(0.4);
    expect(values[1] / values[0]).toBeGreaterThan(1.8);
    expect(values[2] / values[0]).toBeGreaterThan(3.6);
    await expect(page.locator(".sim-notes").last()).toContainText("directly proportional to N");
    // Changing the height mid-way: not a fair test.
    await page.getByLabel("Drop height above the coil in cm").fill("10");
    await page.getByRole("button", { name: "Drop it" }).click();
    await expect(page.getByRole("button", { name: "Record the first peak" })).toBeEnabled({ timeout: 5000 });
    await page.getByRole("button", { name: "Record the first peak" }).click();
    await expect(page.locator(".sim-warn")).toContainText("Not a fair test");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the results graph…" }).click();
    expect((await download).suggestedFilename()).toBe("peak_emf_against_N.png");
  });

  test("mutual induction: a kick on closing, nothing while held, a bigger kick back on opening", async ({ page }) => {
    await page.getByRole("button", { name: "Mutual", exact: true }).click();
    const rows = page.locator(".em-log tbody tr");
    await page.getByRole("button", { name: "Close the switch" }).click();
    await expect(rows).toHaveCount(1, { timeout: 5000 });
    await expect(rows.nth(0)).toContainText("Switch closed");
    await expect(rows.nth(0)).toContainText("left, small");
    await page.getByRole("button", { name: "Hold it closed" }).click();
    await expect(rows).toHaveCount(2, { timeout: 5000 });
    await expect(rows.nth(1)).toContainText("none");
    await page.getByRole("button", { name: "Open the switch" }).click();
    await expect(rows).toHaveCount(3, { timeout: 5000 });
    await expect(rows.nth(2)).toContainText("right");
    await expect(page.locator(".sim-notes")).toContainText("the flux dies away faster than it grew");
    await page.getByRole("button", { name: "AC", exact: true }).click();
    await expect(rows).toHaveCount(4, { timeout: 6000 });
    await expect(page.locator(".sim-notes")).toContainText("transformer needs AC");
  });

  test("drop: step it a millisecond at a time, pause it and carry on; stepped back once it has fallen, its peak can still be recorded", async ({ page }) => {
    await page.evaluate(() => {
      Math.random = () => 0.5;
    });
    await page.getByRole("button", { name: "Drop", exact: true }).click();
    const time = page.locator(".sim-readout", { hasText: /^Time/ }).locator(".sim-readout-value");
    const record = page.getByRole("button", { name: "Record the first peak" });
    await expect(time).toHaveText("0,000 s");
    // A step on before it is dropped lets it go, and waits a millisecond later.
    await page.getByRole("button", { name: "Forward 1 ms" }).click();
    await expect(time).toHaveText("0,001 s");
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "10 ms", exact: true }).click();
    for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Forward 10 ms" }).click();
    await expect(time).toHaveText("0,080 s");
    await page.keyboard.press("ArrowLeft");
    await expect(time).toHaveText("0,070 s");
    // Part-way, the peaks are still to come.
    await expect(record).toBeDisabled();
    await expect(page.locator(".sim-readout", { hasText: "First peak" }).locator(".sim-readout-value")).toHaveText("?");
    await page.getByLabel("Slow motion (a tenth of real speed)").uncheck();
    await page.getByRole("button", { name: "Carry on" }).click();
    await expect(page.getByRole("button", { name: "Drop it" })).toBeVisible({ timeout: 5000 });
    await expect(record).toBeEnabled();
    // Stepped back from the end it waits there, and the peak it reached is recorded.
    await page.getByRole("button", { name: "Back 10 ms" }).click();
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
    await record.click();
    await expect(page.locator(".em-trials tbody tr").first().locator("td").nth(1)).toHaveText(/^0,\d\d$/);
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
    // Paused while it falls, it stays where it was.
    await page.getByRole("button", { name: "Pick it up" }).click();
    await expect(time).toHaveText("0,000 s");
    await page.getByLabel("Slow motion (a tenth of real speed)").check();
    await page.getByRole("button", { name: "Drop it" }).click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Pause" }).click();
    await settle(page);
    const paused = await time.textContent();
    expect(paused).not.toBe("0,000 s");
    await page.waitForTimeout(300);
    await expect(time).toHaveText(paused!);
    // In teacher mode, it steps the same way.
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Faraday's Law: teacher mode" });
    await tm.getByRole("button", { name: "Forward 10 ms" }).click();
    await expect(tm.locator('[data-readout="time"] .tm-readout-value')).not.toHaveText(paused!);
    await expect(tm.getByRole("button", { name: "Carry on" })).toBeVisible();
    await page.getByRole("button", { name: "Close teacher mode" }).click();
  });

  test("teacher mode: push the magnet in and the line says why; on the ring, AC keeps the needle swinging", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Faraday's Law: teacher mode" });
    await expect(tm).toBeVisible();
    const reading = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    await expect(reading("emf")).toHaveText("0 mV");
    await expect(tm.locator(".tm-now")).toContainText("Push the magnet in");
    await tm.getByRole("button", { name: "Fast", exact: true }).click();
    await tm.getByRole("button", { name: "Push it in" }).click();
    await expect(tm.locator(".tm-now")).toContainText("As the N-pole approaches, the flux through the coil increases", { timeout: 5000 });
    // The mutual induction ring, on AC: the frequency slider flashes the current and the emf.
    await tm.getByRole("button", { name: "Mutual" }).click();
    await expect(reading("current")).toHaveText("0,00 A");
    await tm.getByRole("button", { name: "Close the switch" }).click();
    await expect(tm.locator(".tm-now")).toContainText("Closing the switch", { timeout: 5000 });
    await tm.getByRole("button", { name: "AC", exact: true }).click();
    await expect(tm.locator(".tm-now")).toContainText("With AC");
    await tm.locator(".tm-slider", { hasText: "Frequency" }).locator("input").fill("2");
    await expect(tm.locator('[data-readout="emf"].tm-flash')).toHaveCount(1);
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(reading("emf")).toHaveText("?");
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("collisions", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Collisions");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");

  test("they stick together: momentum conserved, kinetic energy lost, and the memo works it", async ({ page }) => {
    await expect(readout(page, "Σp before")).toHaveText("11,00 kg·m·s⁻¹");
    await expect(readout(page, "Σp after")).toHaveText("11,00 kg·m·s⁻¹");
    await expect(readout(page, "ΣEₖ before")).toHaveText("17,50 J");
    await expect(readout(page, "ΣEₖ after")).toHaveText("12,10 J");
    await expect(readout(page, "The collision")).toHaveText("Inelastic");
    await expect(page.locator(".sim-notes")).toContainText("(2)(4) + (3)(1) = (2 + 3)vf");
    await expect(page.locator(".sim-notes")).toContainText("vf = 2,20 m·s⁻¹ (to the right), both together");
    await expect(page.locator(".sim-notes")).toContainText("ΔpA = mA(vA − uA) = (2)(2,20 − 4) = −3,60 kg·m·s⁻¹");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible({ timeout: 15_000 });
  });

  test("A's velocity given: B's from momentum; left as positive flips the signs; impossible numbers are refused", async ({ page }) => {
    await page.getByLabel("Example").selectOption("given-bounce");
    await expect(page.locator(".sim-notes")).toContainText("vB = 2,00 m·s⁻¹ (to the right)");
    await expect(readout(page, "ΣEₖ after")).toHaveText("2,60 J");
    await page.getByRole("button", { name: "To the left" }).click();
    await expect(page.getByLabel("Velocity of A before in m·s⁻¹")).toHaveValue("−5");
    await expect(page.locator(".sim-notes")).toContainText("To the left is positive.");
    await expect(page.locator(".sim-notes")).toContainText("vB = −2,00 m·s⁻¹ (to the right)");
    await page.getByRole("button", { name: "To the right" }).click();
    await page.getByLabel("Velocity of A after in m·s⁻¹").fill("3");
    await expect(page.locator(".sim-warn")).toContainText("Impossible");
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeDisabled();
    await expect(readout(page, "The collision")).toHaveText("Impossible");
  });

  test("compare at double the contact time, and save the graphs", async ({ page }) => {
    await page.getByRole("button", { name: "Compare at double the contact time" }).click();
    await expect(page.locator(".sim-controls")).toContainText("Dashed: the force on B at Δt = 0,1 s.");
    await expect(page.getByLabel("Contact time, Δt in s")).toHaveValue("0,2");
    await expect(page.locator(".sim-notes")).toContainText("= 3,60/0,2 = 18,00 N on B (to the right)");
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible({ timeout: 15_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graphs…" }).click();
    expect((await download).suggestedFilename()).toBe("collision_stick_graphs.png");
  });

  test("choosing the moment: a millisecond back or on, bigger steps, the arrow keys, in front of the class; nothing to step through when it can't happen", async ({ page }) => {
    const time = page.locator(".sim-readout", { hasText: /^Time/ }).locator(".sim-readout-value");
    const seconds = async () => Number((await time.textContent())!.replace(" s", "").replace(",", "."));
    await expect(time).toHaveText("0,000 s");
    const on = page.getByRole("button", { name: "Forward 1 ms" });
    for (let i = 0; i < 3; i++) await on.click();
    await expect(time).toHaveText("0,003 s");
    await page.getByRole("button", { name: "Back 1 ms" }).click();
    await expect(time).toHaveText("0,002 s");
    // Running, a step pauses it on the next whole step; the arrow keys step too.
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "0,1 s", exact: true }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Forward 0,1 s" }).click();
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
    await expect(time).toHaveText(/^\d,\d00 s$/);
    const at = await seconds();
    await page.keyboard.press("ArrowRight");
    await expect.poll(seconds).toBeCloseTo(at + 0.1, 6);
    // In teacher mode, the moment is chosen the same way.
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Collisions: teacher mode" });
    await tm.getByRole("button", { name: "Back 0,1 s" }).click();
    await page.getByRole("button", { name: "Close teacher mode" }).click();
    await expect.poll(seconds).toBeCloseTo(at, 6);
    // Numbers that can't happen can't be run, or stepped through.
    await page.getByLabel("Example").selectOption("given-bounce");
    await page.getByLabel("Velocity of A after in m·s⁻¹").fill("3");
    await expect(page.locator(".sim-warn")).toContainText("Impossible");
    await expect(page.getByRole("button", { name: "Forward 0,1 s" })).toBeDisabled();
    await expect(page.getByLabel("Time into the run")).toBeDisabled();
  });
});

test("collisions in teacher mode: the track above its graphs; a mass slider flashes the momentum, and the line says what is happening", async ({ page }) => {
  await openTool(page, "Collisions");
  await page.getByRole("button", { name: "Show to class" }).click();
  const tm = page.getByRole("dialog", { name: "Collisions: teacher mode" });
  await expect(tm).toBeVisible();
  const reading = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
  await expect(reading("pBefore")).toHaveText("11,00");
  await expect(tm.locator(".tm-now")).toHaveText("Before the collision.");
  // 2 kg to 3 kg at 4 m·s⁻¹: Σp goes up by 4 kg·m·s⁻¹.
  await tm.locator(".tm-slider", { hasText: "Mass of A" }).locator("input").fill("3");
  await expect(reading("pBefore")).toHaveText("15,00");
  await expect(tm.locator('[data-readout="pBefore"].tm-flash')).toHaveCount(1);
  await tm.getByRole("slider", { name: "Time into the run" }).press("End");
  await expect(tm.locator(".tm-now")).toContainText("Inelastic. Σp after = Σp before");
  await tm.getByRole("button", { name: "Question mode" }).click();
  await expect(reading("pAfter")).toHaveText("?");
  await page.keyboard.press("Escape");
  await expect(tm).toHaveCount(0);
});

test.describe("trampoline and teddy", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Trampoline");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const run = (page: Page) => page.getByRole("button", { name: "Run", exact: true });

  test("let go at the top of the bounce: it falls from rest, the memo works it, and it ends lying still", async ({ page }) => {
    await page.getByLabel("When the teddy is let go").selectOption("top");
    const notes = page.locator(".sim-notes");
    await expect(notes).toContainText("Upwards is positive, so a = −9,8 m·s⁻²");
    await expect(notes).toContainText("the teddy's base is 1,20 + 1,5 = 2,70 m above it");
    await expect(notes).toContainText("vi = 0,00 m·s⁻¹ (the top of the bounce)");
    await expect(notes).toContainText("= 52,92 → vf = −7,27 m·s⁻¹ (moving downwards)");
    await expect(notes).toContainText("It hits the mat at a speed of 7,27 m·s⁻¹.");
    await expect(readout(page, "Teddy above the mat")).toHaveText("2,70 m");
    await expect(readout(page, "Teddy hit the mat at")).toHaveText("—");
    await page.getByRole("button", { name: "Real time" }).click();
    await run(page).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(run(page)).toBeVisible({ timeout: 20_000 });
    await expect(readout(page, "Teddy hit the mat at")).toHaveText("7,27 m·s⁻¹");
    await expect(readout(page, "Teddy's velocity")).toHaveText("at rest");
    // Question mode hides the answers.
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Teddy hit the mat at")).toHaveText("?");
    await expect(notes).toContainText("Question mode: the working is hidden.");
  });

  test("with the button: pause, let go, and the teddy is worked out from that moment; down positive flips the signs", async ({ page }) => {
    const notes = page.locator(".sim-notes");
    await expect(notes).toContainText("Press Let go of the teddy");
    await run(page).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Let go of the teddy" }).click();
    await expect(page.getByRole("button", { name: "Let go of the teddy" })).toBeDisabled();
    await expect(notes).toContainText("Letting go takes away the force of the hands, not the velocity");
    await expect(notes).toContainText("It hits the mat at a speed of");
    await page.getByRole("button", { name: "Downwards" }).click();
    await expect(notes).toContainText("Downwards is positive, so a = 9,8 m·s⁻²");
    await page.getByRole("button", { name: "Real time" }).click();
    await run(page).click();
    await expect(run(page)).toBeVisible({ timeout: 20_000 });
    await expect(readout(page, "Teddy's velocity")).toHaveText("at rest");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graphs…" }).click();
    expect((await download).suggestedFilename()).toBe("trampoline_button_graphs.png");
    // Run again: the child starts over, holding the teddy, ready to let go again.
    await run(page).click();
    await expect(page.getByRole("button", { name: "Let go of the teddy" })).toBeEnabled();
  });

  test("the instant bounce has no lowest point to let go at, and changing the mat starts again", async ({ page }) => {
    const select = page.getByLabel("When the teddy is let go");
    await expect(select.locator("option", { hasText: "At the lowest point" })).toHaveCount(1);
    await page.getByRole("button", { name: "Instant bounce" }).click();
    await expect(select.locator("option", { hasText: "At the lowest point" })).toHaveCount(0);
    await select.selectOption("leave");
    await expect(page.locator(".sim-notes")).toContainText("The bounce is taken as instantaneous");
    await expect(page.locator(".sim-notes")).toContainText("its base reaches 2,70 m above the mat");
  });

  test("choosing the moment: a millisecond back or on, bigger steps, the arrow keys, the slider, and in front of the class", async ({ page }) => {
    await page.getByLabel("When the teddy is let go").selectOption("top");
    const time = page.locator(".sim-readout", { hasText: /^Time/ }).locator(".sim-readout-value");
    await expect(time).toHaveText("0,000 s");
    const on = page.getByRole("button", { name: "Forward 1 ms" });
    for (let i = 0; i < 3; i++) await on.click();
    await expect(time).toHaveText("0,003 s");
    await page.getByRole("button", { name: "Back 1 ms" }).click();
    await expect(time).toHaveText("0,002 s");
    // Steps of 10 ms: from the time shown to the next whole step; the arrow keys step too.
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "10 ms" }).click();
    await page.getByRole("button", { name: "Forward 10 ms" }).click();
    await expect(time).toHaveText("0,010 s");
    await page.keyboard.press("ArrowRight");
    await expect(time).toHaveText("0,020 s");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
    await expect(time).toHaveText("0,000 s");
    // The slider, to the end of the run: the teddy lies still.
    const slider = page.getByLabel("Time into the run");
    await slider.focus();
    await slider.press("End");
    await expect(readout(page, "Teddy's velocity")).toHaveText("at rest");
    await expect(readout(page, "Teddy hit the mat at")).toHaveText("7,27 m·s⁻¹");
    // Shown to the class, the moment is chosen the same way: back from the end to the whole 10 ms before.
    const end = Number((await time.textContent())?.replace(" s", "").replace(",", "."));
    const before = `${((Math.ceil(end * 100 - 1e-6) - 1) / 100).toFixed(3).replace(".", ",")} s`;
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Trampoline: teacher mode" });
    await tm.getByRole("button", { name: "Back 10 ms" }).click();
    await expect(tm.locator('[data-readout="time"] .tm-readout-value')).toHaveText(before);
    await expect(tm.locator(".tm-now")).toContainText("The teddy hit the mat at 7,27 m·s⁻¹");
    await page.getByRole("button", { name: "Close teacher mode" }).click();
    await expect(tm).toHaveCount(0);
  });

  test("with the button: let go to the millisecond, step back to before it and let go again, and the teddy is let go earlier", async ({ page }) => {
    const size = (name: string) => page.getByRole("group", { name: "Step size" }).getByRole("button", { name, exact: true }).click();
    await size("0,1 s");
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Forward 0,1 s" }).click();
    await size("1 ms");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Forward 1 ms" }).click();
    const letGo = page.getByRole("button", { name: "Let go of the teddy" });
    await letGo.click();
    await expect(letGo).toBeDisabled();
    // The memo gives the moment as the Time readout does, to the millisecond.
    await expect(page.locator(".sim-notes")).toContainText("At t = 0,503 s");
    await size("0,1 s");
    await page.getByRole("button", { name: "Back 0,1 s" }).click();
    await expect(letGo).toBeEnabled();
    await letGo.click();
    await expect(page.locator(".sim-notes")).toContainText("At t = 0,500 s");
  });
});

test.describe("photoelectric effect and spectra", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Photoelectric Effect");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");

  test("blue light frees electrons from sodium, worked with the data sheet's constants; red light frees none, however intense", async ({ page }) => {
    await expect(readout(page, "Photon energy E")).toHaveText("2,75 eV");
    await expect(readout(page, "Eₖ(max)")).toHaveText("0,35 eV");
    await expect(readout(page, "Current")).toHaveText("6,0 µA");
    await expect(page.locator(".sim-notes")).toContainText("E = hf = (6,6 × 10⁻³⁴)(6,67 × 10¹⁴) = 4,40 × 10⁻¹⁹ J");
    await expect(page.locator(".sim-notes")).toContainText("EK(max) = E − W0 = 4,40 × 10⁻¹⁹ − 3,84 × 10⁻¹⁹ = 5,60 × 10⁻²⁰ J");
    await page.getByLabel("Wavelength, λ in nm").fill("650");
    await page.getByLabel("Intensity in %").fill("100");
    await expect(readout(page, "Eₖ(max)")).toHaveText("none");
    await expect(readout(page, "Current")).toHaveText("0,0 µA");
    await expect(page.locator(".sim-notes")).toContainText("No electrons are emitted, however intense the light");
    // Question mode hides the answers.
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Photon energy E")).toHaveText("?");
    await expect(page.locator(".sim-notes")).toContainText("Question mode: the working is hidden.");
  });

  test("the stopping voltage: a negative battery turns the electrons back until the current is just zero", async ({ page }) => {
    await page.getByLabel("Wavelength, λ in nm").fill("250");
    await expect(readout(page, "Eₖ(max)")).toHaveText("2,55 eV");
    await expect(readout(page, "Stopping voltage")).toHaveText("2,55 V");
    await expect(readout(page, "Current")).toHaveText("6,0 µA");
    const battery = page.getByLabel("Battery voltage in V");
    await battery.fill("-1,275");
    await expect(readout(page, "Current")).toHaveText("3,0 µA");
    await battery.fill("-2,55");
    await expect(readout(page, "Current")).toHaveText("0,0 µA");
    await expect(page.locator(".sim-notes")).toContainText("every electron is turned back: I = 0");
    await page.getByRole("button", { name: "Set to 0 V" }).click();
    await expect(readout(page, "Current")).toHaveText("6,0 µA");
  });

  test("a filament lamp's continuous spectrum sits beside the gases' lines", async ({ page }) => {
    await page.getByRole("button", { name: "Emission spectra" }).click();
    await page.getByRole("button", { name: "Element fingerprints" }).click();
    await expect(page.getByLabel("Filament lamp, to compare")).toBeChecked();
    await expect(page.locator(".sim-notes")).toContainText("A hot solid — a filament lamp — gives out every wavelength");
  });

  test("by frequency, another metal to compare, and the pictures save", async ({ page }) => {
    await page.getByRole("button", { name: "By frequency" }).click();
    await page.getByLabel("Frequency, f in × 10¹⁴ Hz").fill("10");
    await expect(page.locator(".sim-notes")).toContainText("λ = c/f = (3 × 10⁸)/(1,00 × 10¹⁵) = 3,00 × 10⁻⁷ m = 300 nm");
    await page.getByLabel("Compare with").selectOption("zinc");
    await page.getByLabel("Metal").selectOption("custom");
    await page.getByLabel("Work function, W₀ in eV").fill("3,5");
    await expect(readout(page, "Work function W₀")).toHaveText("3,5 eV");
    const cell = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the photocell…" }).click();
    expect((await cell).suggestedFilename()).toBe("photocell_metal_x_300nm.png");
    const graph = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await graph).suggestedFilename()).toBe("photoelectric_graph_ek-f.png");
  });

  test("hydrogen: a fall from n = 3 to n = 2 gives the red line, with its working; tap a level to excite or drop", async ({ page }) => {
    await page.getByRole("button", { name: "Emission spectra" }).click();
    await page.getByLabel("From level").selectOption("3");
    await page.getByLabel("To level").selectOption("2");
    await page.getByRole("button", { name: "Fall", exact: true }).click();
    await expect(page.locator(".sim-notes")).toContainText("ΔE = E3 − E2 = (−1,51) − (−3,4) = 1,89 eV");
    await expect(page.locator(".sim-notes")).toContainText("= 655 nm");
    await expect(page.locator(".sim-notes")).toContainText("Visible: red light — Balmer series");
    // Tap n = 5 (above: excite), then n = 1 (below: fall, ultraviolet).
    const levels = page.locator("canvas[aria-label^=\"Hydrogen's energy levels\"]");
    const box = (await levels.boundingBox())!;
    const y = (frac: number) => box.y + ((70 + frac * 430) / 560) * box.height;
    await page.mouse.click(box.x + 0.3 * box.width, y(0.205));
    await expect(levels).toHaveAttribute("aria-label", /n = 5$/);
    await page.mouse.click(box.x + 0.3 * box.width, y(1));
    await expect(page.locator(".sim-notes")).toContainText("The memo: n = 5 → n = 1");
    await expect(page.locator(".sim-notes")).toContainText("Ultraviolet: not visible — Lyman series");
  });

  test("element fingerprints and the mystery tube", async ({ page }) => {
    await page.getByRole("button", { name: "Emission spectra" }).click();
    await page.getByRole("button", { name: "Element fingerprints" }).click();
    await page.getByRole("button", { name: "Mystery tube" }).click();
    await expect(page.locator(".sim-controls")).toContainText("Which gas is in the mystery tube?");
    await page.getByRole("button", { name: "Reveal" }).click();
    await expect(page.locator(".sim-controls")).toContainText("The mystery tube is");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the spectrum…" }).click();
    expect((await download).suggestedFilename()).toBe("emission_spectra.png");
  });

  test("teacher mode: the wavelength slider flashes the photon's energy, and below the threshold nothing is emitted; hydrogen's fall in big numbers", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Photoelectric Effect: teacher mode" });
    await expect(tm).toBeVisible();
    const reading = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    await expect(reading("lambda")).toHaveText("450 nm");
    await expect(reading("E")).toHaveText("2,75 eV");
    await expect(tm.locator(".tm-now")).toContainText("electrons are emitted with up to 0,35 eV");
    await tm.locator(".tm-slider", { hasText: "Wavelength" }).locator("input").fill("650");
    await expect(reading("ek")).toHaveText("none");
    await expect(tm.locator('[data-readout="E"].tm-flash')).toHaveCount(1);
    await expect(tm.locator(".tm-now")).toContainText("no electrons are emitted, however intense the light");
    // The spectra: a fall from 3 to 2.
    await tm.getByRole("button", { name: "Emission spectra" }).click();
    await tm.getByRole("button", { name: "Fall from 3 to 2" }).click();
    await expect(reading("fall")).toHaveText("3 → 2");
    await expect(reading("lambda")).toHaveText("655 nm");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(reading("lambda")).toHaveText("?");
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });

  test("the photons still move with Windows set to show fewer animations", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const beam = () =>
      page.locator("canvas[aria-label^=Photocell]").evaluate((c: HTMLCanvasElement) => {
        const data = c.getContext("2d")!.getImageData(0, 0, Math.round(c.width / 2), Math.round(c.height / 2)).data;
        let hash = 0;
        for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + data[i] + 3 * data[i + 1] + 7 * data[i + 2]) >>> 0;
        return hash;
      });
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    const before = await beam();
    await expect.poll(beam, { timeout: 3_000 }).not.toBe(before);
  });
});

test.describe("reaction rates", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Collision Theory");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const count = async (page: Page, label: string) => Number((await readout(page, label).innerText()).split(" ")[0].replace(/\s/g, ""));

  test("runs: the particles collide with the metal, only some effectively, and the gas graph rises", async ({ page }) => {
    await page.getByRole("button", { name: "Powder" }).click();
    await page.getByLabel("Add a catalyst").check();
    await page.getByRole("button", { name: "×8" }).click();
    await expect(readout(page, "Left")).toHaveText("60 acid · 96 metal");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect.poll(() => count(page, "Effective"), { timeout: 10_000 }).toBeGreaterThan(2);
    await page.getByRole("button", { name: "Pause" }).click();
    expect(await count(page, "Collisions with the metal")).toBeGreaterThan(await count(page, "Effective"));
    await expect(page.locator(".sim-notes")).toContainText("of the collisions so far were effective");
  });

  test("keep a run, warm it up: the notes explain the difference by collision theory", async ({ page }) => {
    await page.getByRole("button", { name: "×8" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Keep this run and start again" }).click();
    await expect(page.locator(".sim-controls")).toContainText(/Dashed: 25 °C, 1 mol·dm⁻³, one lump, initial rate \d+,\d bubbles·s⁻¹\./);
    await page.getByLabel("Temperature in °C").fill("60");
    await expect(page.locator(".sim-notes")).toContainText("Higher temperature: the particles have more kinetic energy");
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(page.locator(".sim-notes")).toContainText("Question mode: the explanations are hidden.");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graphs…" }).click();
    expect((await download).suggestedFilename()).toBe("reaction_rate_graphs.png");
  });

  test("teacher mode: keep a run, warm the next one, and the line explains the difference; two changes at once aren't a fair test", async ({ page }) => {
    await page.getByRole("button", { name: "×8" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Collision Theory: teacher mode" });
    await expect(tm.locator(".rr-tm canvas")).toHaveCount(2);
    const now = tm.locator(".tm-now");
    await tm.getByRole("button", { name: "Keep this run" }).click();
    await expect(tm).toContainText(/Dashed: 25 °C, 1 mol·dm⁻³, one lump/);
    await expect(now).toContainText("Press Run.");
    // Warmer: the slider flashes what it changes, and once it runs the line says why it is faster.
    await tm.getByRole("slider", { name: /Temperature/ }).fill("60");
    await expect(tm.locator('[data-readout="hot"].tm-flash')).toHaveCount(1);
    await tm.getByRole("button", { name: "Run", exact: true }).click();
    await expect(now).toContainText("Higher temperature: the particles have more kinetic energy");
    await tm.getByRole("button", { name: "Pause" }).click();
    // A second condition changed as well: not a fair comparison.
    await tm.getByRole("slider", { name: /Acid concentration/ }).fill("2");
    await expect(now).toContainText("More than one condition differs from the dashed run");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(tm.locator('[data-readout="r0"] .tm-readout-value')).toHaveText("?");
    await expect(now).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("chemical equilibrium", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Chemical Equilibrium");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const kPa = async (page: Page) => Number((await readout(page, "Pressure").innerText()).replace(/\D/g, ""));

  test("reaches equilibrium; halving the volume favours fewer moles of gas, and the memo works out Kc", async ({ page }) => {
    await expect(readout(page, "Equilibrium")).toHaveText("not yet");
    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await expect(readout(page, "Equilibrium")).toHaveText(/^at \d+,\d s$/);
    await expect(readout(page, "Qc now")).toHaveText(await readout(page, "Kc at 25 °C").innerText());
    const before = await kPa(page);

    await page.getByRole("button", { name: "Halve the volume" }).click();
    await expect(readout(page, "Equilibrium")).toHaveText("not yet");
    expect(await kPa(page)).toBeGreaterThan(1.9 * before);
    const notes = page.locator(".sim-notes");
    await expect(notes).toContainText("Change 1: Volume halved");
    await expect(notes).toContainText("the reverse reaction is favoured (2 mol of gas → 1 mol)");
    await expect(notes).toContainText("Every concentration doubles at once");

    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await expect(notes.locator(".ce-rice")).toBeVisible();
    // Worked from its own three-figure concentrations: K_c = 4,63 × 10⁻³ to within rounding.
    await expect(notes.locator(".ce-kc")).toContainText(/= 4,6\d × 10⁻³$/);
    await expect(page.getByRole("button", { name: "Halve the volume" })).toBeDisabled();
  });

  test("heating changes Kc; Question mode hides Kc, Qc and the notes; the graphs save", async ({ page }) => {
    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await page.getByRole("button", { name: "Heat by 25 °C" }).click();
    await expect(readout(page, "Kc at 50 °C")).toHaveText("0,0277");
    await expect(page.locator(".sim-notes")).toContainText("changes with temperature: it increases");
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Kc at 50 °C")).toHaveText("?");
    await expect(readout(page, "Qc now")).toHaveText("?");
    await expect(page.locator(".sim-notes")).toContainText("Question mode: the explanations, Kc and Qc");
    await expect(page.locator(".sim-notes")).not.toContainText("Change 1:");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graphs…" }).click();
    expect((await download).suggestedFilename()).toBe("chemical_equilibrium_graphs.png");
  });

  test("cobalt chloride: no syringe; HCl turns it blue, water turns it pink", async ({ page }) => {
    await page.getByLabel("The reaction").selectOption("cobalt");
    await expect(page.getByRole("button", { name: "Halve the volume" })).toHaveCount(0);
    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await page.getByRole("button", { name: "Add 20 cm³ concentrated HCl" }).click();
    const notes = page.locator(".sim-notes");
    await expect(notes).toContainText("the forward reaction is favoured, making more blue CoCl₄²⁻");
    await expect(notes).toContainText("the solution turns bluer");
    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await page.getByRole("button", { name: "Add 50 cm³ water" }).click();
    await expect(notes).toContainText("the reverse reaction is favoured, making more pink Co(H₂O)₆²⁺");
  });

  test("Run reaches equilibrium by itself, and both reactions carry on", async ({ page }) => {
    await page.getByRole("button", { name: "×8" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(readout(page, "Equilibrium")).toHaveText(/^at \d+,\d s$/, { timeout: 15_000 });
    await expect(page.locator(".sim-notes")).toContainText("at equilibrium. The forward and reverse rates are equal");
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
  });

  test("teacher mode: the particles above the graphs; each change flashes what it moved, and the line gives Le Chatelier's reason", async ({ page }) => {
    await page.getByRole("button", { name: "Skip to equilibrium" }).click();
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Chemical Equilibrium: teacher mode" });
    await expect(tm.locator(".ce-tm canvas")).toHaveCount(2);
    const value = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    const now = tm.locator(".tm-now");
    await expect(value("qc")).toHaveText(await value("kc").innerText());
    await expect(now).toContainText("at equilibrium");
    // Halving the volume: every concentration and the pressure jump at once.
    await tm.getByRole("button", { name: "Halve the volume" }).click();
    await expect(tm.locator('[data-readout="p"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="c0"].tm-flash')).toHaveCount(1);
    await expect(now).toContainText("the reverse reaction is favoured (2 mol of gas → 1 mol)");
    await expect(tm.getByRole("button", { name: "Halve the volume" })).toBeDisabled();
    // Heating: K_c changes, and only it and the temperature flash.
    await tm.getByRole("button", { name: "Skip to equilibrium" }).click();
    await expect(now).toContainText("at equilibrium");
    await tm.getByRole("button", { name: "Heat by 25 °C" }).click();
    await expect(tm.locator('[data-readout="kc"].tm-flash')).toHaveCount(1);
    await expect(value("T")).toHaveText("50 °C");
    await expect(value("kc")).toHaveText("0,0277");
    await expect(now).toContainText("favouring the endothermic reaction");
    // A substance by name: one concentration and Q_c.
    await tm.getByRole("button", { name: "Add 0,04 mol N₂O₄" }).click();
    await expect(tm.locator('[data-readout="c0"].tm-flash')).toHaveCount(1);
    // The heated gas hadn't settled yet, so Le Chatelier's principle says nothing about it. Once it has, it does.
    await expect(now).toContainText("wasn't at equilibrium yet");
    await tm.getByRole("button", { name: "Skip to equilibrium" }).click();
    await expect(now).toContainText("at equilibrium");
    await tm.getByRole("button", { name: "Add 0,04 mol N₂O₄" }).click();
    await expect(now).toContainText("Adding N₂O₄ increases [N₂O₄]");
    // Question mode hides K_c, Q_c and the line.
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(value("kc")).toHaveText("?");
    await expect(value("qc")).toHaveText("?");
    await expect(now).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show the answers" })).toBeVisible();
  });
});

test.describe("fields", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Fields");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  /** A board point (in squares) on the screen: the board is 16 × 10 squares of 50 scene units, 20 in from the corner of an 840 × 564 picture. */
  const at = async (page: Page, x: number, y: number) => {
    const b = (await page.locator(".fields canvas").first().boundingBox())!;
    return { x: b.x + ((20 + 50 * x) / 840) * b.width, y: b.y + ((20 + 50 * y) / 564) * b.height };
  };

  test("three charges at right angles: the net force by Pythagoras and tan θ, in the readouts and the memo", async ({ page }) => {
    await expect(page.getByLabel("The set-up").first()).toHaveValue("right");
    await expect(readout(page, "on Q")).toHaveText("1,90 N");
    await expect(readout(page, "Direction")).toHaveText("at 71,6° above the horizontal, to the right");
    const notes = page.locator(".sim-notes");
    await expect(notes).toContainText("= 0,600 N, repulsion: away from Q1 (to the right)");
    await expect(notes).toContainText("= 1,80 N, attraction: towards Q3 (upwards)");
    await expect(notes).toContainText("√((0,600)² + (1,80)²) = 1,90 N");
    await expect(notes).toContainText("tan θ = Fy/Fx = 1,80/0,600, so θ = 71,6°");
  });

  test("one charge: drag it to half the distance and the field is four times as strong; Question mode hides it; the board saves", async ({ page }) => {
    await page.getByLabel("The set-up").first().selectOption("one");
    await expect(readout(page, "at P")).toHaveText("4,50 × 10⁵ N·C⁻¹");
    // From 4 squares (0,2 m) from P to 2 squares (0,1 m).
    const from = await at(page, 6, 5);
    const to = await at(page, 8, 5);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await expect(readout(page, "at P")).toHaveText("1,80 × 10⁶ N·C⁻¹");
    await expect(page.locator(".sim-notes")).toContainText("E = kQ1/r² = (9,0 × 10⁹)(2 × 10⁻⁶)/(0,1)²");

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "at P")).toHaveText("?");
    await expect(page.locator(".sim-notes")).toContainText("Question mode: the vectors, field lines, answers and memo are hidden");
    await expect(page.locator(".sim-notes")).not.toContainText("E = kQ1/r²");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("fields_electric.png");
  });

  test("add a charge and work out the force on it; take it off again", async ({ page }) => {
    await page.getByLabel("The set-up").first().selectOption("unlike");
    await page.getByRole("button", { name: "Add a charge" }).click();
    await expect(page.getByLabel("Q₃ in μC", { exact: true })).toHaveValue("1");
    await page.getByLabel("Work out").selectOption("2");
    await expect(readout(page, "on Q")).not.toHaveText("—");
    await expect(page.locator(".sim-notes")).toContainText("F1: Q1 on Q3");
    await page.getByRole("button", { name: "Remove Q₃" }).click();
    await expect(page.getByLabel("Q₃ in μC", { exact: true })).toHaveCount(0);
    // The force was on the charge that went: back to the field at P.
    await expect(page.getByLabel("Work out")).toHaveValue("P");
  });

  test("gravitational: the Earth and the Moon; then g, weight and mass on a planet", async ({ page }) => {
    await page.getByRole("button", { name: "Gravitational", exact: true }).click();
    await page.getByLabel("The set-up").first().selectOption("earth-moon");
    await expect(readout(page, "on the Moon")).toHaveText("2,00 × 10²⁰ N");
    await expect(page.locator(".sim-notes")).toContainText("Newton's law of universal gravitation");

    await page.getByLabel("The set-up").first().selectOption("planet");
    await expect(readout(page, "g where the object is")).toHaveText("9,8 m·s⁻²");
    await expect(page.locator(".sim-notes")).toContainText("g = 9,8 m·s⁻² (N·kg⁻¹), from the data sheet");
    await expect(readout(page, "Its weight")).toHaveText("588 N");
    await page.getByLabel("The planet").selectOption("moon");
    await expect(readout(page, "g where the object is")).toHaveText("1,63 m·s⁻²");
    await expect(readout(page, "Its mass")).toHaveText("60 kg");
    await page.getByLabel("The planet").selectOption("earth");
    // One radius up: twice as far from the centre, a quarter of g.
    await page.getByLabel("Height above the surface in km", { exact: true }).fill("6380");
    await expect(readout(page, "g where the object is")).toHaveText("2,46 m·s⁻²");
    await expect(readout(page, "r = R + h")).toHaveText("2,00R");
    await expect(page.locator(".sim-notes")).toContainText("r = 2,00R: g is 1/4,00 of g at the surface");
  });

  test("teacher mode: the board beside its graphs; a charge slider flashes the net force; g on the Moon in big numbers", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Fields: teacher mode" });
    await expect(tm).toBeVisible();
    const reading = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    await expect(reading("net")).toHaveText("1,90 N");
    await expect(tm.locator(".tm-now")).toContainText("71,6°");
    // Twice Q1: twice F1 (1,20 N), and F2 stays 1,80 N, so √(1,20² + 1,80²) = 2,16 N.
    await tm.locator(".tm-slider").first().locator("input").fill("6");
    await expect(reading("net")).toHaveText("2,16 N");
    await expect(reading("x")).toHaveText("1,20 N");
    await expect(tm.locator('[data-readout="net"].tm-flash')).toHaveCount(1);
    // The same numbers in nanocoulombs: a millionth of the force.
    await tm.getByRole("group", { name: "Charges in" }).getByRole("button", { name: "nC" }).click();
    await expect(tm.locator(".tm-slider").first()).toContainText("6 nC");
    await expect(reading("net")).toHaveText("2,16 × 10⁻⁶ N");
    await tm.getByRole("group", { name: "Charges in" }).getByRole("button", { name: "μC" }).click();
    await expect(reading("net")).toHaveText("2,16 N");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(reading("net")).toHaveText("?");
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await tm.getByRole("button", { name: "Show the answers" }).click();

    await tm.getByRole("button", { name: "Gravitational", exact: true }).click();
    await tm.getByLabel("The set-up").selectOption("planet");
    await tm.getByLabel("The planet").selectOption("moon");
    await expect(reading("g")).toHaveText("1,63 m·s⁻²");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("particle model", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Particle Model");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");

  test("States: the lids squash the gas but not the solid or the liquid; Question mode hides the names and the answers", async ({ page }) => {
    await expect(notes(page).locator(".pm-table")).toContainText("Can be squashed?");
    await page.getByRole("button", { name: "Try to squash them" }).click();
    await expect(notes(page)).toContainText("The gas squashes to about half its volume");
    await expect(page.getByRole("button", { name: "Let the lids up" })).toBeVisible();
    await expect(notes(page).locator(".pm-ask summary").first()).toHaveText("Answer");
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(notes(page)).toContainText("Question mode: the names, the readings and the explanations are hidden.");
    await expect(notes(page).locator(".pm-table")).toHaveCount(0);
    await expect(notes(page).locator(".pm-ask summary")).toHaveCount(0);
    await expect(notes(page)).toContainText("Which box (A, B or C) is the solid, the liquid and the gas?");
  });

  test("heating water: it stays at 0 °C while it melts and at 100 °C while it boils; cooling condenses it at 100 °C", async ({ page }) => {
    await page.getByRole("button", { name: "Heating and cooling" }).click();
    await page.getByRole("button", { name: "×10", exact: true }).click();
    await page.getByRole("button", { name: "Start as a solid" }).click();
    await expect(readout(page, "It is")).toHaveText("melting", { timeout: 10_000 });
    await expect(readout(page, "Temperature")).toHaveText("0 °C");
    await expect(notes(page)).toContainText("It is melting at 0 °C. The energy goes into overcoming the forces");
    await page.getByRole("button", { name: "×60", exact: true }).click();
    await expect(readout(page, "It is")).toHaveText("boiling", { timeout: 15_000 });
    await expect(readout(page, "Temperature")).toHaveText("100 °C");
    await page.getByRole("button", { name: "Cool", exact: true }).click();
    await expect(readout(page, "It is")).toHaveText("condensing");
    await expect(readout(page, "Temperature")).toHaveText("100 °C");
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "It is")).toHaveText("?");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("particle_model_cooling_graph.png");
  });

  test("diffusion: lifting the partition mixes the gases; the white ring forms nearer the HCl end", async ({ page }) => {
    await page.getByRole("button", { name: "Diffusion" }).click();
    await page.getByLabel("The set-up").selectOption("gases");
    await page.getByRole("button", { name: "×4", exact: true }).click();
    await expect(readout(page, "Bromine on the right")).toHaveText("0");
    await expect(readout(page, "Mixed?")).toHaveText("not yet");
    await page.getByRole("button", { name: "Lift the partition" }).click();
    await expect(page.getByRole("button", { name: "Lift the partition" })).toBeDisabled();
    await expect(async () => expect(Number(await readout(page, "Bromine on the right").innerText())).toBeGreaterThan(10)).toPass({ timeout: 20_000 });
    await expect(notes(page)).toContainText("The partition is up.");

    // Keep to compare: the next run starts from the same place, and waits for the partition to be lifted.
    await page.getByRole("button", { name: "Keep to compare" }).click();
    await expect(readout(page, "Bromine on the right")).toHaveText("0");
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
    await expect(notes(page)).toContainText("Ready for the next run, from the same start as the kept run");
    await page.getByLabel("Temperature in °C").fill("80");
    await page.getByRole("button", { name: "Lift the partition" }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(async () => expect(Number(await readout(page, "Bromine on the right").innerText())).toBeGreaterThan(10)).toPass({ timeout: 10_000 });

    await page.getByLabel("The set-up").selectOption("tube");
    await expect(readout(page, "The white ring")).toHaveText(/cm from the NH₃ end$/, { timeout: 40_000 });
    const cm = Number((await readout(page, "The white ring").innerText()).match(/^\d+/)![0]);
    expect(cm).toBeGreaterThan(50);
    await expect(notes(page)).toContainText("That is nearer the HCl end: NH₃ particles are lighter");
  });

  test("teacher mode: each tab's picture, readouts and controls; a change flashes what it moves, and the line says why", async ({ page }) => {
    await page.getByRole("button", { name: "Gas pressure" }).click();
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Particle Model: teacher mode" });
    await expect(tm.locator(".pm-tm canvas")).toHaveCount(2);
    const value = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
    const now = tm.locator(".tm-now");
    // Gas pressure: half the volume, and more gas.
    await tm.getByRole("slider", { name: /Volume/ }).fill("50");
    await expect(tm.locator('[data-readout="p"].tm-flash')).toHaveCount(1);
    await expect(value("V")).toHaveText("50 cm³");
    await expect(now).toContainText("A smaller volume: the particles have less far to go");
    await tm.getByRole("button", { name: "Add some gas" }).click();
    await expect(tm.locator('[data-readout="n"].tm-flash')).toHaveCount(1);
    await expect(value("n")).toHaveText("50");
    await expect(now).toContainText("More gas: more particles to hit the walls");
    // Heating and cooling: the temperature and the state; Question mode hides the state.
    await tm.getByRole("button", { name: "Heating and cooling" }).click();
    await expect(value("T")).toContainText("°C");
    await expect(value("state")).not.toHaveText("?");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(value("state")).toHaveText("?");
    await expect(now).toHaveCount(0);
    await tm.getByRole("button", { name: "Show the answers" }).click();
    // States: the one picture, with Squash on the bar.
    await tm.getByRole("button", { name: "States" }).click();
    await expect(tm.locator(".pm-tm canvas")).toHaveCount(1);
    await tm.getByRole("button", { name: "Try to squash them" }).click();
    await expect(now).toContainText("The gas squashes to about half its volume");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });

  test("gas pressure: half the volume gives about twice the pressure; Question mode hides the reading; the picture saves", async ({ page }) => {
    await page.getByRole("button", { name: "Gas pressure" }).click();
    /** The gauge, averaged over two seconds: it wobbles a little, as the hits come at random. */
    const kPa = async () => {
      let sum = 0;
      for (let i = 0; i < 8; i++) {
        sum += Number((await readout(page, "Pressure").innerText()).replace(/\D/g, ""));
        await page.waitForTimeout(250);
      }
      return sum / 8;
    };
    await page.waitForTimeout(3000);
    const before = await kPa();
    expect(before).toBeGreaterThan(80);
    expect(before).toBeLessThan(125);
    await page.getByLabel("Volume in cm³").fill("50");
    await expect(readout(page, "Volume")).toHaveText("50 cm³");
    await expect(notes(page)).toContainText("A smaller volume: the particles have less far to go");
    await page.waitForTimeout(6000);
    const after = await kPa();
    expect(after / before).toBeGreaterThan(1.6);
    expect(after / before).toBeLessThan(2.5);
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Pressure")).toHaveText("?");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("particle_model_pressure.png");
  });
});

test.describe("circuit builder", () => {
  // While building, the canvas shows the whole grid: 24 × 16 steps across its width and height.
  const at = async (page: Page, gx: number, gy: number) => {
    const b = (await page.locator(".cb-canvas").boundingBox())!;
    return { x: b.x + ((gx * 40) / 960) * b.width, y: b.y + ((gy * 40) / 640) * b.height };
  };
  const tap = async (page: Page, gx: number, gy: number) => {
    const p = await at(page, gx, gy);
    await page.mouse.click(p.x, p.y);
  };
  const wire = async (page: Page, points: Array<[number, number]>) => {
    const start = await at(page, ...points[0]);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (const pt of points.slice(1)) {
      const p = await at(page, ...pt);
      await page.mouse.move(p.x, p.y, { steps: 6 });
    }
    await page.mouse.up();
  };
  // Build shows the whole grid, but the view glides out to it from Run's zoomed-in view over most of a second,
  // and a tap is read against the view as it is at that moment. A tap straight after Build, on a slow machine,
  // lands on the wrong square: wait until the canvas has stopped changing (nothing moves while building).
  const toBuild = async (page: Page) => {
    await page.getByRole("button", { name: "Build", exact: true }).click();
    await page.locator(".cb-canvas").evaluate(async (canvas: HTMLCanvasElement) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      let last = "";
      for (let same = 0, frames = 0; same < 3 && frames < 600; frames++) {
        await frame();
        const now = canvas.toDataURL();
        same = now === last ? same + 1 : 0;
        last = now;
      }
    });
  };
  const meterRow = (page: Page, label: RegExp) => page.locator(".cb-memo tbody tr", { has: page.locator("td", { hasText: label }) }).first();

  test.beforeEach(async ({ page }) => {
    await openTool(page, "Circuits");
  });

  test("a part's number over the limit becomes the nearest one allowed", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("parallel-ammeters");
    await toBuild(page);
    await tap(page, 10, 7);
    const ohms = page.getByLabel("Resistance in Ω");
    await typeIn(ohms, "250");
    await expect(ohms).toHaveValue("250");
    await typeIn(ohms, "25000000");
    await expect(ohms).toHaveValue("10\u00a0000\u00a0000");
  });

  test("teacher mode: the meters are the readouts; a tapped resistor's slider changes them and they flash", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("parallel-ammeters");
    await toBuild(page);
    // Select R1 while the whole grid shows; it stays selected in Run.
    await tap(page, 10, 7);
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Circuits: teacher mode" });
    await expect(tm).toBeVisible();
    const reading = (label: RegExp) => tm.locator(".tm-readout", { hasText: label }).locator(".tm-readout-value");
    await expect(reading(/^Ammeter A1/)).toHaveText("5,00 A");
    await expect(reading(/^Ammeter A2/)).toHaveText("3,00 A");
    await expect(reading(/^I through R1/)).toHaveText("3,00 A");
    // 4 Ω to 6 Ω: A2 drops to 2 A, and A1 to 4 A.
    await tm.locator(".tm-slider", { hasText: "Resistance" }).locator("input").fill("6");
    await expect(reading(/^Ammeter A2/)).toHaveText("2,00 A");
    await expect(reading(/^Ammeter A1/)).toHaveText("4,00 A");
    await expect(tm.locator(".tm-readout.tm-flash", { hasText: "Ammeter A1" })).toHaveCount(1);
    await expect(tm.locator(".cb-time")).toContainText("t =");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(reading(/^Ammeter A1/)).toHaveText("?");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    await expect(page.locator(".cb-memo")).toContainText("Question mode");
  });

  test("build a circuit from parts and wire, run it and read the ammeter", async ({ page }) => {
    await toBuild(page);
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator(".cb-memo")).toContainText("Switch to Run");
    const place = async (name: string, gx: number, gy: number) => {
      await page.locator(".cb-palette-btn", { hasText: name }).click();
      await tap(page, gx, gy);
    };
    await place("Cell", 6, 4);
    await place("Resistor", 12, 4);
    await page.getByRole("button", { name: "Down", exact: true }).click();
    await place("Lamp", 15, 7);
    await page.getByRole("button", { name: "Across", exact: true }).click();
    await place("Ammeter", 10, 10);
    await wire(page, [[7, 4], [11, 4]]);
    await wire(page, [[13, 4], [15, 4], [15, 6]]);
    await wire(page, [[15, 8], [15, 10], [11, 10]]);
    // Not joined up yet: a loose end is reported.
    await expect(page.locator(".cb-warnings")).toContainText("joined to nothing");
    await wire(page, [[9, 10], [3, 10], [3, 4], [5, 4]]);
    await expect(page.locator(".cb-warnings")).toHaveCount(0);
    // 12 V across 8 Ω and a 4 Ω lamp: 1 A.
    await tap(page, 12, 4);
    await page.getByLabel("Resistance in Ω").fill("8");
    await tap(page, 6, 4);
    await page.getByLabel("emf in V").fill("12");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(meterRow(page, /^A1$/)).toContainText("1,00 A");
    await expect(page.locator(".cb-memo")).toContainText("External resistance");
    await expect(page.locator(".cb-memo")).toContainText("12,00 Ω");
    // Undo takes back the last change (the emf), and the current follows: 6 V / 12 Ω.
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(meterRow(page, /^A1$/)).toContainText("0,50 A");
  });

  test("the current still moves with Windows set to show fewer animations", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await page.getByLabel("Example circuit").selectOption("two-switches");
    await expect(meterRow(page, /^A$/)).toContainText("1,00 A");
    const picture = () =>
      page.locator(".cb-canvas").evaluate((c: HTMLCanvasElement) => {
        const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let hash = 0;
        for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + data[i] + 3 * data[i + 1] + 7 * data[i + 2]) >>> 0;
        return hash;
      });
    await page.waitForTimeout(300);
    const before = await picture();
    await expect.poll(picture, { timeout: 3_000 }).not.toBe(before);
  });

  test("an example: closing S2 puts R3 in parallel and the readings follow; question mode hides them", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("two-switches");
    await expect(page.locator(".cb-memo")).toContainText("The memo");
    await expect(meterRow(page, /^A$/)).toContainText("1,00 A");
    await expect(meterRow(page, /^V1$/)).toContainText("4,00 V");
    await expect(meterRow(page, /^V2$/)).toContainText("6,00 V");
    // Select S2 on the full grid (Build), then close it from its panel.
    await toBuild(page);
    await tap(page, 15, 12);
    await page.locator(".cb-part .seg button", { hasText: "Closed" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(meterRow(page, /^A$/)).toContainText("1,50 A");
    await expect(meterRow(page, /^V1$/)).toContainText("6,00 V");
    await expect(meterRow(page, /^V2$/)).toContainText("3,00 V");
    await page.getByLabel(/Question mode/).check();
    await expect(page.locator(".cb-memo table")).toHaveCount(0);
    await expect(page.locator(".cb-hidden")).toContainText("hidden");
    await page.getByLabel(/Question mode/).uncheck();
    // The picture for a paper.
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await download).suggestedFilename()).toBe("circuit.png");
  });

  test("a fuse blows on overload, stays blown, and is replaced from its panel", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("fuse");
    await expect(page.locator(".cb-warnings")).toHaveCount(0);
    await toBuild(page);
    await tap(page, 14, 12);
    await page.locator(".cb-part .seg button", { hasText: "Closed" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator(".cb-warnings")).toContainText("has blown");
    await expect(page.locator(".cb-memo")).toContainText("blown");
    // Question mode hides the warning too, until the readings are shown again.
    const question = page.getByLabel(/^Question mode/);
    await question.check();
    await expect(page.locator(".cb-warnings")).toHaveCount(0);
    await expect(page.locator(".cb-memo")).toContainText("the readings and any warnings are hidden");
    await question.uncheck();
    await expect(page.locator(".cb-warnings")).toContainText("has blown");
    // Open S3 again: the fuse stays blown until it is replaced.
    await toBuild(page);
    await tap(page, 14, 12);
    await page.locator(".cb-part .seg button", { hasText: "Open" }).click();
    await expect(page.locator(".cb-warnings")).toContainText("has blown");
    await tap(page, 12, 3);
    await page.getByRole("button", { name: "Replace the fuse" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator(".cb-warnings")).toHaveCount(0);
  });

  // Its temperature, read off its row of the memo, in °C.
  const temperature = async (page: Page, label: RegExp) => {
    const cells = await meterRow(page, label).locator("td").allInnerTexts();
    const headers = await page.locator(".cb-memo table").last().locator("th").allInnerTexts();
    return Number(cells[headers.indexOf("T (°C)")].replace(/\s/g, "").replace(",", "."));
  };

  test("time runs from switch-on: the resistors warm up, the most power the hottest, and Non-ohmic cuts the current", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("heating");
    // Switched on a moment ago: everything at room temperature.
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Start again" }).click();
    await expect.poll(() => temperature(page, /^Resistor R1$/)).toBe(20);
    await expect(meterRow(page, /^A$/)).toContainText("1,50 A");
    // A hundred times faster: within a few seconds they are near where they settle (R1 9 W, R2 6 W, R3 3 W).
    await page.getByRole("button", { name: "×100", exact: true }).click();
    await page.getByRole("button", { name: "Carry on" }).click();
    await expect.poll(() => temperature(page, /^Resistor R1$/), { timeout: 10_000 }).toBeGreaterThan(120);
    expect(await temperature(page, /^Resistor R2$/)).toBeGreaterThan(await temperature(page, /^Resistor R3$/));
    expect(await temperature(page, /^Resistor R3$/)).toBeGreaterThan(40);
    // Non-ohmic: warm resistors have more resistance, so the ammeter reads less.
    await page.getByLabel(/^Non-ohmic/).check();
    await expect(meterRow(page, /^A$/)).toContainText("1,45 A", { timeout: 10_000 });
    await page.getByLabel(/^Non-ohmic/).uncheck();
    await expect(meterRow(page, /^A$/)).toContainText("1,50 A");
  });

  test("Pause stops the clock, Carry on carries on, Start again goes back to switch-on", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("filament-lamp");
    const clock = page.locator(".cb-time .cb-clock");
    await expect(clock).not.toHaveText("t = 0,0 s");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await settle(page);
    const stopped = await clock.innerText();
    await page.waitForTimeout(400);
    await expect(clock).toHaveText(stopped);
    await page.getByRole("button", { name: "Carry on" }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(clock).not.toHaveText(stopped);
    // Slowed right down and started again: the cold filament lets more current through than it will once it is hot.
    await page.getByRole("button", { name: "×0,01", exact: true }).click();
    await page.getByRole("button", { name: "Start again" }).click();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(clock).toContainText("t = 0,0");
    await expect(meterRow(page, /^A$/)).toContainText("0,25 A");
    await page.getByRole("button", { name: "×1", exact: true }).click();
    await page.getByRole("button", { name: "Carry on" }).click();
    await expect(meterRow(page, /^A$/)).toContainText("0,23 A");
  });

  test("LEDs: one lights and one, turned round, stays dark; without its resistor an LED burns out until replaced", async ({ page }) => {
    await page.getByLabel("Example circuit").selectOption("led");
    await expect(meterRow(page, /^LED1$/)).toContainText("lit");
    await expect(meterRow(page, /^LED2$/)).toContainText("dark");
    await expect(meterRow(page, /^V$/)).toContainText("2,00 V");
    await toBuild(page);
    await tap(page, 13, 12);
    await page.locator(".cb-part .seg button", { hasText: "Closed" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator(".cb-warnings")).toContainText("LED1 has burnt out");
    await expect(meterRow(page, /^LED1$/)).toContainText("burnt out");
    await expect(meterRow(page, /^V$/)).toContainText("6,00 V");
    // Resistor back in, LED replaced: it lights again.
    await toBuild(page);
    await tap(page, 13, 12);
    await page.locator(".cb-part .seg button", { hasText: "Open" }).click();
    await tap(page, 8, 10);
    await page.getByRole("button", { name: "Replace the LED" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.locator(".cb-warnings")).toHaveCount(0);
    await expect(meterRow(page, /^LED1$/)).toContainText("lit");
  });
});

test("galvanic cell: the reading follows the half-cells and the salt bridge, question mode hides it", async ({ page }) => {
  await openTool(page, "Galvanic Cells");
  const memo = page.locator(".gc-memo");
  await expect(memo).toContainText("Zn(s) | Zn²⁺(aq) || Cu²⁺(aq) | Cu(s)");
  await expect(memo).toContainText("+1,10 V");
  // Silver instead of copper: E°cell = 0,80 − (−0,76).
  await page.locator("main select").nth(1).selectOption("ag");
  await expect(memo).toContainText("+1,56 V");
  await expect(memo).toContainText("2Ag⁺(aq) + Zn(s) → 2Ag(s) + Zn²⁺(aq)");
  // No salt bridge: the EMF stands, the voltmeter reads 0.
  await page.getByLabel("Salt bridge in place").uncheck();
  await expect(memo).toContainText("no salt bridge, no circuit");
  await page.getByLabel("Salt bridge in place").check();
  // Question mode hides the memo.
  await page.getByLabel(/Question mode/).check();
  await expect(memo).toHaveCount(0);
  await expect(page.locator(".gc-hidden")).toBeVisible();
  await page.getByLabel(/Question mode/).uncheck();
  // Running the cell lowers the EMF; Reset puts it back.
  await page.getByRole("button", { name: "Run the cell" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(memo).not.toContainText("+1,560 V", { timeout: 10_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(memo).toContainText("+1,560 V");
  // A PNG of the picture.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save PNG…" }).click();
  expect((await download).suggestedFilename()).toBe("galvanic_cell_zn_ag.png");
});

test("galvanic cell in teacher mode: the cell and its reading; a weaker solution lowers it, no salt bridge reads 0 V", async ({ page }) => {
  await openTool(page, "Galvanic Cells");
  await page.getByRole("button", { name: "Show to class" }).click();
  const tm = page.getByRole("dialog", { name: "Galvanic Cells: teacher mode" });
  await expect(tm.locator("canvas.gc-canvas")).toBeVisible();
  const value = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
  await expect(value("reading")).toHaveText("1,10 V");
  await expect(value("anode")).toHaveText("Zn");
  await expect(value("cathode")).toHaveText("Cu");
  await expect(tm.locator(".tm-now")).toContainText("Cu²⁺ / Cu has the higher E°");
  // Silver for copper: E°cell = 0,80 − (−0,76).
  await tm.getByLabel("Right beaker").selectOption("ag");
  await expect(value("e0")).toHaveText("+1,56 V");
  // A hundred times weaker Ag⁺: the reading drops by about 0,12 V (Nernst), and the slider flashes it.
  await tm.getByRole("slider", { name: /\[Ag⁺\]/ }).fill("-2");
  await expect(tm.locator('[data-readout="reading"].tm-flash')).toHaveCount(1);
  await expect(value("reading")).toHaveText("1,44 V");
  // No salt bridge, no circuit.
  await tm.getByLabel("Salt bridge in place").uncheck();
  await expect(value("reading")).toHaveText("0,00 V");
  await expect(tm.locator(".tm-now")).toContainText("Without the salt bridge the circuit is not complete");
  await tm.getByRole("button", { name: "Question mode" }).click();
  await expect(value("anode")).toHaveText("?");
  await expect(tm.locator(".tm-now")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(tm).toHaveCount(0);
});

test("galvanic cell: the electrons still move with Windows set to show fewer animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openTool(page, "Galvanic Cells");
  // The top quarter of the picture: the wire, its electrons and the voltmeter.
  const wire = () =>
    page.locator("canvas.gc-canvas").evaluate((c: HTMLCanvasElement) => {
      const data = c.getContext("2d")!.getImageData(0, 0, c.width, Math.round(c.height / 4)).data;
      let hash = 0;
      for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + data[i] + 3 * data[i + 1] + 7 * data[i + 2]) >>> 0;
      return hash;
    });
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await page.waitForTimeout(300);
  const before = await wire();
  await expect.poll(wire, { timeout: 3_000 }).not.toBe(before);
});

test("electrolytic cell: what forms at each electrode, Faraday's law for a set time, question mode hides it", async ({ page }) => {
  await openTool(page, "Electrolytic Cells");
  const memo = page.locator(".ec-memo");
  // CuCl₂ with carbon electrodes.
  await expect(memo).toContainText("Cu²⁺(aq) + 2e⁻ → Cu(s)");
  await expect(memo).toContainText("2Cl⁻(aq) → Cl₂(g) + 2e⁻");
  await expect(memo).toContainText("−1,02 V");
  // Brine: water is reduced, not Na⁺.
  await page.getByLabel("Set-up").selectOption("brine");
  await expect(memo).toContainText("2H₂O(l) + 2e⁻ → H₂(g) + 2OH⁻(aq)");
  await expect(memo).toContainText("2NaCl(aq) + 2H₂O(l) → 2NaOH(aq) + H₂(g) + Cl₂(g)");
  // Dilute, and oxygen comes off the anode instead of chlorine.
  await page.getByLabel("Concentration of NaCl in mol·dm⁻³").fill("0.1");
  await expect(memo).toContainText("2H₂O(l) → O₂(g) + 4H⁺(aq) + 4e⁻");
  await expect(page.getByLabel("Set-up")).toHaveValue("");
  // CuCl₂ again: 2,00 A for 30 minutes, run at ×600.
  await page.getByLabel("Set-up").selectOption("cucl2");
  await page.getByRole("button", { name: "×600" }).click();
  await page.getByRole("button", { name: "Switch on" }).click();
  await expect(page.getByRole("button", { name: "Switch off" })).toBeVisible();
  await expect(page.locator(".ec-clock")).toContainText("t = 30 min 00 s", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Switch on" })).toBeDisabled();
  await expect(memo).toContainText("q = It = 2,00 A × 1 800 s = 3 600 C");
  await expect(memo).toContainText("n(e⁻) = q / F = 3 600 / 96 500 = 0,0373 mol");
  await expect(memo).toContainText("m(Cu) = nM = 0,0187 × 63,5 = 1,18 g");
  await expect(memo).toContainText("V(Cl₂) = nVm = 0,0187 × 22,4 = 0,418 dm³");
  // Question mode hides the memo; Reset starts again.
  await page.getByLabel(/Question mode/).check();
  await expect(memo).toHaveCount(0);
  await expect(page.locator(".gc-hidden")).toBeVisible();
  await page.getByLabel(/Question mode/).uncheck();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator(".ec-clock")).toContainText("t = 0 min 00 s");
  await expect(page.getByRole("button", { name: "Switch on" })).toBeEnabled();
  // A PNG of the picture.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save PNG…" }).click();
  expect((await download).suggestedFilename()).toBe("electrolysis_cucl2_c_c.png");
});

test("electrolytic cell in teacher mode: Faraday's law in the readouts, the line names what is reduced and oxidised, and why", async ({ page }) => {
  await openTool(page, "Electrolytic Cells");
  await page.getByRole("button", { name: "Show to class" }).click();
  const tm = page.getByRole("dialog", { name: "Electrolytic Cells: teacher mode" });
  await expect(tm.locator("canvas.gc-canvas")).toBeVisible();
  const value = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
  await expect(tm.locator(".tm-now")).toContainText("At the cathode (−) Cu²⁺ is reduced");
  // 2,00 A for 30 minutes at ×600: 3 600 C, 1,18 g of copper and 0,418 dm³ of chlorine, as the memo works it out.
  await tm.getByRole("button", { name: "×600" }).click();
  await tm.getByRole("button", { name: "Switch on" }).click();
  await expect(value("t")).toHaveText("30 min 00 s", { timeout: 15_000 });
  await expect(value("Q")).toHaveText("3 600 C");
  await expect(value("cathode")).toHaveText("1,18 g Cu");
  await expect(value("anode")).toHaveText("0,418 dm³ Cl₂");
  await tm.getByRole("button", { name: "Question mode" }).click();
  await expect(value("cathode")).toHaveText("?");
  await expect(tm.locator(".tm-now")).toHaveCount(0);
  await tm.getByRole("button", { name: "Show the answers" }).click();
  // Dilute brine: oxygen at the anode, and the line says why.
  await tm.getByLabel("Set-up").selectOption("nacl-dilute");
  await expect(tm.locator(".tm-now")).toContainText("the chloride solution is dilute, so oxygen forms");
  // Raise the pd from 0 V: no current at first.
  await tm.getByLabel("Set-up").selectOption("brine-indicator");
  await expect(value("V")).toHaveText("0,00 V");
  await expect(tm.locator(".tm-now")).toContainText("No current yet");
  await tm.getByRole("slider", { name: /Supply pd/ }).fill("6");
  await expect(tm.locator('[data-readout="I"].tm-flash')).toHaveCount(1);
  await expect(value("I")).not.toHaveText("0,00 A");
  await page.keyboard.press("Escape");
  await expect(tm).toHaveCount(0);
});

test("chemistry reference: the periodic table, its views and highlights, and an element's pop-up", async ({ page }) => {
  await openTool(page, "Periodic Table");
  await expect(page.locator(".pt-cell.shown")).toHaveCount(118);
  await expect(page.locator(".pt-cell[data-z='17'] .pt-mass")).toHaveText("35,5");
  await expect(page.locator(".pt-cell[data-z='17'] .pt-en")).toHaveText("3,0");
  // A screen reader hears what the square shows, in the same order.
  await expect(page.locator(".pt-cell[data-z='17']")).toHaveAccessibleName(/^Atomic number 17 ?, electronegativity 3,0 ?, Cl ?, Chlorine ?, relative atomic mass 35,5$/);
  // Iron: configuration in filling order, and ferromagnetic.
  await page.locator(".pt-cell[data-z='26']").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("1s² 2s² 2p⁶ 3s² 3p⁶ 4s² 3d⁶");
  await expect(dialog).toContainText("[Ar] 4s² 3d⁶");
  await expect(dialog).toContainText("Ferromagnetic");
  await expect(dialog).toContainText("1 538 °C");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Highlight the diatomic elements: seven lit, the rest dimmed.
  await page.locator("main .chip", { hasText: "Diatomic" }).click();
  await expect(page.locator(".pt-cell.mark-diatomic")).toHaveCount(7);
  await expect(page.locator(".pt-cell.shown.dim")).toHaveCount(111);
  await page.locator("main .chip", { hasText: "Diatomic" }).click();
  // The simplified table: the first 20 and the extras.
  await page.locator("main .seg button", { hasText: "Simplified" }).click();
  await expect(page.locator(".pt-cell.shown")).toHaveCount(40);
  await expect(page.locator(".pt-cell[data-z='92']")).toHaveClass(/shown/);
  await expect(page.locator(".pt-cell[data-z='57']")).toHaveCount(0);
});

test("chemistry reference: substances show their bonds, enthalpies and polarity", async ({ page }) => {
  await openTool(page, "Periodic Table");
  await page.locator("main .md-tab", { hasText: "Substances & bonds" }).click();
  const detail = page.locator(".sub-detail");
  await expect(detail).toContainText("Water");
  await expect(detail).toContainText("18 g·mol⁻¹");
  await expect(page.locator(".sub-bonds")).toContainText("O–H");
  await expect(page.locator(".sub-bonds")).toContainText("464");
  await expect(page.locator(".mol text", { hasText: "δ−" })).toHaveCount(1);
  await expect(page.locator(".mol text", { hasText: "δ+" })).toHaveCount(2);
  await page.getByLabel("Show δ+ and δ−").uncheck();
  await expect(page.locator(".mol text", { hasText: "δ−" })).toHaveCount(0);
  // An ionic salt: ions drawn, the lattice row.
  await page.getByRole("option", { name: "CuSO₄ Copper(II) sulfate", exact: true }).click();
  await expect(detail).toContainText("159,5 g·mol⁻¹");
  await expect(page.locator(".sub-bonds")).toContainText("Ionic bond (lattice)");
  await expect(page.locator(".sub-ion-bracket")).toHaveCount(1);
  // Organic: ethanoic acid's bonds and the total.
  await page.locator("main .seg button", { hasText: /^Organic$/ }).click();
  await page.locator("main .chip", { hasText: "Carboxylic acids" }).click();
  await page.getByRole("option", { name: "CH₃COOH Ethanoic acid", exact: true }).click();
  await expect(detail).toContainText("60 g·mol⁻¹");
  await expect(page.locator(".sub-total")).toContainText("3 153");
});

test("chemistry reference: polyatomic ions open a pop-up with the Lewis diagram and the solubility rule", async ({ page }) => {
  await openTool(page, "Periodic Table");
  await page.locator("main .md-tab", { hasText: "Polyatomic ions" }).click();
  await expect(page.locator(".ion-card")).toHaveCount(32);
  await page.locator("main .chip", { hasText: "Syllabus table" }).click();
  await expect(page.locator(".ion-card")).toHaveCount(16);
  await expect(page.locator(".ion-card.extra")).toHaveCount(0);
  await page.locator(".ion-card[data-ion='sulfate']").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Sulfate");
  await expect(dialog).toContainText("32 valence electrons");
  await expect(dialog).toContainText("white precipitate of BaSO₄");
  // Two oxygens carry the −1 formal charge, the sulfur none.
  await expect(dialog.locator(".mol text", { hasText: /^−$/ })).toHaveCount(2);
  await dialog.locator(".seg button", { hasText: "Bonds only" }).click();
  await expect(dialog.locator(".mol text", { hasText: /^−$/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("chemistry reference: quiz, data sheet and equations", async ({ page }) => {
  await openTool(page, "Periodic Table");
  // Quiz: four choices, tapping one reveals the answer and counts the score.
  await page.locator("main .md-tab", { hasText: "Quiz" }).click();
  await expect(page.locator(".quiz-option")).toHaveCount(4);
  await page.locator(".quiz-option").first().click();
  await expect(page.locator(".quiz-option.right")).toHaveCount(1);
  await expect(page.locator(".quiz-score")).toContainText("/ 1");
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.locator(".quiz-option.right")).toHaveCount(0);
  // Data sheet: two rows make the Zn / Cu cell.
  await page.locator("main .md-tab", { hasText: "Data sheet" }).click();
  await expect(page.locator(".ds-table tbody tr")).toHaveCount(48);
  await page.locator(".ds-table tr[data-id='zn']").click();
  await page.locator(".ds-table tr[data-id='cu2']").click();
  await expect(page.locator(".ds-cell")).toContainText("+1,10 V");
  await expect(page.locator(".ds-cell")).toContainText("Zn → Zn²⁺ + 2e⁻");
  await page.getByLabel("Search the table").fill("mno");
  await expect(page.locator(".ds-table tbody tr")).toHaveCount(2);
  // The constants, as on the IEB's sheet.
  await page.getByLabel("Search the table").fill("");
  await page.getByRole("button", { name: "Constants" }).click();
  for (const [symbol, value] of [["G", "6,7 × 10⁻¹¹"], ["h", "6,6 × 10⁻³⁴"], ["e", "1,6 × 10⁻¹⁹"], ["mₑ", "9,1 × 10⁻³¹"], ["pᶿ", "1,01 × 10⁵"]])
    await expect(page.locator(".ds-constants tr", { has: page.getByRole("cell", { name: symbol, exact: true }) }).locator(".ds-num")).toHaveText(value);
  await expect(page.locator(".ds-constants tr", { hasText: "not on the IEB data sheet" })).toHaveCount(3);
  // Equations: the propane example, then a typed one, then question mode.
  await page.locator("main .md-tab", { hasText: "Equations" }).click();
  await expect(page.locator(".eq-balanced")).toHaveText("C₃H₈ + 5O₂ → 3CO₂ + 4H₂O");
  await expect(page.locator(".eq-types")).toContainText("combustion");
  await page.locator("#eq-text").fill("Fe + O2 -> Fe2O3");
  await expect(page.locator(".eq-balanced")).toHaveText("4Fe + 3O₂ → 2Fe₂O₃");
  await expect(page.locator(".eq-types")).toContainText("Fe oxidised: 0 → +3");
  await page.getByLabel(/Question mode/).check();
  await expect(page.locator(".eq-balanced")).toHaveCount(0);
  await page.getByRole("button", { name: /Reveal the balanced equation/ }).click();
  await expect(page.locator(".eq-balanced")).toHaveText("4Fe + 3O₂ → 2Fe₂O₃");
});

test("titration: measured additions move the burette and the pH, the indicator turns, the memo knows the end point", async ({ page }) => {
  await openTool(page, "pH Curves");
  const reading = page.locator(".ti-readout", { hasText: "Burette reading" }).locator(".ti-readout-value");
  const ph = page.locator(".ti-readout", { hasText: /^pH/ }).locator(".ti-readout-value");
  await expect(reading).toHaveText("0,00 cm³");
  await expect(ph).toHaveText("1,00");
  await expect(page.locator(".ti-memo")).toContainText("25,00 cm³ of NaOH, pH 7,00 at equivalence");
  // 5 × 5 cm³ reaches the equivalence point exactly: phenolphthalein is still about to turn.
  for (let i = 0; i < 5; i++) await page.locator(".ti-add button", { hasText: "+5,00" }).click();
  await expect(reading).toHaveText("25,00 cm³");
  await expect(ph).toHaveText("7,00");
  await page.locator(".ti-add button", { hasText: "+0,50" }).click();
  await expect(reading).toHaveText("25,50 cm³");
  await expect(ph).toHaveText(/^1[0-2],/);
  // Record a reading; it appears in the table.
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.locator(".ti-readings tbody tr")).toHaveCount(1);
  // Refill, swap to ammonia in the flask against HCl: the memo moves the end point below 7.
  await page.getByRole("button", { name: /Refill/ }).click();
  await expect(reading).toHaveText("0,00 cm³");
  await page.getByLabel("Solution in the flask").selectOption("nh3");
  await page.getByLabel("Solution in the burette").selectOption("hcl");
  await expect(page.locator(".ti-memo")).toContainText("pH 5,2");
  // Unknown mode hides the equivalence.
  await page.getByLabel(/Unknown: hide/).check();
  await expect(page.locator(".ti-memo")).toContainText("Hidden");
});

test("titration: a rough titre, then accurate ones until two agree, and their average", async ({ page }) => {
  await openTool(page, "pH Curves");
  const five = page.locator(".ti-add button", { hasText: "+5,00" });
  const titrate = async (n: number) => {
    for (let i = 0; i < n; i++) await five.click();
    await page.getByRole("button", { name: "Record the titre" }).click();
  };
  // One column per titration, as in the practical book's table.
  const columns = page.locator(".ti-titres thead th");
  await titrate(6);
  await expect(columns).toHaveCount(2);
  for (let k = 0; k < 2; k++) {
    await page.getByRole("button", { name: "Next titration" }).click();
    await titrate(5);
  }
  await expect(columns).toHaveCount(4);
  await expect(page.locator(".ti-titres [aria-label=concordant]")).toHaveCount(2);
  await expect(page.getByText("Average of the concordant titres: 25,00 cm³")).toBeVisible();
  await page.getByRole("button", { name: "Clear the titres" }).click();
  await expect(page.locator(".ti-titres")).toHaveCount(0);
});

test("titration in teacher mode: the flask beside its curve; an addition flashes the readouts, the line says where we are, Question mode hides the pH", async ({ page }) => {
  await openTool(page, "pH Curves");
  await page.getByLabel("Indicator").selectOption("phenolphthalein");
  await page.getByRole("button", { name: "Show to class" }).click();
  const tm = page.getByRole("dialog", { name: "pH Curves: teacher mode" });
  await expect(tm).toBeVisible();
  await expect(tm.locator(".ti-tm svg")).toHaveCount(2);
  const value = (id: string) => tm.locator(`[data-readout="${id}"] .tm-readout-value`);
  await expect(value("ph")).toHaveText("1,00");
  await expect(tm.locator(".tm-now")).toContainText("Only HCl in the flask so far");
  // An addition flashes what it changed.
  const five = tm.getByRole("button", { name: "+5,00" });
  await five.click();
  await expect(tm.locator('[data-readout="added"].tm-flash')).toHaveCount(1);
  await expect(value("added")).toHaveText("5,00 cm³");
  await expect(tm.locator(".tm-now")).toContainText("HCl is in excess");
  await expect(tm.locator(".tm-now")).toContainText("Phenolphthalein is colourless.");
  for (let i = 0; i < 4; i++) await five.click();
  await expect(value("ph")).toHaveText("7,00");
  await expect(tm.locator(".tm-now")).toContainText("The equivalence point");
  await expect(tm.locator(".tm-now")).toContainText("does not hydrolyse, so the pH is 7");
  // Question mode: the pH, the concentrations and the line are hidden.
  await tm.getByRole("button", { name: "Question mode" }).click();
  await expect(value("ph")).toHaveText("?");
  await expect(value("h3o")).toHaveText("?");
  await expect(tm.locator(".tm-now")).toHaveCount(0);
  await tm.getByRole("button", { name: "Show the answers" }).click();
  await expect(value("ph")).toHaveText("7,00");
  // The flask's solution changes from the panel too, and starts the titration again.
  await tm.getByLabel("Solution in the flask").selectOption("ch3cooh");
  await expect(value("added")).toHaveText("0,00 cm³");
  await page.keyboard.press("Escape");
  await expect(tm).toHaveCount(0);
});

test("titration: no stirrer to work, and the numbers take the decimal comma", async ({ page }) => {
  await openTool(page, "pH Curves");
  // The flask is swirled as it goes: no Stir button, no auto-mix to switch.
  await expect(page.locator(".ti-controls button", { hasText: "Open tap" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stir" })).toHaveCount(0);
  await expect(page.getByText(/Auto-mix/)).toHaveCount(0);
  const burette = page.getByLabel("Burette concentration in mol per dm³");
  await expect(burette).toHaveValue("0,1");
  await burette.fill("0,2");
  await expect(page.locator(".ti-memo")).toContainText("12,50 cm³ of NaOH");
  await burette.blur();
  await expect(burette).toHaveValue("0,2");
  // A point works too; a value out of range is outlined, then pulled into range when the box is left.
  await burette.fill("0.25");
  await expect(page.locator(".ti-memo")).toContainText("10,00 cm³ of NaOH");
  await burette.fill("9");
  await expect(burette).toHaveAttribute("aria-invalid", "true");
  await burette.blur();
  await expect(burette).toHaveValue("5");
});

test.describe("noise meter", () => {
  const startMeter = async (page: Page) => {
    await openTool(page, "Noise Meter");
    await page.locator("main button.primary", { hasText: "Start" }).click();
    await expect(page.locator(".nm-reading")).toContainText(/\d/, { timeout: 10_000 });
  };

  test("reads as a % of the limit, with the dB(A) under it, the bar and the graph", async ({ page }) => {
    await startMeter(page);
    const pct = Number((await page.locator(".nm-reading").innerText()).replace(/\D/g, ""));
    const db = Number((await page.locator(".nm-db").innerText()).replace(/\D/g, ""));
    const limit = Number(await page.locator(".nm-limit-value").innerText());
    expect(Math.abs(pct - (db / limit) * 100)).toBeLessThanOrEqual(2);
    // The bar follows the %: 0 to 150 % of the limit.
    const fill = await page.locator(".nm-gauge-fill").evaluate((e) => parseFloat((e as HTMLElement).style.width));
    expect(Math.abs(fill - (Math.min(pct, 150) / 150) * 100)).toBeLessThanOrEqual(2);
    await expect(page.locator(".nm-graph polyline")).toHaveCount(1, { timeout: 5_000 });
  });

  test("the class view fills the screen and closes again", async ({ page }) => {
    await startMeter(page);
    await page.getByRole("button", { name: "Show to class" }).click();
    await expect(page.locator(".nm-display.class-view")).toBeVisible();
    await page.getByRole("button", { name: "Back to the controls" }).click();
    await expect(page.locator(".nm-display.class-view")).toHaveCount(0);
  });

  test("keeps listening on other screens as a pop-up, stacked with the timer", async ({ page }) => {
    await startMeter(page);
    await expect(page.locator(".noise-mini")).toHaveCount(0); // not on its own screen
    await openTool(page, "Test Timer");
    await page.locator("main button.primary", { hasText: "Start" }).click();
    await home(page);
    await expect(page.locator(".mini-stack .noise-mini")).toBeVisible();
    await expect(page.locator(".mini-stack .timer-mini")).toBeVisible();
    await expect(page.locator(".noise-mini-pct")).toContainText(/\d+%/);

    await page.locator(".noise-mini").getByRole("button", { name: "Open the noise meter" }).click();
    await expect(page.locator(".top-bar-title")).toHaveText("Noise Meter");
  });

  test("the pop-up flashes red with the alarm, and Stop closes the microphone", async ({ page }) => {
    await startMeter(page);
    for (let i = 0; i < 30; i++) await page.getByRole("button", { name: "Lower the limit" }).click();
    await home(page);
    await expect(page.locator(".noise-mini.alarm")).toBeVisible({ timeout: 8_000 });
    await page.locator(".noise-mini").getByRole("button", { name: "Stop listening" }).click();
    await expect(page.locator(".noise-mini")).toHaveCount(0);
    await openTool(page, "Noise Meter");
    await expect(page.locator(".nm-controls button", { hasText: "Start" })).toBeVisible();
  });
});

test.describe("limiting reactants", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Limiting Reactants");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");

  test("rowing crews: 4 boats, 7 rowers and 12 oars make 3 crews; the oars run out first", async ({ page }) => {
    await page.getByRole("button", { name: "Rowing crews" }).click();
    await page.getByRole("group", { name: "Which runs out first?" }).getByRole("button", { name: "Rowers" }).click();
    await page.getByRole("button", { name: "Build the crews" }).click();
    await expect(readout(page, "Crews made")).toHaveText("3", { timeout: 10_000 });
    await expect(readout(page, "Runs out first")).toHaveText("The oars");
    await expect(readout(page, "Left over")).toHaveText("1 boat, 1 rower");
    await expect(page.locator(".sim-warn")).toContainText("Not quite: the oars ran out first.");
    await expect(page.getByRole("button", { name: "Build the crews" })).toBeDisabled();
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(readout(page, "Crews made")).toHaveText("—");
  });

  test("Mg with HCl in grams: HCl is limiting, 0,4 mol of H₂ and a 75 % yield; Question mode hides the answers", async ({ page }) => {
    await page.getByRole("button", { name: "Reactions" }).click();
    await page.getByLabel("The reaction").selectOption("magnesium");
    await page.getByRole("button", { name: "Grams", exact: true }).click();
    await page.getByLabel("Mg in g", { exact: true }).fill("12");
    await page.getByLabel("HCl in g", { exact: true }).fill("29,2");
    await page.getByRole("group", { name: "Which runs out first?" }).getByRole("button", { name: "HCl" }).click();
    await page.getByRole("button", { name: "React", exact: true }).click();
    await expect(readout(page, "Limiting reactant")).toHaveText("HCl", { timeout: 10_000 });
    await expect(readout(page, "Product")).toHaveText("0,4 mol (0,8 g)");
    // 12 g − 0,4 mol × 24,3 g·mol⁻¹
    await expect(readout(page, "Left over")).toHaveText("2,28 g Mg");
    await expect(page.locator(".sim-banner")).toContainText("Right: HCl ran out first.");
    await page.getByText("Give the actual yield").click();
    await page.getByLabel("Actual mass of H₂ in g", { exact: true }).fill("0,6");
    await expect(readout(page, "% yield")).toHaveText("75 %");
    await page.locator(".lr-working summary").click();
    await expect(notes(page)).toContainText("n = m/M");
    await expect(notes(page)).toContainText("× 100");

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Limiting reactant")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the results, the working and the explanations are hidden.");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("limiting_reactants_magnesium_graph.png");
  });

  test("teacher mode: the side panel or floating panels, a slider flashes the readouts it changes, Escape closes it", async ({ page }) => {
    await page.getByRole("button", { name: "Reactions" }).click();
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Limiting Reactants: teacher mode" });
    await expect(tm).toBeVisible();
    await expect(tm.locator(".tm-sheet .tm-readout")).toHaveCount(3);
    await expect(tm.locator(".tm-picture-box canvas")).toBeVisible();

    // A slider: its readouts flash gold, and the amount changes.
    await tm.locator(".tm-slider", { hasText: "O₂" }).locator("input").fill("2");
    await expect(tm.locator(".tm-flash")).toHaveCount(3);
    await expect(tm.locator(".tm-slider", { hasText: "O₂" })).toContainText("2 mol");

    // Floating: two panels that fold and move, and stay where they were put.
    await tm.getByRole("button", { name: "Floating" }).click();
    await expect(tm.locator(".tm-float")).toHaveCount(2);
    await tm.getByRole("button", { name: "Fold away the controls" }).click();
    await expect(tm.locator('.tm-float[data-panel="controls"] .tm-float-body')).toHaveCount(0);
    await tm.getByRole("button", { name: "Show the controls" }).click();
    const head = tm.getByRole("group", { name: "Graph and readouts: drag to move, or use the arrow keys" });
    const before = (await head.boundingBox())!;
    await head.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await head.boundingBox())!.x).toBeGreaterThan(before.x + 10);
    const nudged = (await head.boundingBox())!;
    await page.mouse.move(nudged.x + 120, nudged.y + 12);
    await page.mouse.down();
    await page.mouse.move(nudged.x + 320, nudged.y + 112, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await head.boundingBox())!.x).toBeGreaterThan(nudged.x + 150);

    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    await page.getByRole("button", { name: "Show to class" }).click();
    await expect(page.locator(".teacher-mode.tm-floating")).toBeVisible();
    await page.getByRole("button", { name: "Side panel" }).click();
    await page.getByRole("button", { name: "Close teacher mode" }).click();
    await expect(page.locator(".teacher-mode")).toHaveCount(0);
  });
});

test.describe("dc motor", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "DC Motor");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");
  const rpm = async (page: Page) => Number((await readout(page, "Speed").innerText()).replace(/\D/g, ""));

  test("closing the switch turns the coil: 3 A, 1,5 N on each side, and it speeds up to a few thousand rpm", async ({ page }) => {
    await expect(notes(page)).toContainText("The switch is open");
    await page.getByRole("button", { name: "Close the switch" }).click();
    await expect(readout(page, "Force on one side")).toHaveText("1,5 N");
    await expect(async () => expect(await rpm(page)).toBeGreaterThan(2000)).toPass({ timeout: 15_000 });
    await expect(readout(page, "Current")).toHaveText("3 A");
    await expect(notes(page)).toContainText("the coil turns clockwise");
    await page.locator(".dm-working summary").click();
    await expect(notes(page)).toContainText("F = NBIL");
    await expect(notes(page)).toContainText("= 1,5 N");

    await page.getByRole("button", { name: "Reverse the battery" }).click();
    await expect(notes(page)).toContainText("anticlockwise", { timeout: 15_000 });
    await page.getByText("Swap the poles", { exact: true }).click();
    await expect(notes(page)).toContainText("the coil turns clockwise", { timeout: 15_000 });
  });

  test("back emf lowers the current as it speeds up; the hand rules and the graphs; Question mode and the saves", async ({ page }) => {
    await page.getByText("Back emf", { exact: true }).click();
    await page.getByRole("button", { name: "Close the switch" }).click();
    await expect(async () => expect(Number((await readout(page, "Current").innerText()).replace(/[^\d,]/g, "").replace(",", "."))).toBeLessThan(2.5)).toPass({ timeout: 15_000 });
    await expect(readout(page, "Back emf")).toHaveText(/V$/);

    await page.getByText("Show a hand rule").click();
    await page.getByRole("group", { name: "Which hand rule" }).getByRole("button", { name: "Fleming's left hand" }).click();
    await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Speed–time" }).click();
    await expect(page.getByRole("img", { name: "Speed–time graph" })).toBeVisible();

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Current")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the readings, the forces, the working and the explanations are hidden.");
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("dc_motor_speed_graph.png");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("dc_motor.png");
  });

  test("pause, then step a millisecond or ten at a time, on and back; the time scale", async ({ page }) => {
    const time = async () => Number((await readout(page, "Time").innerText()).replace(/[^\d,]/g, "").replace(",", "."));
    await page.getByRole("group", { name: "Slowed down" }).getByRole("button", { name: "10×" }).click();
    await expect(page.getByRole("group", { name: "Slowed down" }).getByRole("button", { name: "10×" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Close the switch" }).click();
    await expect(async () => expect(await time()).toBeGreaterThan(0.05)).toPass({ timeout: 15_000 });
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
    const at = await time();
    await page.waitForTimeout(300);
    expect(await time()).toBe(at);
    const speedAt = (await readout(page, "Speed").innerText()).trim();

    // On a millisecond, to the next whole one, then on another.
    await page.getByRole("button", { name: "Forward 1 ms" }).click();
    const next = Math.floor(at * 1000 + 1e-6) / 1000 + 0.001;
    await expect.poll(time).toBeCloseTo(next, 3);
    await page.keyboard.press("ArrowRight");
    await expect.poll(time).toBeCloseTo(next + 0.001, 3);
    // Back ten, through the run already kept: slower then.
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "10 ms" }).click();
    await page.getByRole("button", { name: "Back 10 ms" }).click();
    await page.getByRole("button", { name: "Back 10 ms" }).click();
    const back = await time();
    expect(back).toBeLessThan(at);
    expect(Math.abs(back * 100 - Math.round(back * 100))).toBeLessThan(1e-6);
    expect((await readout(page, "Speed").innerText()).trim()).not.toBe(speedAt);
    // Steps on past the end of the run run the motor on.
    for (let k = 0; k < 5; k++) await page.getByRole("button", { name: "Forward 10 ms" }).click();
    await expect.poll(time).toBeCloseTo(back + 0.05, 3);

    await page.getByRole("button", { name: "Carry on" }).click();
    await expect(async () => expect(await time()).toBeGreaterThan(back + 0.06)).toPass({ timeout: 15_000 });
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(readout(page, "Time")).toHaveText("0,000 s");
  });

  test("teacher mode: the voltage slider doubles the current and flashes it", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "DC Motor: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.getByRole("button", { name: "Close the switch" }).click();
    await expect(tm.locator('[data-readout="current"] .tm-readout-value')).toHaveText("3 A");
    await tm.locator(".tm-slider", { hasText: "Voltage" }).locator("input").fill("12");
    await expect(tm.locator('[data-readout="current"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="current"] .tm-readout-value')).toHaveText("6 A");
    await expect(tm.locator(".tm-now")).toContainText("the coil turns clockwise");
    await tm.getByRole("button", { name: "Forward 1 ms" }).click();
    await expect(tm.getByRole("button", { name: "Carry on" })).toBeVisible();
    await expect(tm.locator(".tm-now")).toContainText("Paused");
    await tm.getByRole("button", { name: "Question mode" }).click();
    await expect(tm.locator(".tm-now")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("gas laws", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Gas Laws");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");
  const rows = (page: Page) => page.locator(".gl-table tbody tr");

  test("Boyle's law: halving the volume doubles the pressure, pV stays the same, and the working predicts it", async ({ page }) => {
    await expect(readout(page, "Pressure, p")).toHaveText("99,1 kPa");
    await expect(readout(page, "pV (kPa·cm³)")).toHaveText("3 962");
    await page.getByRole("button", { name: "Record a reading" }).click();
    await page.getByLabel("Volume, V in cm³").fill("20");
    await expect(readout(page, "Pressure, p")).toHaveText("198,1 kPa");
    await expect(readout(page, "pV (kPa·cm³)")).toHaveText("3 962");
    await page.getByRole("button", { name: "Record a reading" }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1)).toContainText("20,0");
    await expect(rows(page).nth(1)).toContainText("198,1");
    await page.locator(".gl-working summary").click();
    await expect(notes(page)).toContainText("p2 = 198,2 kPa (the sensor reads 198,1 kPa)");
    await expect(notes(page)).toContainText("n = 1,60 × 10⁻³ mol");

    // Warming the bath between readings is not a fair test.
    await page.getByLabel("Water bath, θ in °C").fill("50");
    await page.getByRole("button", { name: "Record a reading" }).click();
    await expect(page.locator(".gl-readings")).toContainText("Not a fair test: the temperature changed between readings.");
    await page.getByRole("button", { name: "Take back the last" }).click();
    await expect(page.locator(".gl-unfair")).toHaveCount(0);
  });

  test("Charles' law and the pressure law; the graphs, Question mode and the saves", async ({ page }) => {
    await page.getByRole("button", { name: "Charles' law" }).click();
    await expect(page.getByLabel("Volume, V in cm³")).toHaveCount(0);
    await page.getByLabel("Water bath, θ in °C").fill("0");
    await page.getByRole("button", { name: "Record a reading" }).click();
    await page.getByLabel("Water bath, θ in °C").fill("100");
    await page.getByRole("button", { name: "Record a reading" }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(readout(page, "Pressure, p")).toHaveText("101,3 kPa");
    await expect(readout(page, "Temperature")).toHaveText("373 K");
    await expect(page.getByRole("img", { name: "V–θ graph of the readings" })).toBeVisible();
    await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "V–T" }).click();
    await expect(page.getByRole("img", { name: "V–T graph of the readings" })).toBeVisible();

    await page.getByRole("button", { name: "Pressure law" }).click();
    await expect(page.getByLabel("Volume, clamped at in cm³")).toBeVisible();
    await expect(page.locator(".gl-readings")).toContainText("No readings yet.");

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "p/T (kPa·K⁻¹)")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the law, the constant, the line of best fit and the working are hidden.");
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("gas_laws_p_theta_graph.png");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("gas_laws_pressure.png");
  });

  test("teacher mode: the volume slider flashes the pressure, but pV doesn't change", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Gas Laws: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.locator(".tm-slider", { hasText: "Volume" }).locator("input").fill("20");
    await expect(tm.locator('[data-readout="pressure"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="pressure"] .tm-readout-value')).toHaveText("198,1 kPa");
    await expect(tm.locator('[data-readout="constant"] .tm-readout-value')).toHaveText("3 962");
    await expect(tm.locator('[data-readout="constant"].tm-flash')).toHaveCount(0);
    await tm.getByRole("button", { name: "Record a reading" }).click();
    await expect(tm.getByRole("button", { name: "Clear the readings" })).toBeEnabled();
    await expect(tm.locator(".tm-now")).toContainText("halve the volume and the pressure doubles");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
  });
});

test.describe("molecular shape", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Molecular Shape");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");

  test("molecules: methane, water and carbon dioxide, with the working", async ({ page }) => {
    await expect(readout(page, "Shape")).toHaveText("tetrahedral");
    await expect(readout(page, "Bond angle")).toHaveText("109,5°");
    await expect(readout(page, "The molecule")).toHaveText("non-polar");
    await page.getByLabel("The molecule").selectOption("h2o");
    await expect(readout(page, "Bonding + lone pairs")).toHaveText("2 + 2");
    await expect(readout(page, "Shape")).toHaveText("angular (bent)");
    await expect(readout(page, "Bond angle")).toHaveText("104,5°");
    await expect(readout(page, "The molecule")).toHaveText("polar");
    await page.locator(".ms-working summary").click();
    await expect(notes(page)).toContainText("(6 − 2) ÷ 2 = 2");
    await expect(notes(page)).toContainText("O–H: ΔEN = 1,4, polar");
    await page.getByLabel("The molecule").selectOption("co2");
    await expect(readout(page, "Shape")).toHaveText("linear");
    await expect(readout(page, "The molecule")).toHaveText("non-polar");
    await expect(notes(page)).toContainText("The bond dipoles are equal and point symmetrically, so they cancel");
  });

  test("build one: bonding and lone pairs, polar bonds, Question mode and the saves", async ({ page }) => {
    await page.getByRole("button", { name: "Build one" }).click();
    await page.getByLabel("Bonding pairs in", { exact: true }).fill("3");
    await page.getByLabel("Lone pairs in", { exact: true }).fill("1");
    await page.getByLabel("Lone pairs in", { exact: true }).blur();
    await expect(readout(page, "Shape")).toHaveText("trigonal pyramidal");
    await page.getByLabel("Bonding pairs in", { exact: true }).fill("4");
    await page.getByLabel("Bonding pairs in", { exact: true }).blur();
    await expect(page.getByLabel("Lone pairs in", { exact: true })).toHaveCount(0);
    await expect(readout(page, "Shape")).toHaveText("tetrahedral");
    await expect(readout(page, "The molecule")).toHaveText("non-polar");
    await page.getByLabel("Polar bonds (X more electronegative than A)").uncheck();
    await expect(notes(page)).toContainText("Its bonds are non-polar, so the molecule is too.");

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Shape")).toHaveText("?");
    await expect(readout(page, "The molecule")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the shape, the bond angle, the dipoles, the polarity and the working are hidden.");
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("molecular_shape_ax4.png");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the chart…" }).click();
    expect((await download).suggestedFilename()).toBe("molecular_shape_ax4_electronegativity.png");
  });

  test("teacher mode: a lone pair changes the shape, and flashes it", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Molecular Shape: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.getByLabel("The molecule").selectOption("nh3");
    await expect(tm.locator('[data-readout="shape"] .tm-readout-value')).toHaveText("trigonal pyramidal");
    await tm.getByRole("button", { name: "Build one" }).click();
    await tm.locator(".tm-slider", { hasText: "Bonding pairs" }).locator("input").fill("2");
    await tm.locator(".tm-slider", { hasText: "Lone pairs" }).locator("input").fill("2");
    await expect(tm.locator('[data-readout="shape"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="shape"] .tm-readout-value')).toHaveText("angular (bent)");
    await expect(tm.locator(".tm-now")).toContainText("The lone pairs repel more");
    await tm.getByRole("button", { name: "Stop turning" }).click();
    await expect(tm.getByRole("button", { name: "Spin" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
    await expect(readout(page, "Shape")).toHaveText("angular (bent)");
  });
});

test.describe("energy on a track", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Energy on a Track");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");

  test("G10: with no friction the mechanical energy stays the same; the working; a heavier cart", async ({ page }) => {
    await expect(readout(page, "Potential energy")).toHaveText("91,3 J");
    await expect(readout(page, "Kinetic energy")).toHaveText("0,0 J");
    await expect(readout(page, "Mechanical energy")).toHaveText("91,3 J");
    await page.getByRole("button", { name: "Let go" }).click();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(readout(page, "Mechanical energy")).toHaveText("91,3 J");
    await expect(readout(page, "Kinetic energy")).not.toHaveText("0,0 J");
    await page.locator(".et-working summary").click();
    await expect(notes(page)).toContainText("Ep = mgh = (2)(9,8)(4,66) = 91,3 J");
    await expect(notes(page)).toContainText("No friction, so Em stays 91,3 J");
    await page.getByRole("button", { name: "Back to the start" }).click();
    await page.getByLabel("Mass of the cart in kg").fill("4");
    await page.getByLabel("Mass of the cart in kg").blur();
    await expect(readout(page, "Potential energy")).toHaveText(/^18[23],\d J$/);
  });

  test("dragging a point makes a track of your own", async ({ page }) => {
    const canvas = page.locator(".et-scene");
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const k = box.width / 1000;
    // The middle point, 5 m along and 0,3 m up, dragged up to 2 m.
    await page.mouse.move(box.x + 500 * k, box.y + (540 - 0.3 * 82) * k);
    await page.mouse.down();
    await page.mouse.move(box.x + 500 * k, box.y + (540 - 2 * 82) * k, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByLabel("The track", { exact: true })).toHaveValue("custom");
    await page.getByLabel("The track", { exact: true }).selectOption("hill");
    await expect(page.getByLabel("The track", { exact: true })).toHaveValue("hill");
  });

  test("G12: friction's work brings the cart to rest, W_nc = ΔEk + ΔEp; Question mode and the saves", async ({ page }) => {
    await page.getByRole("button", { name: "G12: with friction" }).click();
    await page.getByLabel("Friction, μ in").fill("0,25");
    await page.getByLabel("Friction, μ in").blur();
    await page.getByRole("button", { name: "Let go" }).click();
    await expect(page.getByRole("button", { name: "Let go" })).toBeVisible({ timeout: 20000 });
    await expect(readout(page, "Speed, v")).toHaveText("0 m·s⁻¹");
    await expect(readout(page, "Friction's work")).toHaveText(/^−\d+,\d J$/);
    await page.locator(".et-working summary").click();
    await expect(notes(page)).toContainText("Wnc = ΔEk + ΔEp");

    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Speed, v")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the speed, the kinetic and mechanical energy, friction's work and the working are hidden.");
    await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Energy–time" }).click();
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("energy_track_energy_time.png");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("energy_track.png");
  });

  test("teacher mode: the mass slider flashes the energies", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Energy on a Track: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.locator(".tm-slider", { hasText: "Mass of the cart" }).locator("input").fill("4");
    await expect(tm.locator('[data-readout="ep"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="height"].tm-flash')).toHaveCount(0);
    await tm.getByRole("button", { name: "Let go" }).click();
    await expect(tm.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(tm.locator(".tm-now")).toContainText("stays");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});

test.describe("refraction and TIR", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Refraction and TIR");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");
  const setup = (page: Page, name: string) => page.getByRole("group", { name: "The set-up" }).getByRole("button", { name }).click();
  const angle = async (page: Page, label: string, v: string) => {
    await page.getByLabel(`${label} in °`).fill(v);
    await page.getByLabel(`${label} in °`).blur();
  };

  test("a boundary: Snell's law, then total internal reflection past the critical angle", async ({ page }) => {
    await expect(readout(page, "Angle of refraction")).toHaveText("25,4°");
    await expect(readout(page, "Critical angle")).toHaveText("none");
    await page.locator(".rf-working summary").click();
    await expect(notes(page)).toContainText("sin θ2 = 0,429, so θ2 = 25,4°");
    await page.getByLabel("The light starts in").selectOption("glass");
    await page.getByLabel("It goes into").selectOption("air");
    await expect(readout(page, "Critical angle")).toHaveText("41,8°");
    await expect(readout(page, "Angle of refraction")).toHaveText("74,6°");
    await angle(page, "Angle of incidence", "50");
    await expect(readout(page, "Angle of refraction")).toHaveText("none: TIR");
    await expect(readout(page, "Light reflected")).toHaveText("100 %");
    await expect(notes(page)).toContainText("total internal reflection");
  });

  test("the semicircular block: readings, the sin–sin graph's gradient, and TIR through the curved side", async ({ page }) => {
    await setup(page, "Semicircular block");
    for (const a of ["20", "40", "60"]) {
      await angle(page, "Angle in the air", a);
      await page.getByRole("button", { name: "Record a reading" }).click();
    }
    await expect(page.locator(".rf-table tbody tr")).toHaveCount(3);
    await expect(readout(page, "n from the graph")).toHaveText(/^1,(49|50|51|52)$/);
    await page.getByRole("button", { name: "Take back the last" }).click();
    await expect(page.locator(".rf-table tbody tr")).toHaveCount(2);
    await page.getByRole("group", { name: "The light enters" }).getByRole("button", { name: "The curved side" }).click();
    await angle(page, "Angle in the glass", "45");
    await expect(readout(page, "Angle in the air")).toHaveText("none: TIR");
    await expect(page.getByRole("button", { name: "Record a reading" })).toBeDisabled();
    // A new block clears the readings: they belong to the old one.
    await page.getByLabel("The block's refractive index in").fill("1,6");
    await page.getByLabel("The block's refractive index in").blur();
    await expect(page.locator(".rf-table")).toHaveCount(0);
  });

  test("an optical fibre keeps the light in, until it enters too steeply; the prism's spectrum", async ({ page }) => {
    await setup(page, "Optical fibre");
    await expect(readout(page, "The light")).toHaveText("kept in");
    await expect(readout(page, "Critical angle")).toHaveText("69°");
    await angle(page, "Entry angle", "60");
    await expect(readout(page, "The light")).toHaveText("leaks out");

    await setup(page, "Prism");
    const red = parseFloat((await readout(page, "Red deviated by").innerText()).replace(",", "."));
    const violet = parseFloat((await readout(page, "Violet deviated by").innerText()).replace(",", "."));
    expect(violet).toBeGreaterThan(red);
    await page.getByLabel("The light", { exact: true }).selectOption("red");
    await expect(readout(page, "Deviation of red")).toHaveText(/^\d+,\d°$/);
    await expect(notes(page)).toContainText("isn't split");
  });

  test("Question mode hides the answers; the saves are named by the set-up", async ({ page }) => {
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Angle of refraction")).toHaveText("?");
    await expect(notes(page)).toContainText("Question mode: the angles of refraction");
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("refraction_flat.png");
    await setup(page, "Semicircular block");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("refraction_block_graph.png");
  });

  test("teacher mode: the angle slider flashes the angle of refraction, not the critical angle", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Refraction and TIR: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.locator(".tm-slider", { hasText: "Angle of incidence" }).locator("input").fill("60");
    await expect(tm.locator('[data-readout="refraction"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="critical"].tm-flash')).toHaveCount(0);
    await expect(tm.locator(".tm-now")).toContainText("bends towards the normal");
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });

  test("dragging on the picture aims the ray", async ({ page }) => {
    const canvas = page.locator(".rf-aim");
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const k = box.width / 1000;
    // Up and to the left of the point where the ray meets the boundary, at 45° to the normal.
    await page.mouse.move(box.x + 400 * k, box.y + 200 * k);
    await page.mouse.down();
    await page.mouse.move(box.x + 300 * k, box.y + 100 * k, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByLabel("Angle of incidence in °")).toHaveValue("45");
  });
});

test.describe("wave machine", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Wave Machine");
  });
  const readout = (page: Page, label: string) => page.locator(".sim-readout", { hasText: label }).locator(".sim-readout-value");
  const notes = (page: Page) => page.locator(".sim-notes");
  const mode = (page: Page, name: string) => page.getByRole("group", { name: "The wave machine" }).getByRole("button", { name }).click();
  const value = async (page: Page, label: string, v: string) => {
    await page.getByLabel(`${label} in`).fill(v);
    await page.getByLabel(`${label} in`).blur();
  };

  test("waves: v = fλ, transverse or longitudinal; the working", async ({ page }) => {
    await expect(readout(page, "Wavelength")).toHaveText("4 m");
    await expect(readout(page, "Period")).toHaveText("2 s");
    await value(page, "Frequency", "1");
    await expect(readout(page, "Wavelength")).toHaveText("2 m");
    await page.locator(".wm-working summary").click();
    await expect(notes(page)).toContainText("λ = v/f = 2/1 = 2 m");
    await expect(notes(page)).toContainText("at right angles to the direction the wave travels");
    await page.getByRole("group", { name: "The kind of wave" }).getByRole("button", { name: "Longitudinal" }).click();
    await expect(notes(page)).toContainText("parallel to the direction the wave travels");
    await expect(page.getByRole("checkbox", { name: "Compressions, rarefactions and λ" })).toBeChecked();
    // The grid is there at first, and stays away once switched off.
    const grid = page.getByRole("checkbox", { name: "A grid behind the wave" });
    await expect(grid).toBeChecked();
    await grid.uncheck();
    await page.reload();
    await expect(grid).not.toBeChecked();
  });

  test("pulses: superposition where they overlap; Pause and the graph against time", async ({ page }) => {
    await mode(page, "Pulses");
    await value(page, "The right pulse's amplitude", "-0,5");
    await expect(readout(page, "When they overlap exactly")).toHaveText("0 m");
    await page.locator(".wm-working summary").click();
    await expect(notes(page)).toContainText("Equal and opposite: destructive interference");
    await page.getByRole("button", { name: "Send both" }).click();
    // They meet in the middle 3 s after they're sent, at 2 m·s⁻¹.
    await expect(notes(page).locator(".sim-now")).toContainText("The pulses overlap", { timeout: 6000 });
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("button", { name: "Carry on" })).toBeVisible();
    await page.getByRole("group", { name: "The graph" }).getByRole("button", { name: "Displacement–time" }).click();
    await expect(page.getByRole("img", { name: "Displacement–time graph" })).toBeVisible();
  });

  test("reflection: inverted at a fixed end, upright at a free end; standing waves", async ({ page }) => {
    await mode(page, "Reflection");
    await expect(readout(page, "The reflected pulse")).toHaveText("inverted");
    await expect(readout(page, "Phase change")).toHaveText("180°");
    await page.getByRole("group", { name: "The end" }).getByRole("button", { name: "A free end" }).click();
    await expect(readout(page, "The reflected pulse")).toHaveText("upright");
    await page.getByRole("button", { name: "Send a pulse" }).click();
    await expect(notes(page).locator(".sim-now")).toContainText("travels towards the free end");

    await mode(page, "Standing waves");
    await expect(readout(page, "Wavelength")).toHaveText("6,67 m");
    await expect(readout(page, "Frequency")).toHaveText("0,3 Hz");
    await expect(readout(page, "Nodes")).toHaveText("4");
    await value(page, "Harmonic", "2");
    await expect(readout(page, "Wavelength")).toHaveText("10 m");
    await expect(notes(page)).toContainText("Standing waves go beyond the G10 work");
  });

  test("Question mode hides the answers; the saves", async ({ page }) => {
    await page.getByRole("button", { name: "Question mode" }).click();
    await expect(readout(page, "Wavelength")).toHaveText("?");
    await expect(readout(page, "Frequency")).toHaveText("0,5 Hz");
    await expect(notes(page)).toContainText("Question mode: the labels, the wavelength");
    let download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the picture…" }).click();
    expect((await download).suggestedFilename()).toBe("wave_machine_waves.png");
    download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save the graph…" }).click();
    expect((await download).suggestedFilename()).toBe("wave_machine_waves_position.png");
  });

  test("pause, then step a tenth of a second on and back; the time scale; a pulse sent from a moment stepped back to", async ({ page }) => {
    const time = async () => Number((await readout(page, "Time").innerText()).replace(/[^\d,]/g, "").replace(",", "."));
    const slowed = page.getByRole("group", { name: "Slowed down" });
    await slowed.getByRole("button", { name: "2×" }).click();
    await expect(slowed.getByRole("button", { name: "2×" })).toHaveAttribute("aria-pressed", "true");
    await slowed.getByRole("button", { name: "Real time" }).click();
    await expect(async () => expect(await time()).toBeGreaterThan(1)).toPass({ timeout: 15_000 });
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const at = await time();
    await page.waitForTimeout(300);
    expect(await time()).toBe(at);

    // Half a second at a time at first.
    await page.getByRole("button", { name: "Forward 0,5 s" }).click();
    const next = Math.floor(at * 2 + 1e-6) / 2 + 0.5;
    await expect.poll(time).toBeCloseTo(next, 3);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(time).toBeCloseTo(next - 1, 3);
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "10 ms" }).click();
    await page.getByRole("button", { name: "Forward 10 ms" }).click();
    await expect.poll(time).toBeCloseTo(next - 0.99, 3);

    // Pulses: send one, step back to before it left, then send one from there.
    await mode(page, "Pulses");
    await expect(readout(page, "Time")).toHaveText("0,000 s");
    await page.getByRole("button", { name: "Send from the left" }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("group", { name: "Step size" }).getByRole("button", { name: "0,1 s" }).click();
    await page.getByRole("button", { name: "Back 0,1 s" }).click();
    const back = await time();
    await page.getByRole("button", { name: "Send from the right" }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(async () => expect(await time()).toBeGreaterThan(back + 0.2)).toPass({ timeout: 15_000 });
    // Paused first: running, it goes straight on from 0,000 s.
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Back to the start" }).click();
    await expect(readout(page, "Time")).toHaveText("0,000 s");
  });

  test("teacher mode: the frequency slider flashes λ and T, not v", async ({ page }) => {
    await page.getByRole("button", { name: "Show to class" }).click();
    const tm = page.getByRole("dialog", { name: "Wave Machine: teacher mode" });
    await expect(tm).toBeVisible();
    await tm.locator(".tm-slider", { hasText: "Frequency" }).locator("input").fill("1");
    await expect(tm.locator('[data-readout="lambda"].tm-flash')).toHaveCount(1);
    await expect(tm.locator('[data-readout="v"].tm-flash')).toHaveCount(0);
    await expect(tm.locator(".tm-now")).toContainText("v = fλ", { timeout: 6000 });
    await page.keyboard.press("Escape");
    await expect(tm).toHaveCount(0);
  });
});
