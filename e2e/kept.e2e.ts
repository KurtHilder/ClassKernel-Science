import { Page, test as base } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";
import { feel, tiltTo } from "./sensorFeeds";

// What is typed into a tool, or measured with it, stays in its tab
// (src/plugins/shared/useKept.ts): Back, Forward, another tool and a reload all
// find it as it was left.

interface Tool {
  name: string;
  /** Types something, as a person would. */
  type: (page: Page) => Promise<void>;
  /** What was typed is there. */
  typed: (page: Page) => Promise<void>;
  /** It is as it opens the first time. */
  fresh: (page: Page) => Promise<void>;
}

const readings = (page: Page) => page.locator(".pg-table tbody input");
const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
/** One of a row of buttons is the one chosen. */
const chosen = (page: Page, row: string, name: string) => expect(page.getByRole("group", { name: row }).getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");

const TOOLS: Tool[] = [
  {
    name: "Question Variants",
    type: async (page) => {
      await page.getByLabel("Example").selectOption("Current and power");
      await page.getByLabel("Title").fill("Question 7");
      await page.getByLabel("The question").fill("7.1 A resistor of {R} Ω carries {I} A. Calculate the potential difference across it. (3)");
      await page.getByLabel("Remove answer 2").click();
      await page.getByLabel("More versions").click();
    },
    typed: async (page) => {
      await expect(page.getByLabel("Example")).toHaveValue("circuit");
      await expect(page.getByLabel("Title")).toHaveValue("Question 7");
      await expect(page.getByLabel("The question")).toHaveValue(/carries \{I\} A\. Calculate the potential/);
      await expect(page.getByLabel(/^Answer \d+: formula$/)).toHaveCount(1);
      await expect(page.getByLabel("How many versions")).toHaveValue("5");
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Example")).toHaveValue("newton");
      await expect(page.getByLabel("Title")).toHaveValue("Question 3");
      await expect(page.getByLabel("How many versions")).toHaveValue("4");
    },
  },
  {
    name: "Plot Data",
    type: async (page) => {
      for (const [i, text] of ["0,5", "1 200", "1,0", "2 40"].entries()) await readings(page).nth(i).fill(text);
      await page.getByLabel("Title").fill("Force against extension");
      await page.getByLabel("Force it through the origin").check();
    },
    typed: async (page) => {
      for (const [i, text] of ["0,5", "1 200", "1,0", "2 40", ""].entries()) await expect(readings(page).nth(i)).toHaveValue(text);
      await expect(page.getByLabel("Title")).toHaveValue("Force against extension");
      await expect(page.getByLabel("Force it through the origin")).toBeChecked();
      await expect(page.locator("canvas.pg-canvas")).toBeVisible();
    },
    fresh: async (page) => {
      await expect(page.getByRole("button", { name: "Try an example" })).toBeVisible();
      await expect(readings(page).first()).toHaveValue("");
      await expect(page.getByLabel("Title")).toHaveValue("");
      await expect(page.getByLabel("Force it through the origin")).not.toBeChecked();
    },
  },
  {
    name: "Graph Paper",
    type: async (page) => {
      await page.getByLabel("Blocks across", { exact: true }).fill("12");
      await page.getByLabel("Block width (mm)", { exact: true }).fill("7,5");
      await page.getByLabel("Dark line on the y-axis").uncheck();
    },
    typed: async (page) => {
      await expect(page.getByLabel("Blocks across", { exact: true })).toHaveValue("12");
      await expect(page.getByLabel("Block width (mm)", { exact: true })).toHaveValue("7,5");
      await expect(page.getByLabel("Dark line on the y-axis")).not.toBeChecked();
      await expect(page.getByLabel("Arrow at the top")).toBeDisabled();
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Blocks across", { exact: true })).not.toHaveValue("12");
      await expect(page.getByLabel("Dark line on the y-axis")).toBeChecked();
    },
  },
  {
    name: "Kinematic Graphs",
    type: async (page) => {
      await page.getByLabel("Starting velocity (m·s⁻¹)").fill("-3,5");
      await page.getByLabel("Stage 2: lasts, in s").fill("6");
      await click(page, "+ Stage");
      await page.getByLabel("Stage 4: ends at, in m·s⁻¹").fill("-12");
      await click(page, "Question: v–t given");
      await page.getByLabel("Title").fill("A ball thrown up");
    },
    typed: async (page) => {
      await expect(page.getByLabel("Starting velocity (m·s⁻¹)")).toHaveValue("−3,5");
      await expect(page.getByLabel("Stage 2: lasts, in s")).toHaveValue("6");
      await expect(page.getByLabel("Stage 4: ends at, in m·s⁻¹")).toHaveValue("−12");
      await chosen(page, "Position x–t", "Blank");
      await expect(page.getByLabel("Title")).toHaveValue("A ball thrown up");
    },
    fresh: async (page) => {
      await expect(page.getByLabel(/^Stage \d: lasts/)).toHaveCount(3);
      await chosen(page, "Position x–t", "Drawn");
      await expect(page.getByLabel("Title")).toHaveValue("");
    },
  },
  {
    name: "Free-Body Diagrams",
    type: async (page) => {
      await page.getByLabel("Set-up").selectOption("hanging-mass");
      await page.getByLabel("Object 1: name").fill("Block A");
      await page.getByLabel("Object 1, force 3: size, in N").fill("17,5");
      await page.getByLabel("Remove Object 1, force 4").click();
      await click(page, "+ Object");
      await click(page, "Memo: with values");
      await page.getByLabel("Title").fill("Question 3.2");
    },
    typed: async (page) => {
      await expect(page.getByLabel("Set-up")).toHaveValue("hanging-mass");
      await expect(page.getByLabel("Object 1: name")).toHaveValue("Block A");
      await expect(page.getByLabel("Object 1, force 3: size, in N")).toHaveValue("17,5");
      await expect(page.getByLabel(/^Object 1, force \d: size/)).toHaveCount(3);
      await expect(page.getByLabel(/^Object \d: name$/)).toHaveCount(3);
      await expect(page.getByRole("button", { name: "Memo: with values" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByLabel("Title")).toHaveValue("Question 3.2");
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Set-up")).toHaveValue("pulled-box");
      await expect(page.getByLabel(/^Object \d: name$/)).toHaveCount(1);
      await expect(page.getByLabel("Title")).toHaveValue("");
    },
  },
  {
    name: "Energy Profiles",
    type: async (page) => {
      await click(page, "Endothermic");
      await page.getByLabel("Activated complex (kJ)", { exact: true }).fill("245");
      await page.getByLabel("Catalysed path (dashed)").check();
      await page.getByLabel("Catalysed peak (kJ)", { exact: true }).fill("150");
      await page.getByLabel("Title").fill("Question 5.3");
    },
    typed: async (page) => {
      await chosen(page, "Type of reaction", "Endothermic");
      await expect(page.getByLabel("Activated complex (kJ)", { exact: true })).toHaveValue("245");
      await expect(page.getByLabel("Catalysed peak (kJ)", { exact: true })).toHaveValue("150");
      await expect(page.getByLabel("Title")).toHaveValue("Question 5.3");
    },
    fresh: async (page) => {
      await chosen(page, "Type of reaction", "Exothermic");
      await expect(page.getByLabel("Catalysed path (dashed)")).not.toBeChecked();
      await expect(page.getByLabel("Title")).toHaveValue("");
    },
  },
  {
    name: "pH Curves",
    type: async (page) => {
      await page.getByLabel("Solution in the flask").selectOption("ch3cooh");
      await page.getByLabel("Flask volume in cm³").fill("20");
      await page.getByLabel("Indicator", { exact: true }).selectOption("universal");
      await click(page, "+5,00");
      await click(page, "+0,50");
      await click(page, "Record");
      await click(page, "Record the titre");
    },
    typed: async (page) => {
      await expect(page.getByLabel("Solution in the flask")).toHaveValue("ch3cooh");
      await expect(page.getByLabel("Flask volume in cm³")).toHaveValue("20");
      await expect(page.getByLabel("Indicator", { exact: true })).toHaveValue("universal");
      await expect(page.locator(".ti-readout", { hasText: "Burette reading" })).toContainText("5,50 cm³");
      await expect(page.locator(".ti-readings tbody tr")).toHaveCount(1);
      await expect(page.locator(".ti-titres tbody tr").last()).toContainText("5,50");
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Solution in the flask")).toHaveValue("hcl");
      await expect(page.locator(".ti-readout", { hasText: "Burette reading" })).toContainText("0,00 cm³");
      await expect(page.locator(".ti-titres")).toHaveCount(0);
    },
  },
  {
    name: "Galvanic Cells",
    type: async (page) => {
      await page.getByLabel("Left beaker").selectOption("mg");
      await page.getByLabel("Right beaker").selectOption("h");
      await page.getByLabel("p(H₂) in kPa").fill("55");
      await page.getByLabel("Temperature in kelvin").fill("310,5");
      await page.getByLabel("Connect a resistor and an ammeter across the cell").check();
      await page.getByLabel("Resistor in ohms").fill("47");
    },
    typed: async (page) => {
      await expect(page.getByLabel("Left beaker")).toHaveValue("mg");
      await expect(page.getByLabel("Right beaker")).toHaveValue("h");
      await expect(page.getByLabel("p(H₂) in kPa")).toHaveValue("55");
      await expect(page.getByLabel("Temperature in kelvin")).toHaveValue("310,5");
      await expect(page.getByLabel("Resistor in ohms")).toHaveValue("47");
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Left beaker")).toHaveValue("zn");
      await expect(page.getByLabel("Right beaker")).toHaveValue("cu");
      await expect(page.getByLabel("Resistor in ohms")).toHaveCount(0);
    },
  },
  {
    name: "Electrolytic Cells",
    type: async (page) => {
      await page.getByLabel("Set-up").selectOption("plate-cu");
      await page.getByLabel("Current in amperes").fill("3,5");
      await page.getByLabel("Switch off after, in minutes").fill("45");
      await page.getByRole("group", { name: "Running speed" }).getByText("×600", { exact: true }).click();
      await click(page, "Switch on");
      await expect(page.locator(".ec-clock").first()).toContainText("t = 45 min 00 s", { timeout: 15_000 });
    },
    typed: async (page) => {
      await expect(page.getByLabel("Set-up")).toHaveValue("plate-cu");
      await expect(page.getByLabel("Current in amperes")).toHaveValue("3,5");
      await expect(page.getByLabel("Switch off after, in minutes")).toHaveValue("45");
      await chosen(page, "Running speed", "×600");
      await expect(page.locator(".ec-clock").first()).toContainText("t = 45 min 00 s");
      await expect(page.getByRole("button", { name: "Switch on" })).toBeDisabled();
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Set-up")).toHaveValue("cucl2");
      await expect(page.locator(".ec-clock").first()).toContainText("t = 0 min 00 s");
    },
  },
  {
    name: "Tilt Meter",
    type: async (page) => {
      await click(page, "Start");
      await tiltTo(page, 5);
      await expect(page.locator(".sensor-big")).toHaveText("5,0°");
      await click(page, "Set zero on the bench");
      for (const ramp of [30, 20]) {
        await tiltTo(page, 5 + ramp);
        await expect(page.locator(".sensor-big")).toHaveText(`${ramp},0°`);
        await click(page, "Keep this trial");
        await tiltTo(page, 5);
        await expect(page.locator(".sensor-big")).toHaveText("0,0°");
        await click(page, "Redo this trial"); // the ramp was still on its way down
      }
      await click(page, "Stop");
    },
    typed: async (page) => {
      await expect(page.locator(".tm-zero-state")).toContainText("Zeroed");
      await expect(page.locator(".tm-trials tbody tr")).toHaveText([/^130,0°/, /^220,0°/]);
      await expect(page.locator(".tm-trials tfoot")).toContainText("25,0°");
    },
    fresh: async (page) => {
      await expect(page.locator(".tm-zero-state")).toContainText("Not zeroed");
      await expect(page.locator(".tm-trials")).toHaveCount(0);
    },
  },
  {
    name: "Motion Sensor",
    type: async (page) => {
      await page.getByLabel("Your mass, in kg").fill("72,5");
      await click(page, "Start");
      await feel(page, 9.8);
      await expect(page.locator(".ms-reading")).toHaveText("0,00m·s⁻²");
      await feel(page, 11.8);
      await expect(page.locator(".ms-reading")).toHaveText("+2,00m·s⁻²");
      await click(page, "Stop");
    },
    typed: async (page) => {
      await expect(page.getByLabel("Your mass, in kg")).toHaveValue("72,5");
      await expect(page.getByRole("heading", { name: "The run" })).toBeVisible();
      await expect(page.locator(".ms-stats")).toContainText("+2,00 m·s⁻²");
      await expect(page.getByRole("button", { name: "Save CSV…" })).toBeEnabled();
    },
    fresh: async (page) => {
      await expect(page.getByLabel("Your mass, in kg")).toHaveValue("60");
      await expect(page.getByRole("heading", { name: "The graph" })).toBeVisible();
    },
  },
  {
    name: "Stopwatch",
    type: async (page) => {
      await click(page, "Start");
      await click(page, "Lap");
    },
    typed: async (page) => {
      await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
      await expect(page.locator(".sw-laps tbody tr:not(.current)")).toHaveCount(1);
    },
    fresh: async (page) => {
      await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
      await expect(page.locator(".sw-laps")).toHaveCount(0);
    },
  },
  {
    name: "Refraction and TIR",
    type: async (page) => {
      for (const angle of ["20", "60"]) {
        await page.getByLabel("Angle in the air in °").fill(angle);
        await click(page, "Record a reading");
      }
    },
    typed: async (page) => expect(page.locator(".rf-table tbody tr")).toHaveText([/^120°13°/, /^260°35°/]),
    fresh: async (page) => {
      await click(page, "Semicircular block");
      await expect(page.getByText("No readings yet.")).toBeVisible();
    },
  },
  {
    name: "Gas Laws",
    type: async (page) => {
      await click(page, "Record a reading");
      await page.getByLabel("Volume, V in cm³").fill("20");
      await click(page, "Record a reading");
      await click(page, "Charles' law");
      await click(page, "Record a reading");
    },
    typed: async (page) => {
      const rows = page.locator(".gl-table tbody tr");
      await click(page, "Boyle's law");
      await expect(rows).toHaveCount(2);
      await expect(rows.last()).toContainText("198,1");
      await click(page, "Charles' law");
      await expect(rows).toHaveCount(1);
    },
    fresh: async (page) => expect(page.getByText("No readings yet.")).toBeVisible(),
  },
  {
    name: "Faraday's Law",
    type: async (page) => {
      await click(page, "Fast");
      await click(page, "Push it in");
      await expect(page.locator(".em-log tbody tr")).toHaveCount(1);
      await click(page, "Drop");
      await page.getByLabel("Slow motion (a tenth of real speed)").uncheck();
      await click(page, "Drop it");
      await click(page, "Record the first peak");
    },
    typed: async (page) => {
      await click(page, "Magnet & coil");
      await expect(page.locator(".em-log tbody tr")).toContainText("N-pole pushed into the coil, fast");
      await click(page, "Drop");
      await expect(page.locator(".em-trials tbody tr").first()).toContainText(/0,\d\d/);
    },
    fresh: async (page) => {
      await expect(page.getByRole("button", { name: "Push it in" })).toBeVisible();
      await expect(page.locator(".em-log tbody tr")).toHaveCount(0);
      await click(page, "Drop");
      await expect(page.locator(".em-trials tbody tr").first()).not.toContainText(",");
      await click(page, "Magnet & coil");
    },
  },
];

for (const { name, type, typed, fresh } of TOOLS) {
  test(`${name}: what is typed stays until the tab is closed`, async ({ page, context }) => {
    await openTool(page, name);
    await fresh(page);
    await type(page);
    await typed(page);

    await page.goBack();
    await expect(page.locator(".site-tool").first()).toBeVisible();
    await page.goForward();
    await typed(page);

    await page.reload();
    await typed(page);

    await openTool(page, "Clock");
    await openTool(page, name);
    await typed(page);

    // Another tab has a sheet of its own, and what is done there changes nothing here.
    const other = await context.newPage();
    await other.goto(page.url());
    await fresh(other);
    await other.close();
    await page.reload();
    await typed(page);
  });
}

test("Reset puts back the example in Question Variants, and the empty sheet in Plot Data", async ({ page }) => {
  const [variants, plot] = TOOLS;
  await openTool(page, variants.name);
  await variants.type(page);
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByLabel("Example")).toHaveValue("circuit");
  await expect(page.getByLabel("The question")).not.toHaveValue(/Calculate the potential difference across it/);
  await expect(page.getByLabel(/^Answer \d+: formula$/)).not.toHaveCount(1);

  await openTool(page, plot.name);
  await plot.type(page);
  await page.getByRole("button", { name: "Reset" }).click();
  await plot.fresh(page);
  await page.reload();
  await plot.fresh(page);
});

test("a running stopwatch goes on over a reload", async ({ page }) => {
  await openTool(page, "Stopwatch");
  await click(page, "Start");
  const started = Date.now();
  await click(page, "Lap");
  await page.reload();
  await page.getByRole("button", { name: "Pause" }).click();
  const waited = Date.now() - started; // the whole reload counts, though nothing was there to count it
  const [minutes, seconds, hundredths] = (await page.locator(".sw-laps .current td").last().innerText()).split(/[:,]/).map(Number);
  expect((minutes * 60 + seconds) * 1000 + hundredths * 10).toBeGreaterThan(waited - 500);
});

test("Refraction's readings don't come back once another tab has changed the block", async ({ page, context }) => {
  await openTool(page, "Refraction and TIR");
  await click(page, "Semicircular block");
  await click(page, "Record a reading");
  await expect(page.locator(".rf-table tbody tr")).toHaveCount(1);
  // Each tab saves 0,3 s after a change (src/lib/saved.ts), or as soon as the visitor leaves it for the other one.
  const written = (tab: Page) => expect.poll(() => tab.evaluate(() => localStorage.getItem("classkernel.refraction.params")));
  await written(page).toContain('"setup":"block"');
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel("The block's refractive index in").fill("1,6");
  await other.getByLabel("The block's refractive index in").blur();
  await written(other).toContain('"blockN":1.6');
  await page.reload();
  await expect(page.getByLabel("The block's refractive index in")).toHaveValue("1,6");
  await expect(page.getByText("No readings yet.")).toBeVisible();
});

test("a cell left running comes back paused, as far as it had run", async ({ page }) => {
  await openTool(page, "Electrolytic Cells");
  const clock = page.locator(".ec-clock").first();
  await click(page, "Switch on");
  await expect(clock).toContainText(/t = [1-9]\d* min/); // or more: it runs a minute a second, as often as this looks
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch on" })).toBeEnabled();
  await expect(clock).toContainText(/t = [1-9]\d* min/);
  const stopped = await clock.textContent();
  await click(page, "Switch on");
  await expect(clock).not.toHaveText(stopped!);

  await openTool(page, "Galvanic Cells");
  const zinc = page.getByLabel("[Zn²⁺] in mol·dm⁻³");
  await page.getByRole("group", { name: "Running speed" }).getByText("×20", { exact: true }).click();
  await click(page, "Run the cell");
  await expect(zinc).not.toHaveValue("1");
  await page.reload();
  await expect(page.getByRole("button", { name: "Run the cell" })).toBeEnabled();
  await expect(zinc).toHaveValue(/^1,\d+/);
  await chosen(page, "Running speed", "×20");
});

test("the Tilt Meter's trials can be cleared for the next group", async ({ page }) => {
  await openTool(page, "Tilt Meter");
  await TOOLS.find((t) => t.name === "Tilt Meter")!.type(page);
  await click(page, "Clear the trials");
  await expect(page.locator(".tm-trials")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".tm-trials")).toHaveCount(0);
  await expect(page.locator(".tm-zero-state")).toContainText("Zeroed");
});

// Without the check for errors in the console: this one is meant to be there.
base("work that a tool can't show again is let go, so that a reload does start the tool afresh", async ({ page }) => {
  await page.goto("./#/question-variants");
  await page.getByLabel("Title").fill("Question 7");
  // As if another version of the site had kept a way of rounding that this one doesn't know.
  await page.evaluate(() => {
    const key = "classkernel.kept.question-variants.work";
    sessionStorage.setItem(key, sessionStorage.getItem(key)!.replace(/"rounding":"\w+"/, '"rounding":"sf200"'));
  });
  await page.reload();
  await expect(page.locator("main")).toContainText("stopped working");
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("Question 3");
});
