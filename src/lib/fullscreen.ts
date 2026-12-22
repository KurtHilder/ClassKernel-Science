// The Fullscreen buttons: a tool's part of the page fills the screen, and the same button or Esc brings the page back.
//
// ClassKernel Science's own.

/** Whether the browser can do this. An iPhone's can't, nor an iPad's before iPadOS 16.4: there the tools leave the button out. */
export function canFullscreen(): boolean {
  return Boolean(document.fullscreenEnabled);
}

/** Fills the screen with a part of the page, or brings the page back. */
export async function toggleFullscreen(part: HTMLElement | null): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await part?.requestFullscreen();
  } catch {
    // The browser said no: the page stays as it is.
  }
}
