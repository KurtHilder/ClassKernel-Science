// Renders the app icons in public/icons/ from the prism in public/favicon.svg, with
// the browser Playwright already has, and writes the prism alone (prism.svg) for the
// header's logo. Run after changing the favicon:
//   node scripts/icons/make-icons.mjs
// (the browser tests' Chromium must be installed: npx playwright install chromium)

import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../public/icons/", import.meta.url));

// The favicon's drawing, in a 64 × 64 box: a prism, a gold beam going in and three
// rays coming out.
const FAVICON = readFileSync(new URL("../../public/favicon.svg", import.meta.url), "utf8");
const PRISM = FAVICON.match(/<g id="prism">([\s\S]*?)<\/g>/)?.[1];
if (!PRISM) throw new Error('public/favicon.svg has no <g id="prism"> to draw the icons from');

/** The drawing on navy, shrunk to `scale` of the square about its centre; rounded corners or full bleed. */
const svg = (scale, rounded) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
  `<rect width="64" height="64" ${rounded ? 'rx="14"' : ""} fill="#323276"/>` +
  `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${PRISM}</g></svg>`;

const ICONS = [
  // Browsers and Android's launcher where it doesn't mask: the favicon as it is.
  { file: "icon-192.png", size: 192, svg: svg(1, true) },
  { file: "icon-512.png", size: 512, svg: svg(1, true) },
  // Android's adaptive icons crop to a circle or squircle: the drawing inside the middle 60 %.
  { file: "maskable-512.png", size: 512, svg: svg(0.62, false) },
  // iPhone and iPad round the corners themselves.
  { file: "apple-touch-icon.png", size: 180, svg: svg(0.78, false) },
];

mkdirSync(OUT, { recursive: true });
// The header's logo (src/tools/ToolsApp.tsx): no navy square, so the bar's own colour,
// light or dark, shows behind the prism.
writeFileSync(OUT + "prism.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${PRISM}</svg>\n`);
console.log("wrote prism.svg");
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage();
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${icon.size}px;height:${icon.size}px}</style>${icon.svg}`,
  );
  await page.screenshot({ path: OUT + icon.file, omitBackground: true });
  console.log("wrote", icon.file);
}
await browser.close();
