// Installing ClassKernel Science as an app, and keeping it working offline.
//
// - The service worker (src/tools/sw.js, built into dist/sw.js) keeps every
//   file of the site, so it opens with no signal once it has been visited. A
//   new version waits until the page reloads; this offers that as a toast.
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

/** Called once, at start-up (main.tsx). */
export function startPwa(): void {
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
    })
    .catch(() => {
      // No offline copy (a private window, an old browser): the site still works online.
    });
}
