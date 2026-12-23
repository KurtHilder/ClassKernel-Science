import { useSyncExternalStore } from "react";

/** The same width as in src/tools/phone.css: a phone held upright, or a window as narrow. */
const PHONE = "(max-width: 600px)";

const subscribe = (changed: () => void) => {
  const phone = window.matchMedia(PHONE);
  phone.addEventListener("change", changed);
  return () => phone.removeEventListener("change", changed);
};

const isPhone = () => window.matchMedia(PHONE).matches;
/** Where there is no window, as in a test that reads a tool's page. */
const noWindow = () => false;

/** Whether the window is as narrow as a phone's. The tool is drawn again when that changes. */
export const usePhone = () => useSyncExternalStore(subscribe, isPhone, noWindow);
