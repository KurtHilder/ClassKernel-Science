// A QR code for a tool's address, so a laptop can send it to a phone: the
// teacher shows it on the board and the class scans it. Encoded on the device
// by uqr (MIT, a port of Project Nayuki's QR generator); nothing is sent anywhere.

import { encode } from "uqr";

export interface QrPicture {
  /** Modules across, the quiet border included. */
  size: number;
  /** One SVG path of every dark module, one unit each. */
  path: string;
  /** The dark modules, row by row, for checking. */
  dark: boolean[][];
}

/** The QR code of `text`, medium error correction (15 %), with the four-module quiet zone scanners expect. */
export function qrPicture(text: string): QrPicture {
  const qr = encode(text, { ecc: "M", border: 4 });
  const parts: string[] = [];
  qr.data.forEach((row, y) => {
    // A run of dark modules is one rectangle, which keeps the path short.
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x++;
      parts.push(`M${start} ${y}h${x - start}v1h${start - x}z`);
    }
  });
  return { size: qr.size, path: parts.join(""), dark: qr.data };
}

/**
 * The address to send to a phone: this page as it is, without any query
 * string. Also whether it's this computer only (a phone can't open localhost).
 */
export function phoneAddress(loc: Pick<Location, "origin" | "pathname" | "hash" | "hostname"> = window.location): { url: string; local: boolean } {
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(loc.hostname);
  return { url: `${loc.origin}${loc.pathname}${loc.hash}`, local };
}
