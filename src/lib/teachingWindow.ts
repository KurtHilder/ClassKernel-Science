// "Show to class": a tool fills the whole screen, and Esc or Close brings it
// back. Best-effort: where the browser refuses full screen (an iframe without
// permission, an older tablet), the tool's own class layout still applies.

export async function enterFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  } catch {
    // The layout change alone is still useful.
  }
}

/** Leave full screen, if the page is in it. */
export async function restoreWindow(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // Best-effort, as above.
  }
}
