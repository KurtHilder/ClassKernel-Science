// The bit of the site a tool reaches for to hand over what it made: the file
// is downloaded by the browser, so nothing is uploaded or stored online.

export interface GeneratedFile {
  /** Suggested file name, e.g. "graph_paper_10x8.png". */
  name: string;
  /** Extension, without the dot (kept for the tools that name a file type). */
  extension: string;
  /** Human name for the file type, e.g. "PNG image". */
  label: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export interface SaveOutcome {
  ok: boolean;
  /** Short line to show next to the button. */
  message: string;
}

/** Hand the file to the browser as a download. */
function downloadInBrowser(name: string, bytes: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([bytes]));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Download a generated file. Never throws: the outcome comes back as a message
 * the tool can show.
 */
export async function savePluginFile(file: GeneratedFile): Promise<SaveOutcome> {
  try {
    downloadInBrowser(file.name, file.bytes);
    return { ok: true, message: `Downloaded ${file.name}` };
  } catch (e) {
    console.error("Tool save failed", e);
    return { ok: false, message: `Could not save the file: ${e}` };
  }
}
