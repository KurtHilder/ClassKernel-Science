import { Page } from "@playwright/test";
import { expect, openTool, test } from "./fixtures";

// Words that must stand out from what is behind them: small lettering needs a contrast of 4,5 : 1 (WCAG 2).

/** The contrast between some words and the nearest colour behind them. */
function contrast(page: Page, words: string) {
  return page.locator(words).first().evaluate((el) => {
    const parts = (colour: string) => (colour.match(/[\d.]+/g) ?? []).map(Number);
    const light = (colour: string) => {
      const [r, g, b] = parts(colour).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let behind: Element = el;
    while (parts(getComputedStyle(behind).backgroundColor)[3] === 0) behind = behind.parentElement!;
    const [a, b] = [light(getComputedStyle(el).color), light(getComputedStyle(behind).backgroundColor)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

async function choose(page: Page, theme: string) {
  await page.getByRole("group", { name: "Colours" }).getByRole("button", { name: theme }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
}

for (const theme of ["Light", "Dark"]) {
  test(`Periodic Table: the ions' names can be read on their cards in the ${theme.toLowerCase()} theme`, async ({ page }) => {
    await choose(page, theme);
    await openTool(page, "Periodic Table");
    await page.locator("main .md-tab", { hasText: "Polyatomic ions" }).click();
    for (const card of [".positive", ".negative"])
      await expect.poll(() => contrast(page, `.ion-card${card} .ion-card-name`), `the contrast on a ${card} card`).toBeGreaterThan(4.5);
  });

  test(`Noise Meter: the level and the line under it can be read on a phone in the ${theme.toLowerCase()} theme`, async ({ page }) => {
    await choose(page, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTool(page, "Noise Meter");
    await expect(page.getByText("Press Start to listen")).toBeVisible();
    for (const small of [".nm-db", ".nm-status"])
      await expect.poll(() => contrast(page, small), `the contrast of ${small}`).toBeGreaterThan(4.5);
  });
}
