import { readFileSync } from "node:fs";
import { expect, openTool, test } from "./fixtures";

// The three assessment tools of the full toolbox: free-body diagrams, energy
// profiles and question variants. (The tests run unlocked; access.e2e.ts
// checks they are locked on a fresh browser.)

test.describe("free-body diagrams", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Free-Body Diagrams");
  });

  test("starts from a set-up, reads back the net force and saves the question or the memo version", async ({ page }) => {
    await expect(page.locator(".fb-net")).toContainText("The box: Fnet = 28,7 N right.");
    await expect(page.locator("canvas.fb-canvas")).toBeVisible();

    const question = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await question).suggestedFilename()).toBe("the-box-question.png");

    await page.getByRole("button", { name: "Memo: with values" }).click();
    await page.getByLabel("Title").fill("Question 3.2");
    const memo = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await memo).suggestedFilename()).toBe("question-32.png");
  });

  test("two objects joined by a string share one acceleration; a third can be added, no more", async ({ page }) => {
    await page.getByLabel("Set-up").selectOption("two-blocks");
    await expect(page.locator(".fb-net li")).toHaveText(["The 3 kg block: Fnet = 7,65 N right.", "The 5 kg block: Fnet = 12,75 N right."]);
    await page.getByRole("button", { name: "+ Object" }).click();
    await expect(page.locator(".fb-net li")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "+ Object" })).toHaveCount(0);
    await page.getByRole("button", { name: "Remove object 3", exact: true }).click();
    await expect(page.locator(".fb-net li")).toHaveCount(2);
  });

  test("a force at an angle takes its angle to the horizontal; the forces can be balanced", async ({ page }) => {
    await page.getByLabel("Set-up").selectOption("lift");
    await expect(page.locator(".fb-net")).toContainText("The lift: Fnet = 1\u00a0440 N up.");
    // Make the tension equal the weight: the lift moves at constant velocity.
    await page.getByLabel("Object 1, force 2: size, in N").fill("11760");
    await page.getByLabel("Object 1, force 2: size, in N").blur();
    await expect(page.locator(".fb-net")).toContainText("The lift: the forces balance (Fnet = 0).");
    await page.getByLabel("Object 1, force 2: direction").selectOption("up-right");
    await expect(page.getByLabel("Object 1, force 2: angle to the horizontal, in degrees")).toHaveValue("30");
  });
});

test.describe("energy profiles", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Energy Profiles");
  });

  test("an exothermic reaction by default; Endothermic swaps the reactants and the products", async ({ page }) => {
    await expect(page.locator(".ep-controls")).toContainText("Exothermic: energy is released, ΔH < 0. ΔH = −140 kJ; Ea = 130 kJ.");
    await page.getByRole("button", { name: "Endothermic" }).click();
    await expect(page.locator(".ep-controls")).toContainText("Endothermic: energy is absorbed, ΔH > 0. ΔH = +140 kJ; Ea = 270 kJ.");
    await page.getByRole("checkbox", { name: "Catalysed path (dashed)" }).check();
    await expect(page.locator(".ep-controls")).toContainText("Ea with the catalyst = 200 kJ");
  });

  test("energies that can't be right are pointed out, and nothing is saved until they are fixed", async ({ page }) => {
    await page.getByLabel("Activated complex (kJ)").fill("20");
    await page.getByLabel("Activated complex (kJ)").blur();
    await expect(page.getByRole("alert")).toHaveText("The activated complex must be higher than both the reactants and the products.");
    await expect(page.getByRole("button", { name: "Save PNG…" })).toBeDisabled();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("saves the memo version, and the question version without the arrows", async ({ page }) => {
    const memo = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await memo).suggestedFilename()).toBe("energy-profile-exothermic.png");
    await page.getByRole("button", { name: "Question: no arrows" }).click();
    await expect(page.getByRole("checkbox", { name: "Ea arrow" })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: "ΔH arrow" })).not.toBeChecked();
    const question = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save PNG…" }).click();
    expect((await question).suggestedFilename()).toBe("energy-profile-exothermic-question.png");
  });
});

test.describe("question variants", () => {
  test.beforeEach(async ({ page }) => {
    await openTool(page, "Question Variants");
  });

  test("shows each version and the memo, and downloads them as a Word document", async ({ page }) => {
    const paper = page.locator(".qv-paper");
    await expect(paper.locator("h2")).toHaveText(["Version A", "Version B", "Version C", "Version D", "Memo: Question 3"]);
    await expect(paper.locator(".qv-table tbody tr")).toHaveCount(4);
    await expect(paper).not.toContainText("{m}");

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Word document…" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("question-3-4-versions.docx");
    const bytes = readFileSync((await file.path())!);
    // A zip (PK…), holding the document Word opens.
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(bytes.toString("latin1")).toContain("word/document.xml");
  });

  test("a soft return pasted from Word or PowerPoint still makes a file that opens", async ({ page }) => {
    // Shift+Enter comes across as the hidden character U+000B, which a Word file may not hold.
    const question = page.getByLabel("The question");
    await question.fill((await question.inputValue()).replace(" is pulled along", "\u000Bis pulled along"));
    const lines = page.locator(".qv-paper .qv-para");
    await expect(lines.nth(1)).toHaveText(/^A trolley of mass [\d,]+ kg$/);
    await expect(lines.nth(2)).toHaveText(/^is pulled along a horizontal, frictionless surface/);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Word document…" }).click();
    // The document isn't squeezed inside the file, so its text can be read as it stands.
    const file = readFileSync((await (await download).path())!, "utf8");
    const end = "</w:document>";
    const xml = file.slice(file.indexOf("<w:document "), file.indexOf(end) + end.length);
    expect(xml).toContain("is pulled along a horizontal, frictionless surface");
    // The browser reads XML as strictly as Word does: one character that isn't allowed, and it gives up.
    const problem = await page.evaluate((text) => new DOMParser().parseFromString(text, "application/xml").querySelector("parsererror")?.textContent ?? "", xml);
    expect(problem).toBe("");
  });

  test("New numbers draws other numbers; more versions add more", async ({ page }) => {
    const firstQuestion = page.locator(".qv-paper .qv-para").nth(1);
    const before = await firstQuestion.textContent();
    // Each draw is random; a few tries make a repeat of the same numbers all but impossible.
    let changed = false;
    for (let i = 0; i < 5 && !changed; i++) {
      await page.getByRole("button", { name: "New numbers" }).click();
      changed = (await firstQuestion.textContent()) !== before;
    }
    expect(changed).toBe(true);
    await page.getByRole("button", { name: "More versions" }).click();
    await expect(page.locator(".qv-paper .qv-table tbody tr")).toHaveCount(5);
  });

  test("a formula or a blank that doesn't fit is pointed out; a blank can be added as a number", async ({ page }) => {
    await page.getByLabel("Answer 1: formula").fill("F / (m");
    await expect(page.getByRole("alert")).toHaveText("3.1: A closing bracket is missing.");
    await expect(page.getByRole("button", { name: "Download Word document…" })).toBeDisabled();
    await page.getByLabel("Answer 1: formula").fill("F / m");

    await page.getByLabel("The question").fill("A car of mass {M} kg …\n3.1 Calculate. (3)");
    await expect(page.getByRole("alert")).toContainText("The question has a blank {M} with no number of that name.");
    await page.getByRole("button", { name: "+ {M}" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator(".qv-paper .qv-para").nth(1)).toHaveText(/A car of mass \d+ kg/);
  });

  test("an example replaces the question", async ({ page }) => {
    await page.getByLabel("Example").selectOption("stoichiometry");
    await expect(page.getByLabel("The question")).toHaveValue(/calcium carbonate/);
    await expect(page.locator(".qv-paper")).toContainText("Given: m = ");
    await expect(page.locator(".qv-paper")).toContainText("M = 100 g·mol⁻¹");
  });
});
