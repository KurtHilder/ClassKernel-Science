// What the built page may load and where it may send anything (a content security policy). GitHub Pages can't send
// security headers, so the page carries the policy itself, and the browser enforces it: if one of the two visit
// counters' scripts were ever tampered with, it could still reach only the addresses here. ClassKernel Science's own.
//
// If a counter stops counting, the browser's console on the live site names the address that was refused: add it here.

import { BEACON_SRC, GOATCOUNTER_ENDPOINT, GOATCOUNTER_SRC } from "./analytics";

const origin = (address: string) => new URL(address).origin;

export const SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${origin(BEACON_SRC)} ${origin(GOATCOUNTER_SRC)}`,
  // Cloudflare's script sends its counts here (its own choice of address, not one the site gives it).
  `connect-src 'self' https://cloudflareinsights.com ${origin(GOATCOUNTER_ENDPOINT)}`,
  `img-src 'self' data: blob: ${origin(GOATCOUNTER_ENDPOINT)}`,
  "style-src 'self' 'unsafe-inline'", // React's style={…}
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

const CHARSET = '<meta charset="UTF-8" />';

/** index.html with the policy in it, ahead of everything the page loads. */
export function withSecurityPolicy(html: string): string {
  if (!html.includes(CHARSET)) throw new Error(`index.html is missing ${CHARSET}, which the security policy goes after`);
  return html.replace(CHARSET, `${CHARSET}\n    <meta http-equiv="Content-Security-Policy" content="${SECURITY_POLICY}" />`);
}
