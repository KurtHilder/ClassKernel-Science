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
| Site shell | `src/main.tsx`, `src/tools/` | `ToolsApp.tsx` is the page: the header, the open tool or the front page (`ToolsHome.tsx`: the tools under the groups in `TOOL_GROUPS`, with a search by topic in `find.ts`), and each tool at its own `#/<id>` address (`routing.ts`). Its styles are in `tools-site.css`, all under `.tools-site`. |
| Tools | `src/plugins/` | One folder per tool, listed in `registry.ts` and loaded the first time it is opened. See [`src/plugins/README.md`](../src/plugins/README.md) to add one. |
| State | `src/store/appStore.ts` | A small Zustand store: which tool is open, the toast and dialog every tool can raise, and the test timer's saved timers (kept in `localStorage`). Tools with a set-up to remember keep their own small store beside them. |
| Shared pieces | `src/components/`, `src/lib/` | The icon set (`Icon.tsx`), segmented buttons, the modal and dialog, the error boundary around a tool (`PluginView.tsx`), and the timer's and noise meter's corner pop-ups. In `lib/`: light and dark (`theme.ts`, with `store/theme.ts`), time zones, full screen for **Show to class**, and the timer's chime. |
| Styles | `src/styles.css` | Material Design 3, with colours named by meaning in `:root`, dark values under `:root[data-theme="dark"]` (on screen only, so printing stays light), and St Benedict's navy and gold under `:root[data-palette="navy"]`, which the site always uses. Each tool's own styles sit beside it in `src/plugins/`. |
| Saving | `src/plugins/host.ts` | A tool's **Save…** hands the file to the browser as a download. Nothing is uploaded. |

`src/styles.css` still holds ClassKernel's styles for its class pages, which the site never shows. Trimming them is
safe but slow to check by eye, so it has been left for now.

## Tests

- **Unit tests**: `src/**/*.test.ts`, run by Vitest in Node. They cover the tools' maths and physics (the motion graphs
  are checked by differentiating the position and integrating the velocity back; the circuits by nodal analysis; the
  cells by the Nernst equation), the catalogue, the site's addresses and search, and the theme.
- **Browser tests**: `e2e/*.e2e.ts`, run by Playwright against the built site with a fake microphone for the noise
  meter. `tools.e2e.ts` opens and uses every tool; `tools-site.e2e.ts` covers the front page, the search, the
  addresses, Back and Forward, the theme and the pop-ups. Every test fails if anything reaches the browser console as
  an error.

Both run in CI on every push and pull request (`.github/workflows/test.yml`).

## The tools guide's pictures

The pictures in [`docs/images/`](images/) come from `scripts/screenshots/tools.shots.ts`. It is a Playwright script
that opens the built site (in a 1280 × 800 window, in a South African locale and time zone), sets each tool up as the
guide describes it, and saves the pictures. Re-run it after a change to a tool so the guide keeps matching:

```bash
npm run docs:screenshots
```

It reuses a preview server already running on port 4173, or builds and starts one.

## Publishing

`.github/workflows/tools-site.yml` runs the unit tests, builds the site and publishes `dist/` to GitHub Pages on
every push to `main`. It needs Pages switched on once: repository **Settings → Pages → Source: GitHub Actions**. It must
be the only workflow that publishes to Pages: another one (such as GitHub's sample Jekyll workflow) would publish the
unbuilt files over it, and the site would open on a blank page.

The site's address follows the repository's name: `https://<owner>.github.io/<repository>/`. The site uses relative
addresses, so it works under any name. If the repository is renamed, update the link in the README.

## Bringing in updates from ClassKernel

See [Bringing in updates from ClassKernel](syncing-from-classkernel.md).
