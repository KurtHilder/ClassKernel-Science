// Counting visits to the live site with Cloudflare Web Analytics, which (as
// Cloudflare describes it) uses no cookies, stores nothing in the browser and
// doesn't follow visitors from page to page. The tools' set-ups and saved
// files still never leave the device. ClassKernel Science's own.
//
// The tools' addresses are after a # (#/collisions), which Cloudflare has said
// its Web Analytics doesn't count as pages of their own: expect numbers for the
// site as a whole.

/**
 * Where the site is published (.github/workflows/tools-site.yml: GitHub
 * Pages). Only visits there are counted: not `npm run dev`, not the browser
 * tests. A move to another address needs it added here and in Cloudflare.
 */
export const LIVE_HOSTS: readonly string[] = ["kurthilder.github.io"];

/** Cloudflare's script, from its Web Analytics page for the site. */
export const BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js";

/** The site's token, from the same page. Not a secret: every visitor's browser is sent it. */
const TOKEN = "86ae5154fe5e46f09223291afd57ccdf";

/** Whether visits to a page at this host name are counted. */
export function countsVisits(hostname: string): boolean {
  return LIVE_HOSTS.includes(hostname);
}

/** The attributes of Cloudflare's script tag, as its Web Analytics page gives it. */
export function beaconAttributes(): Record<string, string> {
  return { type: "module", src: BEACON_SRC, "data-cf-beacon": JSON.stringify({ token: TOKEN }) };
}

/** On the live site, add Cloudflare's script to the page; anywhere else, nothing. */
export function startAnalytics(): void {
  if (!countsVisits(location.hostname)) return;
  const script = document.createElement("script");
  for (const [name, value] of Object.entries(beaconAttributes())) script.setAttribute(name, value);
  document.body.appendChild(script);
}
