// Renders the app icons in public/icons/ from the flask drawn below, with the
// browser Playwright already has. Run after changing the design:
//   node scripts/icons/make-icons.mjs
// (the browser tests' Chromium must be installed: npx playwright install chromium)

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../public/icons/", import.meta.url));

// The flask on a gold rule, in a 64 × 64 box: the favicon's drawing.
const FLASK =
  '<rect x="4" y="54" width="56" height="5" rx="2.5" fill="#d1ad53"/>' +
  '<path d="M25 11h14M28 11v14L16 44c-2 4 0 7 5 7h22c5 0 7-3 5-7L36 25V11" fill="none" stroke="#d1ad53" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<path d="M21 42h22l3 5c1 2 0 3-2 3H20c-2 0-3-1-2-3z" fill="#d1ad53"/>';

/** The drawing on navy, shrunk to `scale` of the square about its centre; rounded corners or full bleed. */
const svg = (scale, rounded) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
  `<rect width="64" height="64" ${rounded ? 'rx="14"' : ""} fill="#323276"/>` +
  `<g transform="translate(32 32) scale(${scale}) translate(-32 -35)">${FLASK}</g></svg>`;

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
