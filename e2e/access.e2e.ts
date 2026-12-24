import { Page, devices } from "@playwright/test";
import { expect, test } from "./fixtures";
import { ACCESS_KEY, PASSWORD_HASH } from "../src/tools/access";
import { PRIVACY_UPDATED } from "../src/tools/contact";

// Free and full access (src/tools/access.ts, AccessDialog.tsx, PrivacyNotice.tsx):
// the tools anyone can open, the greyed-out ones that ask for the password,
// Request access, and the privacy notice. These tests start with nothing
// remembered, as a first visit does. The real password is never typed here
// (the repository is public): a remembered unlock stands in for it.

test.use({ storageState: { cookies: [], origins: [] } });

const LOCKED = [
  "Noise Meter",
  "Free-Body Diagrams",
  "Energy Profiles",
  "Question Variants",
  "Trampoline",
  "Energy on a Track",
  "DC Motor",
  "Faraday's Law",
  "Circuits",
  "Photoelectric Effect",
  "Fields",
  "Refraction and TIR",
  "Wave Machine",
  "Chemical Equilibrium",
  "Galvanic Cells",
  "Electrolytic Cells",
  "Particle Model",
  "Limiting Reactants",
  "Gas Laws",
  "Molecular Shape",
  "Tilt Meter",
  "Motion Sensor",
  "Magnetic Compass",
  "Pitch Meter",
];

const title = (page: Page) => page.locator(".top-bar-title");
const dialog = (page: Page) => page.getByRole("dialog");
const row = (page: Page, name: string) => page.locator(".site-tool").filter({ has: page.getByText(name, { exact: true }) });

/** As if the password had been typed on this browser before. */
async function rememberUnlock(page: Page, value = PASSWORD_HASH) {
  await page.evaluate(([key, v]) => localStorage.setItem(key, v), [ACCESS_KEY, value]);
  await page.reload();
  await expect(page.locator(".site-tool").first()).toBeVisible();
}

test("the free tools open; the full toolbox's are shown greyed out, each with a lock", async ({ page }) => {
  await expect(page.locator(".site-tool.is-locked .site-tool-name")).toHaveText(LOCKED);
  await expect(page.locator("a.site-tool")).toHaveCount(12);
  await expect(row(page, "Circuits")).toContainText("locked");
  await expect(row(page, "Circuits").locator(".site-tool-icon")).toHaveCSS("opacity", "0.5");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();

  await row(page, "AC Generator").click();
  await expect(title(page)).toHaveText("AC Generator");
});

test("each group lists its locked tools last, in search results too, until the browser is unlocked", async ({ page }) => {
  const physics = () => page.getByRole("region", { name: "Physics" }).locator(".site-tool-name");
  const freeFirst = ["Inclined Plane", "Collisions", "AC Generator", "Trampoline", "Energy on a Track", "DC Motor", "Faraday's Law", "Circuits", "Photoelectric Effect", "Fields", "Refraction and TIR", "Wave Machine"];
  await expect(physics()).toHaveText(freeFirst);
  await expect(page.getByRole("region", { name: "Classroom" }).locator(".site-tool-name").last()).toHaveText("Noise Meter");
  await page.getByRole("searchbox").fill("physics");
  await expect(physics()).toHaveText(freeFirst);

  await rememberUnlock(page);
  await expect(physics()).toHaveText(["Inclined Plane", "Collisions", "Trampoline", "Energy on a Track", "AC Generator", "DC Motor", "Faraday's Law", "Circuits", "Photoelectric Effect", "Fields", "Refraction and TIR", "Wave Machine"]);
});

test("a locked tool asks for the password; a wrong one is refused; Close goes back to the tool's row", async ({ page }) => {
  await row(page, "Circuits").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("heading")).toHaveText("Unlock the full toolbox");
  await expect(dialog(page)).toContainText("Circuits is part of the full toolbox.");
  const field = dialog(page).getByLabel("Access password");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("type", "password");
  await expect(dialog(page).getByRole("button", { name: "Unlock" })).toBeDisabled();

  await field.fill("not the password");
  await field.press("Enter");
  await expect(dialog(page).getByRole("alert")).toHaveText("That password isn't right. Check the capitals and symbols.");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await dialog(page).getByRole("button", { name: "Show the password" }).click();
  await expect(field).toHaveAttribute("type", "text");
  // Typing again clears the message.
  await field.fill("something else");
  await expect(dialog(page).getByRole("alert")).toHaveCount(0);

  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(title(page)).toHaveText("ClassKernel");
  await expect(row(page, "Circuits")).toBeFocused();
  // Nothing was unlocked.
  expect(await page.evaluate((key) => localStorage.getItem(key), ACCESS_KEY)).toBeNull();
});

test("where the browser can't check a password (not on https), the dialog says so", async ({ page }) => {
  // Browsers offer the hashing (WebCrypto) only on a secure address; here it is taken away.
  await page.addInitScript(() => Object.defineProperty(window.crypto, "subtle", { get: () => undefined }));
  await page.reload();
  await row(page, "Circuits").click();
  const field = dialog(page).getByLabel("Access password");
  await field.fill("not the password");
  await field.press("Enter");
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This browser can't check a password on this connection. Open the site from its https:// address.",
  );
  await expect(dialog(page).getByRole("button", { name: "Unlock" })).toBeEnabled();
  expect(await page.evaluate((key) => localStorage.getItem(key), ACCESS_KEY)).toBeNull();
});

test("a link to a locked tool shows the front page asking for the password, not the tool", async ({ page }) => {
  // Its address from before the tools were renamed: forwarded, and still locked.
  await page.goto("./#/circuit-builder");
  await expect(dialog(page)).toContainText("Circuits is part of the full toolbox.");
  await expect(title(page)).toHaveText("ClassKernel");
  await expect(page.locator(".plugin-body")).toHaveCount(0);
  expect(await page.evaluate(() => location.hash)).toBe("");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);

  // An address typed while on another tool: that tool stays, at its own address.
  await row(page, "Clock").click();
  await expect(title(page)).toHaveText("Clock");
  await page.evaluate(() => (location.hash = "#/galvanic-cells"));
  await expect(dialog(page)).toContainText("Galvanic Cells is part of the full toolbox.");
  await expect(title(page)).toHaveText("Clock");
  expect(await page.evaluate(() => location.hash)).toBe("#/clock");
});

test("search finds a locked tool too: Enter asks for the password", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Find a tool" });
  await search.fill("Nernst");
  await expect(page.locator(".site-tool")).toHaveCount(1);
  await expect(page.locator(".site-tool.is-locked")).toHaveCount(1);
  await search.press("Enter");
  await expect(dialog(page)).toContainText("Galvanic Cells is part of the full toolbox.");
});

test("Log in, then Request access: the email, the address to copy, GitHub, the privacy notice, and back", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(dialog(page)).toContainText("The greyed-out tools are part of the full toolbox.");
  await dialog(page).getByRole("button", { name: "Request access" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Request full access");
  await expect(dialog(page)).toContainText("may not be granted while the project is in development");
  await expect(dialog(page)).toContainText("MIT licence");
  await expect(dialog(page)).toContainText("ask your teacher to request access");

  const email = dialog(page).getByRole("link", { name: "Email the creator" });
  await expect(email).toBeFocused();
  const mail = new URL((await email.getAttribute("href"))!);
  expect(mail.protocol).toBe("mailto:");
  expect(mail.pathname).toBe("classkernel@protonmail.com");
  expect(mail.searchParams.get("subject")).toBe("ClassKernel Science: request for full access");
  expect(mail.searchParams.get("body")).toContain("School or organisation: ");

  await dialog(page).getByRole("button", { name: "Copy address" }).click();
  await expect(page.locator(".toast")).toHaveText("Copied: classkernel@protonmail.com");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("classkernel@protonmail.com");

  const github = dialog(page).getByRole("link", { name: "Request or report on GitHub" });
  await expect(github).toHaveAttribute("href", "https://github.com/KurtHilder/ClassKernel-Science/issues/new/choose");
  await expect(github).toHaveAttribute("target", "_blank");
  await expect(dialog(page).getByRole("link", { name: "View the source code" })).toHaveAttribute(
    "href",
    "https://github.com/KurtHilder/ClassKernel-Science",
  );

  // The privacy notice opens on top, and Escape closes only it.
  await dialog(page).getByRole("button", { name: "How I handle your details" }).click();
  const privacy = page.getByRole("dialog", { name: "Privacy" });
  await expect(privacy).toContainText("Protection of Personal Information Act");
  await page.keyboard.press("Escape");
  await expect(privacy).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Request full access" })).toBeVisible();

  await page.getByRole("button", { name: "Back to log in" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Unlock the full toolbox");
  await expect(dialog(page).getByLabel("Access password")).toBeFocused();
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Log in" })).toBeFocused();
});

test("the access email names the locked tool that was tapped", async ({ page }) => {
  await row(page, "Photoelectric Effect").click();
  await dialog(page).getByRole("button", { name: "Request access" }).click();
  const href = (await dialog(page).getByRole("link", { name: "Email the creator" }).getAttribute("href"))!;
  expect(new URL(href).searchParams.get("body")).toContain("Tools I'd like to use: Photoelectric Effect");
});

test("a remembered unlock opens every tool; Log out locks them again; an old password's unlock counts for nothing", async ({ page }) => {
  await rememberUnlock(page);
  await expect(page.locator(".site-tool.is-locked")).toHaveCount(0);
  await expect(page.locator("a.site-tool")).toHaveCount(36);
  await expect(page.locator(".site-access-mark")).toHaveText("Full access");
  await row(page, "Circuits").click();
  await expect(title(page)).toHaveText("Circuits");
  await page.getByRole("button", { name: "Back to all tools" }).click();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.locator(".toast")).toContainText("Logged out");
  await expect(page.locator(".site-tool.is-locked")).toHaveCount(24);
  await page.reload();
  await expect(page.locator(".site-tool.is-locked")).toHaveCount(24);

  // What a browser remembers from before the password changed.
  await rememberUnlock(page, "0".repeat(64));
  await expect(page.locator(".site-tool.is-locked")).toHaveCount(24);
});

test("the footer's Privacy opens the privacy notice, dated as PRIVACY.md is", async ({ page }) => {
  await page.locator(".site-foot").getByRole("button", { name: "Privacy" }).click();
  const privacy = page.getByRole("dialog", { name: "Privacy" });
  await expect(privacy).toContainText(`Last updated ${PRIVACY_UPDATED}`);
  await expect(privacy.getByRole("heading", { name: "The microphone and the phone's sensors" })).toBeVisible();
  await expect(privacy).toContainText("classkernel@protonmail.com");
  await expect(privacy.getByRole("link", { name: "Information Regulator" })).toHaveAttribute("href", "https://inforegulator.org.za/");
  await privacy.getByRole("button", { name: "Close" }).click();
  await expect(privacy).toHaveCount(0);
});

test.describe("on the narrowest phone (320 pixels)", () => {
  // The phone's screen, touch and user agent, kept in Chromium (as e2e/phone.e2e.ts does).
  const { defaultBrowserType: _browser, ...iPhoneSE } = devices["iPhone SE"];
  test.use({ ...iPhoneSE, storageState: { cookies: [], origins: [] } });

  test("Log in and Request access fit the screen", async ({ page }) => {
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(dialog(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await dialog(page).getByRole("button", { name: "Request access" }).click();
    await expect(dialog(page).getByRole("link", { name: "Email the creator" })).toBeVisible();
    const box2 = (await dialog(page).boundingBox())!;
    expect(box2.x + box2.width).toBeLessThanOrEqual(320);
  });
});
