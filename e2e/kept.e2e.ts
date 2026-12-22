import { Page, test as base } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// What is typed into a tool stays in its tab (src/plugins/shared/useKept.ts):
// Back, Forward, another tool and a reload all find it as it was left.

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

// Without the check for errors in the console: this one is meant to be there.
base("work that a tool can't show again is let go, so that a reload does start the tool afresh", async ({ page }) => {
  await page.goto("/#/question-variants");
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
