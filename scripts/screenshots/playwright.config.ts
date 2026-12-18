import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { unlockedState } from "../../playwright.config";

// Screenshots for the tools guide (docs/tools-guide.md), taken from the built
// site, like the browser tests. Run with `npm run docs:screenshots`; the
// pictures land in docs/images/. Re-run it after a change to the interface so
// the guide keeps matching the site.
export default defineConfig({
  testDir: ".",
  testMatch: "*.shots.ts",
  timeout: 120_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    baseURL: "http://localhost:4173",
    // A laptop-sized window.
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    locale: "en-ZA",
    timezoneId: "Africa/Johannesburg",
    actionTimeout: 8_000,
    // The full toolbox unlocked, so every tool can be photographed; the front page's
    // pictures are taken locked, as a visitor sees them (tools.shots.ts).
    storageState: unlockedState(),
    // A fake microphone for the noise and pitch meters (a steady tone, no prompt), and the
    // motion sensors and compass, which this Chromium also asks permission for.
    permissions: ["microphone", "accelerometer", "gyroscope", "magnetometer"],
    // A South African browser locale also makes date fields read 2026/10/08.
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
      env: { ...process.env, LANGUAGE: "en_ZA", LANG: "en_ZA.UTF-8" },
    },
  },
  webServer: {
    command: "npm run build && npx vite preview --port 4173 --strictPort",
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
