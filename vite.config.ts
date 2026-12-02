import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The site builds into dist/ with relative addresses, so it works from any
// folder of a web server (GitHub Pages serves it from /<repository>/).
//
// package.json runs Vite with `--mode tools`: the tools were written for
// ClassKernel, where that mode means "on the website, not in the desktop app"
// (the clock, for one, then names the device's time zone rather than the app's).
export default defineConfig({
  plugins: [react()],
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
