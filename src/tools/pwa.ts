// Installing ClassKernel Science as an app, and keeping it working offline.
//
// - The service worker (src/tools/sw.js, built into dist/sw.js) keeps every
//   file of the site, so it opens with no signal once it has been visited. A
//   new version waits until the page reloads; this offers that as a toast.
// - A page left open while the site is updated can find a tool's code gone;
//   it then loads the new version by itself.
// - Android and desktop Chrome or Edge offer "Install" themselves; the event
//   is kept so the front page can show its own Install button. An iPhone or
//   iPad has no such event: the front page explains Share → Add to Home Screen.

import { create } from "zustand";
import { useApp } from "../store/appStore";

/** Chrome's install event (not in TypeScript's DOM types). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface InstallState {
  /** Chrome or Edge will install it when asked: the front page shows an Install button. */
  canPrompt: boolean;
  /** Running as the installed app (or the browser says it's installed). */
  installed: boolean;
  /** The front page's install bar was closed (its ×) on this browser: only the footer's link offers it now. */
  hidden: boolean;
}

/** Where this browser remembers that the install bar was closed. ClassKernel Science's own. */
export const INSTALL_HIDDEN_KEY = "classkernel.site.installHidden";

function readHidden(): boolean {
  try {
    return localStorage.getItem(INSTALL_HIDDEN_KEY) === "yes";
  } catch {
    return false;
  }
}

export const useInstall = create<InstallState>(() => ({ canPrompt: false, installed: isStandalone(), hidden: readHidden() }));

/** Close the front page's install bar, for good on this browser. */
export function hideInstallOffer(): void {
  try {
    localStorage.setItem(INSTALL_HIDDEN_KEY, "yes");
  } catch {
    // Not remembered by this browser; hidden until the page closes.
  }
  useInstall.setState({ hidden: true });
}

/** Bring the install bar back (the footer's Install the app). */
export function showInstallOffer(): void {
  try {
    localStorage.removeItem(INSTALL_HIDDEN_KEY);
  } catch {
    // Nothing was remembered.
  }
  useInstall.setState({ hidden: false });
}

let deferred: InstallPromptEvent | null = null;

/** Show the browser's own "Install ClassKernel Science?" dialog. */
export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  useInstall.setState({ canPrompt: false });
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") useInstall.setState({ installed: true });
}

/** Open as the installed app: in its own window, without the browser around it. */
export function isStandalone(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean };
    return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

/**
 * An iPhone, iPod or iPad, where installing is Share → Add to Home Screen. An
 * iPad says it is a Mac; it gives itself away with a touch screen.
 */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** Where this tab remembers when it last reloaded itself. ClassKernel Science's own. */
const RELOADED_KEY = "classkernel.site.reloadedForUpdate";

let updating = false;
/** Is the page about to be replaced by the new version? Then a tool that couldn't load isn't broken. */
export const isUpdating = () => updating;

/**
 * A tool's code is gone: this page is from before an update, and either another tab has switched to the new
 * version, or there is no offline copy (a private window). Load the new version: its address opens the tool.
 * What was typed and a running timer survive that (src/plugins/shared/useKept.ts, timerStore.ts).
 */
function reloadForNewVersion(): void {
  try {
    // Once a minute at most: a file that is missing for another reason mustn't keep the page reloading.
    const last = Number(sessionStorage.getItem(RELOADED_KEY)) || 0;
    if (!navigator.onLine || Date.now() - last < 60_000) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return; // This can't be remembered, so it could go on for ever: the tool's own message shows instead.
  }
  updating = true;
  location.reload();
}

/** Called once, at start-up (main.tsx). */
export function startPwa(): void {
  // Vite's event for code that couldn't be loaded. Don't cancel it: the tool would then go on without its code.
  window.addEventListener("vite:preloadError", reloadForNewVersion);
  window.addEventListener("beforeinstallprompt", (e) => {
    // Kept for the front page's own button rather than the browser's banner.
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    useInstall.setState({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    useInstall.setState({ canPrompt: false, installed: true });
  });

  // Only the built site has a service worker; `npm run dev` serves files as they change.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  let reloading = false;
  const offer = (worker: ServiceWorker) =>
    useApp.getState().showToast("A new version of ClassKernel Science is ready.", {
      label: "Reload",
      run: () => {
        // Another tab has already switched to it: there is nothing left to wait for.
        if (worker.state !== "installed") return location.reload();
        reloading = true;
        worker.postMessage({ type: "SKIP_WAITING" });
      },
    });
  // The new version has taken over because Reload was pressed: show it.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) location.reload();
  });

  navigator.serviceWorker
    .register("./sw.js")
    .then((registration) => {
      // Waiting from an earlier visit, while this page runs the old one.
      if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          // Installed beside a running version: an update. (The very first install has no controller.)
          if (worker.state === "installed" && navigator.serviceWorker.controller) offer(worker);
        });
      });
      // A page can stay open all week (the installed app, a classroom computer), and a browser looks for a new
      // version only when a page is loaded. So look when someone comes back to it, once an hour at most.
      let looked = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.hidden || Date.now() - looked < 3_600_000) return;
        looked = Date.now();
        registration.update().catch(() => undefined); // offline: next time
      });
    })
    .catch(() => {
      // No offline copy (a private window, an old browser): the site still works online.
    });
}
