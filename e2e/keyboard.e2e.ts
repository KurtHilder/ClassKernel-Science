import { Page } from "@playwright/test";
import { ALL_TOOLS, expect, openTool, test } from "./fixtures";

// Using the site with the keyboard or a screen reader. ClassKernel Science's own.

const toClass = (page: Page) => page.getByRole("button", { name: "Show to class" });
const teacherMode = (page: Page) => page.locator(".teacher-mode");
/** Whether the keyboard is in teacher mode, rather than on the page under it. */
const inTeacherMode = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".teacher-mode"));

test("the keyboard stays in teacher mode, and goes back to Show to class", async ({ page }) => {
  await openTool(page, "Circuits");
  await toClass(page).focus();
  await page.keyboard.press("Enter");
  await expect(teacherMode(page)).toBeFocused();
  const stops = new Set<string>();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 70; i++) {
      await page.keyboard.press(key);
      expect(await inTeacherMode(page), `${key}, ${i + 1} times`).toBe(true);
      if (key === "Tab") stops.add(await page.evaluate(() => document.activeElement!.outerHTML.slice(0, 200)));
    }
  }
  expect(stops.size, "it goes round all the controls").toBeGreaterThan(5);
  await expect(teacherMode(page).getByRole("button", { name: "Close teacher mode" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(teacherMode(page)).toHaveCount(0);
  await expect(toClass(page)).toBeFocused();
});

test("← and → step through time in teacher mode after a button is tapped", async ({ page }) => {
  await openTool(page, "Collisions");
  await toClass(page).click();
  await teacherMode(page).getByRole("button", { name: "Run", exact: true }).click();
  await teacherMode(page).getByRole("button", { name: "Pause" }).click();
  const time = teacherMode(page).getByRole("slider", { name: "Time into the run" });
  const at = async () => Number(await time.inputValue());
  const paused = await at();
  await page.keyboard.press("ArrowRight");
  await expect.poll(at).toBeGreaterThan(paused);
  const later = await at();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(at).toBeLessThan(later);
});

test("two rows of the data sheet picked with the keyboard make a cell", async ({ page }) => {
  await openTool(page, "Periodic Table");
  await page.getByRole("tab", { name: "Data sheet" }).click();
  const row = (id: string) => page.locator(`.ds-table tr[data-id='${id}'] button`);
  await row("zn").focus();
  await page.keyboard.press("Enter");
  await expect(row("zn")).toHaveAttribute("aria-pressed", "true");
  await row("cu2").focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".ds-cell")).toContainText("Cathode (reduction)");
});

test("in every tool: no heading skips a level, and every field, button, picture and heading of a column has a name", async ({ page }) => {
  const found: string[] = [];
  for (const id of ALL_TOOLS) {
    await page.evaluate((to) => (location.hash = `#/${to}`), id);
    await expect(page.locator(".plugin-body > *").first()).toBeVisible();
    // Plot Data's picture comes with its example.
    if (id === "plot-data") await page.getByRole("button", { name: "Try an example" }).click();
    const wrong = await page.evaluate(() => {
      const seen = (el: Element) => el.getClientRects().length > 0 && !el.closest("[aria-hidden='true']");
      const all = (what: string) => Array.from(document.querySelectorAll<HTMLElement>(what)).filter(seen);
      const wrong: string[] = [];
      let level = 0;
      for (const heading of all("h1, h2, h3, h4, h5, h6")) {
        const next = Number(heading.tagName[1]);
        if (next > level + 1) wrong.push(`heading ${level} to ${next}: ${heading.innerText}`);
        level = next;
      }
      const named = (el: HTMLElement) => !!(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title || el.textContent?.trim());
      for (const el of all("button, a[href], th, canvas, main svg[role='img']")) if (!named(el)) wrong.push(el.outerHTML.slice(0, 120));
      for (const el of all("input, select, textarea") as Array<HTMLInputElement>) if (!named(el) && !el.labels?.length) wrong.push(el.outerHTML.slice(0, 120));
      return wrong;
    });
    found.push(...wrong.map((what) => `${id}: ${what}`));
  }
  expect(found).toEqual([]);
});
