import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fillServiceWorker, precacheList, type BuiltFile } from "./src/tools/precache";

// The site builds into dist/ with relative addresses, so it works from any
// folder of a web server (GitHub Pages serves it from /<repository>/).
//
// package.json runs Vite with `--mode tools`: the tools were written for
// ClassKernel, where that mode means "on the website, not in the desktop app"
// (the clock, for one, then names the device's time zone rather than the app's).

const PUBLIC = fileURLToPath(new URL("./public/", import.meta.url));

/** Everything in public/, which Vite copies into dist/ as it is. */
function publicFiles(dir = PUBLIC, prefix = ""): BuiltFile[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? publicFiles(`${dir}${entry.name}/`, `${prefix}${entry.name}/`)
      : [{ name: prefix + entry.name, content: readFileSync(dir + entry.name) }],
  );
}

/**
 * Writes dist/sw.js: src/tools/sw.js with the list of every file this build
 * made, so the installed app works offline (see src/tools/pwa.ts).
 */
function serviceWorker(): Plugin {
  return {
    name: "ck-science-service-worker",
    apply: "build",
    // After Vite's own plugins, so index.html is in the bundle.
    enforce: "post",
    generateBundle(_options, bundle) {
      const built: BuiltFile[] = Object.values(bundle).map((item) => ({
        name: item.fileName,
        content: item.type === "chunk" ? item.code : item.source,
      }));
      const { version, files } = precacheList([...built, ...publicFiles()]);
      const template = readFileSync(fileURLToPath(new URL("./src/tools/sw.js", import.meta.url)), "utf8");
      this.emitFile({ type: "asset", fileName: "sw.js", source: fillServiceWorker(template, version, files) });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: "./",
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: "chrome105",
    minify: "esbuild",
    sourcemap: false,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
