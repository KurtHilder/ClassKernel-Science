// Counting visits to the live site, two ways, neither with cookies:
//
// - Cloudflare Web Analytics: visits, where they came from, devices and how
//   fast the pages load. The tools' addresses are after a # (#/collisions),
//   which Cloudflare has said it doesn't count as pages of their own, so its
//   numbers are for the site as a whole.
// - GoatCounter: each tool opened, counted by its address, so its numbers say
//   which tools are used.
//
// Both describe themselves as storing nothing in the browser to follow a
// visitor. The tools' set-ups and saved files still never leave the device.
// ClassKernel Science's own.

import { toolHash } from "./routing";

/**
 * Where the site is published (.github/workflows/tools-site.yml: GitHub
 * Pages). Only visits there are counted: not `npm run dev`, not the browser
 * tests. A move to another address needs it added here, in Cloudflare and in
 * GoatCounter's settings.
 */
export const LIVE_HOSTS: readonly string[] = ["kurthilder.github.io"];

/** Cloudflare's script, from its Web Analytics page for the site. */
export const BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js";

/** The site's token, from the same page. Not a secret: every visitor's browser is sent it. */
const TOKEN = "86ae5154fe5e46f09223291afd57ccdf";

/** GoatCounter's script, and where it sends the counts: the site's GoatCounter, classkernel-science. */
export const GOATCOUNTER_SRC = "https://gc.zgo.at/count.js";
export const GOATCOUNTER_ENDPOINT = "https://classkernel-science.goatcounter.com/count";

/** Whether visits to a page at this host name are counted. */
export function countsVisits(hostname: string): boolean {
  return LIVE_HOSTS.includes(hostname);
}

/** The attributes of Cloudflare's script tag, as its Web Analytics page gives it. */
export function beaconAttributes(): Record<string, string> {
  return { type: "module", src: BEACON_SRC, "data-cf-beacon": JSON.stringify({ token: TOKEN }) };
}

/**
 * The attributes of GoatCounter's script tag. It counts nothing by itself
 * (`no_onload`): the site counts each view with countView as the open tool
 * changes, so that a tool opened from the front page counts too.
 */
export function goatCounterAttributes(): Record<string, string> {
  return {
    src: GOATCOUNTER_SRC,
    "data-goatcounter": GOATCOUNTER_ENDPOINT,
    "data-goatcounter-settings": JSON.stringify({ no_onload: true }),
  };
}

/** What GoatCounter lists a view under: the page's path, then the tool's address (#/collisions). */
export function viewPath(pathname: string, toolId: string | null): string {
  return pathname + toolHash(toolId);
}

type View = { path: string; title: string; event?: boolean };
type GoatCounter = { count?: (view: View) => void };

/** Views from before GoatCounter's script arrived, counted once it has. */
let waiting: View[] = [];

/** Count the views waiting for GoatCounter's script, if it is here. */
function sendWaiting(): void {
  const count = (window as unknown as { goatcounter?: GoatCounter }).goatcounter?.count;
  if (!count) return;
  for (const view of waiting) count(view);
  waiting = [];
}

/** On the live site, add Cloudflare's and GoatCounter's scripts to the page; anywhere else, nothing. */
export function startAnalytics(): void {
  if (!countsVisits(location.hostname)) return;
  for (const attrs of [beaconAttributes(), goatCounterAttributes()]) {
    const script = document.createElement("script");
    for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
    if (attrs.src === GOATCOUNTER_SRC) script.addEventListener("load", sendWaiting);
    document.body.appendChild(script);
  }
}

/**
 * A view of the front page (null) or of a tool, for GoatCounter, on the live
 * site only. Called whenever the open tool changes, the first screen included.
 */
export function countView(toolId: string | null): void {
  if (!countsVisits(location.hostname)) return;
  waiting.push({ path: viewPath(location.pathname, toolId), title: document.title });
  sendWaiting();
}

/**
 * The interest in the full toolbox, counted as GoatCounter events (on the live
 * site only): `locked/<tool id>` (a locked tool tapped), `request-access`,
 * `email-creator`, `github` and `unlocked`. They say which locked tools people
 * want; nothing typed (no password, no email) is ever sent.
 */
export type AccessEvent = `locked/${string}` | "request-access" | "email-creator" | "github" | "unlocked";

/** Count one of the access events (above) for GoatCounter, on the live site only. */
export function countEvent(name: AccessEvent): void {
  if (!countsVisits(location.hostname)) return;
  waiting.push({ path: name, title: name, event: true });
  sendWaiting();
}
