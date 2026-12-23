// Test helper: the words on a tool's page, rendered without a browser.

import { ComponentType, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const CODES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&amp;": "&" };

/** React's markup without its tags. Every "<" in it opens a tag: those in the words themselves are written "&lt;". */
export function wordsIn(markup: string): string {
  const [first, ...pieces] = markup.split("<");
  const words = first + pieces.map((piece) => piece.slice(piece.indexOf(">") + 1)).join("");
  return words.replace(/&(?:lt|gt|quot|amp|#x27);/g, (code) => CODES[code]);
}

/** What a tool's page says as it is first drawn. */
export function pageText(Tool: ComponentType): string {
  return wordsIn(renderToStaticMarkup(createElement(Tool)));
}
