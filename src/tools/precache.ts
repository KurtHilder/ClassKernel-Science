// What the service worker (src/tools/sw.js) downloads on the first visit:
// every file of the build, and a version that changes whenever any of them does.
// Used by vite.config.ts; kept apart from it so it can be tested in Node.

import { createHash } from "node:crypto";

export interface BuiltFile {
  /** Path inside dist/, with forward slashes (e.g. "assets/index-abc123.js"). */
  name: string;
  /** Its contents, to version the cache by. */
  content: string | Uint8Array;
}

/**
 * Files the cache leaves out: the service worker itself, maps and the like nobody loads, and each font's older .woff
 * copy, because every browser the site runs in takes the .woff2.
 */
const SKIP = /(^|\/)sw\.js$|\.(map|woff)$|(^|\/)\.[^/]+$/;

export function precacheList(files: BuiltFile[]): { version: string; files: string[] } {
  const kept = files.filter((f) => !SKIP.test(f.name)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const hash = createHash("sha256");
  for (const f of kept) {
    hash.update(f.name);
    hash.update("\0");
    hash.update(f.content);
    hash.update("\0");
  }
  return { version: hash.digest("hex").slice(0, 12), files: kept.map((f) => f.name) };
}

/** The service worker's source with its version and file list filled in. */
export function fillServiceWorker(template: string, version: string, files: string[]): string {
  if (!template.includes('"__VERSION__"') || !template.includes("__FILES__")) {
    throw new Error("sw.js is missing its __VERSION__ or __FILES__ placeholder");
  }
  return template.replace('"__VERSION__"', JSON.stringify(version)).replace("__FILES__", JSON.stringify(files));
}
