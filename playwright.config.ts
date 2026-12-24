import { defineConfig, devices } from "@playwright/test";
import { ACCESS_KEY, PASSWORD_HASH } from "./src/tools/access";

/**
 * The built site, under the same path as the live one (`npm run preview`), so that a file asked for at the wrong
 * address is missing here too. The tests open "./" and "./#/a-tool", never "/".
 */
export const PREVIEW = "http://localhost:4173/ClassKernel-Science/";

// Browser tests: the built site, clicked through in Chromium, with a few
// key tests (e2e/safari.e2e.ts) in WebKit, Safari's engine. Run with `npm run test:e2e`; the first
// time, `npx playwright install chromium webkit`. For one of the two: `-- --project=chromium`.
// The unit tests (`npm test`) are separate and don't need a browser.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  expect: { timeout: 6_000 },
  reporter: [["list"]],
  use: {
    baseURL: PREVIEW,
    actionTimeout: 6_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Every test starts with the full toolbox unlocked (src/tools/access.ts), as if the password
    // had been typed, so each tool opens; e2e/access.e2e.ts starts locked to test the lock itself.
    storageState: unlockedState(),
  },
  projects: [
    {
      name: "chromium",
      testIgnore: "safari.e2e.ts",
      use: {
        browserName: "chromium",
        viewport: { width: 1400, height: 900 },
        // A fake microphone for the noise and pitch meters (a steady tone, no prompt), and the
        // motion sensors and compass, which this Chromium also asks permission for.
        permissions: ["microphone", "accelerometer", "gyroscope", "magnetometer"],
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
    { name: "safari", testMatch: "safari.e2e.ts", use: { ...devices["iPhone 13"], browserName: "webkit" } },
  ],
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: PREVIEW,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

/** A browser that remembers the full toolbox unlocked, here and at the live address (e2e/analytics.e2e.ts). */
export function unlockedState() {
  const localStorage = [{ name: ACCESS_KEY, value: PASSWORD_HASH }];
  return { cookies: [], origins: [new URL(PREVIEW).origin, "https://kurthilder.github.io"].map((origin) => ({ origin, localStorage })) };
}
