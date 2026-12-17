# Development

[← README](../README.md)

## Prerequisites

**Node.js 22** (what CI uses) and npm. There is no server and no backend: the site is static files.

## Commands

```bash
npm install
npm run dev               # the site at http://localhost:1420, reloading as you edit
npm test                  # unit tests (Vitest)
npm run test:e2e          # browser tests: builds the site and clicks through it in Chromium
npm run docs:screenshots  # retakes the tools guide's pictures into docs/images/
npm run build             # the site, into dist/
npm run preview           # serves dist/ to try the built site
```

The first time you run the browser tests or the screenshots, install the browser with
`npx playwright install chromium`.

Vite runs with `--mode tools` (set in `package.json`). The tools were written for ClassKernel, where that mode means
"on the website, not in the desktop app". For example, the clock then names the device's time zone rather than the
app's.

## How it fits together

| Layer | Where | Notes |
| --- | --- | --- |
| Site shell | `src/main.tsx`, `src/tools/` | `ToolsApp.tsx` is the page: the header (two lines of the same size in Roboto Mono, bundled like Roboto: "science tools" over "ClassKernel", or a tool's group over its name), the open tool or the front page (`ToolsHome.tsx`: the tools under the groups in `TOOL_GROUPS`, with a search by topic in `find.ts`), and each tool at its own `#/<id>` address (`routing.ts`). Its styles are in `tools-site.css`, all under `.tools-site`. |
| Tools | `src/plugins/` | One folder per tool, listed in `registry.ts` and loaded the first time it is opened. See [`src/plugins/README.md`](../src/plugins/README.md) to add one. |
| State | `src/store/appStore.ts` | A small Zustand store: which tool is open, the toast and dialog every tool can raise, and the test timer's saved timers (kept in `localStorage`). Tools with a set-up to remember keep their own small store beside them. |
| Shared pieces | `src/components/`, `src/lib/` | The icon set (`Icon.tsx`), segmented buttons, the modal and dialog, the error boundary around a tool (`PluginView.tsx`), and the timer's and noise meter's corner pop-ups. In `lib/`: light and dark (`theme.ts`, with `store/theme.ts`), time zones, full screen for **Show to class**, and the timer's chime. |
| Styles | `src/styles.css` | Material Design 3, with colours named by meaning in `:root`, dark values under `:root[data-theme="dark"]` (on screen only, so printing stays light), and the navy and gold under `:root[data-palette="navy"]`, which the site always uses. Each tool's own styles sit beside it in `src/plugins/`. |
| Saving | `src/plugins/host.ts` | A tool's **Save…** hands the file to the browser as a download. Nothing is uploaded. |
| Phones | `src/tools/phone.css`, `src/tools/phone.ts` | Everything phone-shaped, by the tools' class names, so no tool's own file changes: room for the notch and the home bar, 16 px fields (an iPhone zooms in on smaller ones), the chemistry reference as one scrolling page with its tabs held at the top, and the periodic table's squares and the data sheet's columns. Every rule starts `.tools-site` to outrank the tool's own stylesheet, which loads later. `phone.ts` does the one thing a stylesheet can't: a substance tapped far down the list scrolls its details into view. |
| The simulations on every screen | `src/tools/simulations.css` | Also by the tools' class names and starting `.tools-site`: each picture no taller than the window (a box is at most the window's height ÷ its picture's shape wide, as the tools size a canvas to its box's width), the memo after the settings once the columns stack (900 px and narrower), the memo in one column on a phone, 40 px tap targets on a touch screen, and **Show to class**: readings that grow with the screen, two wide pictures one above the other where that makes them bigger, and on a small screen the bar of buttons in the page, under the pictures. The trampoline, being this site's own tool, does the same in its own stylesheet. |
| Explanations | `src/tools/explanations.tsx`, `src/tools/explanations.css` | The switch in the header of each simulation listed in `EXPLAINED_TOOLS`, remembered in `localStorage` (`classkernel.site.explanations`). Off, the site gets the class `no-explain`, and `explanations.css` hides the grey notes under the settings (`p.muted` with each tool's note class), except the few that report what was done. |
| Choosing a moment | `src/plugins/shared/TimeControls.tsx`, `timeSteps.ts`, `time-controls.css` | The time under the trampoline's, the collisions' and the magnet drop's pictures: a step back, a slider through the run, a step on, the step size (1 ms, 10 ms or 0,1 s) and the ← and → keys. Each tool remembers its step size and pauses at the moment chosen. Unlike the rows above, this changes two of ClassKernel's tools' own files: see [Bringing in updates from ClassKernel](syncing-from-classkernel.md). |
| Installing and offline | `public/manifest.webmanifest`, `public/icons/`, `src/tools/sw.js`, `src/tools/precache.ts`, `src/tools/pwa.ts` | The manifest and icons make it installable (`scripts/icons/make-icons.mjs` draws the icons). At build, a small plugin in `vite.config.ts` turns `sw.js` into `dist/sw.js` with every file of the build listed (`precache.ts`), so the first visit keeps the whole site on the device. A new version waits until the page reloads: `pwa.ts` offers **Reload** as a toast, and also keeps Chrome's install event for the front page's **Install** button (on an iPhone, the front page explains Share → Add to Home Screen instead). |
| Visit counts | `src/tools/analytics.ts` | Two counters, added to the page only at the live address (`LIVE_HOSTS`: kurthilder.github.io), so `npm run dev` and the browser tests count nothing. **Cloudflare Web Analytics** (its script and the site's token): visits, where they came from, devices and page speed, in the Cloudflare dashboard under Web Analytics. It counts the site as a whole, because the tools' addresses are after a `#`, which Cloudflare has said it doesn't count as pages of their own. **GoatCounter** (classkernel-science.goatcounter.com): a view for each tool opened, under its address (`/ClassKernel-Science/#/collisions`). Its script counts nothing by itself (`no_onload`); `ToolsApp.tsx` calls `countView` whenever the open tool changes, the first screen included. Both describe themselves as using no cookies. `e2e/analytics.e2e.ts` checks both scripts on the live address and nowhere else, and the views sent to GoatCounter. If the site moves to another address, add it to `LIVE_HOSTS`, in Cloudflare and in GoatCounter's settings. |

`src/styles.css` still holds ClassKernel's styles for its class pages, which the site never shows. Trimming them is
safe but slow to check by eye, so it has been left for now.

## Tests

- **Unit tests**: `src/**/*.test.ts`, run by Vitest in Node. They cover the tools' maths and physics (the motion graphs
  are checked by differentiating the position and integrating the velocity back; the circuits by nodal analysis; the
  cells by the Nernst equation), the catalogue, the site's addresses and search, and the theme.
- **Browser tests**: `e2e/*.e2e.ts`, run by Playwright against the built site with a fake microphone for the noise
  meter. `tools.e2e.ts` opens and uses every tool; `tools-site.e2e.ts` covers the front page, the search, the
  addresses, Back and Forward, the theme and the pop-ups; `phone.e2e.ts` runs at a phone's size (every tool fits
  320 pixels, the chemistry reference and the simulations as `phone.css` lays them out) and checks that the site is
  installable and works offline; `screens.e2e.ts` checks the simulations on a big screen, a laptop, a projector, a
  tablet and a phone either way up, as `simulations.css` lays them out. Every test fails if anything reaches the
  browser console as an error.

Both run in CI on every push and pull request (`.github/workflows/test.yml`).

## The tools guide's pictures

The pictures in [`docs/images/`](images/) come from `scripts/screenshots/tools.shots.ts`. It is a Playwright script
that opens the built site (in a 1280 × 800 window, in a South African locale and time zone), sets each tool up as the
guide describes it, and saves the pictures. Re-run it after a change to a tool so the guide keeps matching:

```bash
npm run docs:screenshots
```

It reuses a preview server already running on port 4173, or builds and starts one.

## On a phone, by hand

`npm run dev -- --host` also serves the site to other devices on the network: open the address it prints on a phone
on the same Wi-Fi. Installing and the offline copy need the built site (`npm run build`, then `npm run preview`) and
a secure address: `localhost` on this computer, or https (the published site), not a phone reaching this computer
over Wi-Fi. In a desktop browser, the developer tools' device toolbar shows a phone's screen; Application → Service
workers and Manifest show the offline copy and what installing would use.

## Publishing

`.github/workflows/tools-site.yml` runs the unit tests, builds the site and publishes `dist/` to GitHub Pages on
every push to `main`. It needs Pages switched on once: repository **Settings → Pages → Source: GitHub Actions**. It must
be the only workflow that publishes to Pages: another one (such as GitHub's sample Jekyll workflow) would publish the
unbuilt files over it, and the site would open on a blank page.

The site's address follows the repository's name: `https://<owner>.github.io/<repository>/`. The site uses relative
addresses, so it works under any name. If the repository is renamed, update the link in the README.

## Bringing in updates from ClassKernel

See [Bringing in updates from ClassKernel](syncing-from-classkernel.md).
