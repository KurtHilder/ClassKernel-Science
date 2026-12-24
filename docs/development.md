# Development

[← README](../README.md)

## Prerequisites

**Node.js 22** (what CI uses, from `.nvmrc`) and npm. There is no server and no backend: the site is static files.

## Commands

```bash
npm install
npm run dev               # the site at http://localhost:1420, reloading as you edit
npm test                  # unit tests (Vitest)
npm run test:e2e          # browser tests: builds the site and clicks through it in Chromium, and a little in WebKit
npm run docs:screenshots  # retakes the tools guide's pictures into docs/images/
npm run build             # the site, into dist/
npm run preview           # serves dist/ to try the built site, under the live site's path
```

The first time you run the browser tests or the screenshots, install the browser with
`npx playwright install chromium webkit`.

Vite runs with `--mode tools` (set in `package.json`). The tools were written for ClassKernel, where that mode means
"on the website, not in the desktop app". For example, the clock then names the device's time zone rather than the
app's.

## How it fits together

| Layer | Where | Notes |
| --- | --- | --- |
| Site shell | `src/main.tsx`, `src/tools/` | `ToolsApp.tsx` is the page: the header (two lines of the same size in Roboto Mono, bundled like Roboto: "science tools" over "ClassKernel", or a tool's group over its name), the open tool or the front page (`ToolsHome.tsx`: the tools under the groups in `TOOL_GROUPS`, with a search by topic in `find.ts`), and each tool at its own `#/<id>` address (`routing.ts`, where `RENAMED_TOOLS` forwards the addresses tools had before they were renamed). Its styles are in `tools-site.css`, all under `.tools-site`. |
| Tools | `src/plugins/` | One folder per tool, listed in `registry.ts` and loaded the first time it is opened. See [`src/plugins/README.md`](../src/plugins/README.md) to add one. |
| State | `src/store/appStore.ts` | A small Zustand store: which tool is open, the toast and dialog every tool can raise, and the test timer's saved timers (kept in `localStorage`). Tools with a set-up to remember keep their own small store beside them. They read and write `localStorage` through `src/lib/saved.ts`, which writes 0,3 s after the last change; what is read is checked against the limits of the tool's own boxes. What is typed into a tool stays in its tab, over **Back** and a reload, with `useKept` (`src/plugins/shared/useKept.ts`, `sessionStorage`) in place of `useState`. If a tool breaks before it has shown what was kept, `PluginView.tsx` drops that, so a reload starts it afresh. |
| Shared pieces | `src/components/`, `src/lib/` | The icon set (`Icon.tsx`), segmented buttons, the modal and dialog, the error boundaries around a tool (`PluginView.tsx`) and around the whole site (`RootBoundary.tsx`), and the timer's and noise meter's corner pop-ups. In `lib/`: light and dark (`theme.ts`, with `store/theme.ts`), time zones, full screen for **Show to class**, and the timer's chime. |
| Styles | `src/styles.css` | Material Design 3, with colours named by meaning in `:root`, dark values under `:root[data-theme="dark"]` (on screen only, so printing stays light), and the navy and gold under `:root[data-palette="navy"]`, which the site always uses. Each tool's own styles sit beside it in `src/plugins/`. |
| Saving | `src/plugins/host.ts` | A tool's **Save…** hands the file to the browser as a download. Nothing is uploaded. |
| Phones | `src/tools/phone.css`, `src/tools/phone.ts` | Everything phone-shaped, by the tools' class names, so no tool's own file changes: room for the notch and the home bar, 16 px fields (an iPhone zooms in on smaller ones), the chemistry reference as one scrolling page with its tabs held at the top, and the periodic table's squares and the data sheet's columns. Every rule starts `.tools-site` to outrank the tool's own stylesheet, which loads later. `phone.ts` does the one thing a stylesheet can't: a substance tapped far down the list scrolls its details into view. |
| The simulations on every screen | `src/tools/simulations.css` | Also by the tools' class names and starting `.tools-site`: each picture no taller than the window (a box is at most the window's height ÷ its picture's shape wide, as the tools size a canvas to its box's width), the memo after the settings once the columns stack (900 px and narrower), the memo in one column on a phone and 40 px tap targets on a touch screen. **Show to class** (teacher mode) has its own stylesheet, `src/plugins/shared/teacher-mode.css`, with each tool's layout in the tool's own CSS. The trampoline, being this site's own tool, does the same in its own stylesheet. |
| Explanations | `src/tools/explanations.tsx`, `src/tools/explanations.css` | The switch in the header of each simulation listed in `EXPLAINED_TOOLS`, remembered in `localStorage` (`classkernel.site.explanations`). Off, the site gets the class `no-explain`, and `explanations.css` hides the grey notes under the settings (`p.muted` with each tool's note class), except the few that report what was done. |
| Free and full access | `src/tools/access.ts`, `accessStore.ts`, `AccessDialog.tsx`, `contact.ts`, `access.css` | Which tools are free (`FREE_TOOLS`; every other tool is locked), the password's hash, and whether this browser is unlocked (`localStorage`, `classkernel.site.access`, until **Log out**). `ToolsApp.tsx` asks for the password before a locked tool opens, however it was asked for: a tap, the search, a link or a corner pop-up. `AccessDialog.tsx` is **Log in** and **Request access**; `contact.ts` holds the addresses and the access-request email. See [Free and full access](#free-and-full-access). |
| Privacy | `PRIVACY.md`, `src/tools/PrivacyNotice.tsx` | The privacy notice, on GitHub and in the site (**Privacy** in the footer, and in **Request access**). They say the same: change both, and the date (`PRIVACY_UPDATED` in `contact.ts`), which a unit test checks against `PRIVACY.md`. |
| Choosing a moment | `src/plugins/shared/TimeControls.tsx`, `timeSteps.ts`, `time-controls.css` | The time under the trampoline's, the collisions' and the magnet drop's pictures: a step back, a slider through the run, a step on, the step size (1 ms, 10 ms or 0,1 s) and the ← and → keys. Each tool remembers its step size and pauses at the moment chosen. Unlike the rows above, this changes two of ClassKernel's tools' own files: see [Bringing in updates from ClassKernel](syncing-from-classkernel.md). |
| Installing and offline | `public/manifest.webmanifest`, `public/favicon.svg`, `public/icons/`, `scripts/icons/make-icons.mjs`, `src/tools/sw.js`, `src/tools/precache.ts`, `src/tools/pwa.ts` | The manifest and icons make it installable. Every icon is the prism in `public/favicon.svg`: `scripts/icons/make-icons.mjs` turns it into the PNG icons and into `icons/prism.svg`, the header's logo (the prism without its navy square), so rerun it after changing the favicon. At build, a small plugin in `vite.config.ts` turns `sw.js` into `dist/sw.js` with every file of the build listed (`precache.ts`), so the first visit keeps the whole site on the device. GitHub Pages lets a browser keep a page for ten minutes, so `sw.js` asks the site itself for `index.html` and keeps it only if it is that version's own; otherwise the version before stays, and the browser tries again on a later visit. An address without the `#`, such as `…/circuits`, gets `public/404.html`, from GitHub Pages or from the offline copy, and that page goes on to `#/circuits`. A new version waits until the page reloads: `pwa.ts` offers **Reload** in a notice that stays until it is answered, and looks for a new version when someone comes back to a page left open (once an hour at most). If a tool's code is gone, because another tab has switched to the new version or there is no offline copy, it reloads the page by itself, once a minute at most. It also keeps Chrome's install event for the front page's **Install** button (on an iPhone, the front page explains Share → Add to Home Screen instead). That bar sits after the tools; its **×** hides it for good on that browser (`INSTALL_HIDDEN_KEY`), leaving **Install the app** in the footer to bring it back. |
| Visit counts | `src/tools/analytics.ts` | Two counters, added to the page only at the live address (`LIVE_HOSTS`: kurthilder.github.io), so `npm run dev` and the browser tests count nothing. **Cloudflare Web Analytics** (its script and the site's token): visits, where they came from, devices and page speed, in the Cloudflare dashboard under Web Analytics. It counts the site as a whole, because the tools' addresses are after a `#`, which Cloudflare has said it doesn't count as pages of their own. **GoatCounter** (classkernel-science.goatcounter.com): a view for each tool opened, under its address (`/ClassKernel-Science/#/collisions`). Its script counts nothing by itself (`no_onload`); `ToolsApp.tsx` calls `countView` whenever the open tool changes, the first screen included. Both describe themselves as using no cookies. `e2e/analytics.e2e.ts` checks both scripts on the live address and nowhere else, and the views sent to GoatCounter. If the site moves to another address, add it to `LIVE_HOSTS`, in Cloudflare and in GoatCounter's settings. |
| Security policy | `src/tools/security-policy.ts` | What the page may load and where it may send anything, written into the built `index.html` by `vite.config.ts` (`npm run dev` has none). Scripts come only from the site itself and the two visit counters. A script, picture, font or request from any other address is refused, and the browser's console names it: add the address here if it is wanted. If a visit counter stops counting, look there first. |

`src/styles.css` still holds ClassKernel's styles for its class pages, which the site never shows. The build leaves
them out: PurgeCSS (`vite.config.ts`) keeps only the styles whose class names appear in the code. It can't see a name
that the code puts together, such as `` `tm-${layout}` ``, so those are listed by their first part in
`src/tools/built-classes.ts`, and a unit test fails if one is missing. `npm run dev` leaves the same styles out.

## Free and full access

Twelve of the 36 tools are free; the rest open with one access password. **It is a courtesy, not security**: the site is static
files and the code is public under the MIT licence, so anyone determined can read the code, get round the check in
their browser or run every tool from a copy of the code. What it does keep private is the password itself: the code
holds only `PASSWORD_HASH`, the password's PBKDF2-SHA256 hash (salt `classkernel:`, 600 000 rounds). A slow hash makes
each guess at the published hash slow too; checking a password takes the browser a moment ("Checking…"). Browsers
offer the hashing (WebCrypto) only on a secure address, https or `localhost`, so a phone reaching `npm run dev -- --host`
over Wi-Fi can't unlock: test the locked tools on this computer. Never put the password in the code, a test, a commit
message or a pull request.

- **Which tools are free:** `FREE_TOOLS` in `src/tools/access.ts`. A tool not listed is locked, so a new tool is part of
  the full toolbox until it is added there. `src/tools/access.test.ts` lists both sets, so a change is deliberate.
- **Changing the password:** run `npm run access:hash`, type the new password (it is read from the keyboard, not the
  command line, so it stays out of the shell's history), and paste the hash it prints into `PASSWORD_HASH`. Every
  browser that was unlocked asks for the new password, because what it remembers no longer matches.
- **Interest:** on the live site, GoatCounter counts a locked tool tapped (`locked/<id>`), **Request access**, **Email
  the creator**, **GitHub** and a successful unlock as events (`countEvent` in `analytics.ts`). Nothing typed is sent.
- **Tests:** the browser tests start unlocked (`storageState` in `playwright.config.ts`, the same for the screenshots),
  so every tool opens; `e2e/access.e2e.ts` starts locked. The real password is never typed in a test: a remembered
  unlock stands in for it, and the unit tests check the hashing with a made-up password.

## Tests

- **Unit tests**: `src/**/*.test.ts`, run by Vitest in Node. They cover the tools' maths and physics (the motion graphs
  are checked by differentiating the position and integrating the velocity back; the circuits by nodal analysis; the
  cells by the Nernst equation), the catalogue, the site's addresses and search, and the theme.
- **Browser tests**: `e2e/*.e2e.ts`, run by Playwright against the built site with a fake microphone for the noise
  meter. `tools.e2e.ts` opens and uses every tool; `settings.e2e.ts` checks that a dragged slider's settings are saved
  once and are there after a reload, and that damaged ones never stop a tool from opening; `tools-site.e2e.ts` covers the front page, the search, the
  addresses, Back and Forward, the theme and the pop-ups; `phone.e2e.ts` runs at a phone's size (every tool fits 320
  pixels, Periodic Table and the simulations as `phone.css` lays them out, and fingers scroll, zoom and drag on the
  pictures) and checks that the site is installable and works offline; `deploy.e2e.ts` updates the site minutes after a
  visit, and under a page left open, on a stand-in for GitHub Pages, and checks that the visitor gets the new version
  and that the work and a running timer are still there;
  `access.e2e.ts` the locked tools, **Log in**, **Request access** and the
  privacy notice; `kept.e2e.ts` types in a tool, goes back, reloads, and checks that the work is still there;
  `keyboard.e2e.ts` uses the site with the keyboard, in teacher mode too, and checks that every tool's fields, pictures
  and headings have names a screen reader can say;
  `older-browsers.e2e.ts` takes away what the browser of an iPhone or an older iPad lacks;
  `readable.e2e.ts` checks that small lettering stands out from what is behind it, in the light and the dark theme;
  `screens.e2e.ts` checks the simulations on a big screen, a laptop, a projector, a tablet and a phone
  either way up, as `simulations.css` lays them out; `redraw.e2e.ts` checks that six simulations draw nothing while
  nothing moves, and that their pictures follow every change; `sensors.e2e.ts` feeds the phone-sensor tools made-up
  motion and compass readings and a tone in place of the microphone (`sensorFeeds.ts`; the browser's permission for the
  sensors is granted in `playwright.config.ts`); `pictures.e2e.ts` checks that the pictures keep their shape, are as
  sharp as the screen and follow the window, and that the saved ones keep their size; `safari.e2e.ts` runs a few key tests
  in WebKit, Safari's engine, as on an iPhone: every tool but the two that listen opens and draws. WebKit is the newest
  Safari, not the oldest one the README names. Every test fails if anything reaches the browser console as an error. The
  site is served at `/ClassKernel-Science/`, as it is live, so a wrong path to a file fails too: a test opens `./` or
  `./#/a-tool`, never `/`. For one browser: `npm run test:e2e -- --project=chromium` (or `safari`).
- **Lint**: `npm run lint` (`eslint.config.js`) looks for mistakes, mostly in how React's hooks are used. The 12
  warnings it gives are of code that leaves something out on purpose; one more, or any error, fails it. It says nothing
  about layout, and there is no formatter, because every changed line in a tool makes the next sync harder.

All three run in CI on every pull request, and again before the site is published (`.github/workflows/test.yml`). A branch
without a pull request is tested only when you start them by hand: **Actions → Test → Run workflow**.

**Lettering on a phone.** `e2e/lettering.e2e.ts` opens a list of tools at a phone's size and checks that the typical
label in their pictures is at least 9 pixels high, and every label whole and clear of the others. The unit tests of the
drawings check the last two over many more settings, with `src/plugins/shared/writing.fixture.ts`, a canvas that
remembers what is written on it and where. These tools have a narrower picture for a phone, laid out for it (`isNarrow`
in `src/plugins/shared/canvas.ts`, or `usePhone` where the page itself has to know); once another tool has one, add it
to the list.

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
over Wi-Fi; so does unlocking the full toolbox. In a desktop browser, the developer tools' device toolbar shows a
phone's screen; Application → Service workers and Manifest show the offline copy and what installing would use.

## Publishing

On every push to `main`, `.github/workflows/tools-site.yml` runs the lint, the unit tests and the browser tests. Only if they all
pass does it build the site and publish `dist/` to GitHub Pages, so a merge is live after about 7 minutes. If a test
fails, the version before stays live; if it looks like chance, open that run in **Actions** and choose **Re-run failed
jobs**. If only the publishing fails, because GitHub doesn't find the file it has just been given, the run waits two
minutes and tries once more by itself. It needs Pages switched on once: repository **Settings → Pages → Source: GitHub
Actions**. It must be the only workflow that publishes to Pages: another one (such as GitHub's sample Jekyll workflow)
would publish the unbuilt files over it, and the site would open on a blank page.

To see whether a merge is live, look at **Version** in the front page's footer: it names the pull request that the page
you are looking at was published from. As the site is built, `vite.config.ts` reads the pull request's number from the
last commit and writes it into `index.html` (`src/tools/version.ts`); a commit without one shows its own id instead. The
number makes every publish a new version, so an open page offers **Reload** even after a change to the docs alone.

The site's address follows the repository's name: `https://<owner>.github.io/<repository>/`. The site uses relative
addresses, so it works under any name. If the repository is renamed, update the link in the README.

## Newer packages

Once a month Dependabot (`.github/dependabot.yml`) opens pull requests with newer versions: the small updates together,
each main version on its own, and the actions of the workflows, which are pinned to a commit with the version beside it.
The tests run on them as on any other. Playwright comes on its own, because its version decides which browser the tests
use. React's main versions are left out until ClassKernel moves too, TypeScript 7 until the linter can read it (see which
versions `typescript-eslint` takes), and Node's types until `.nvmrc` moves on.

## Bringing in updates from ClassKernel

See [Bringing in updates from ClassKernel](syncing-from-classkernel.md).
