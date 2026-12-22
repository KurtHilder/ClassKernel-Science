import { useSyncExternalStore } from "react";

/** The same width as in src/tools/phone.css: a phone held upright, or a window as narrow. */
const PHONE = "(max-width: 600px)";

const subscribe = (changed: () => void) => {
  const phone = window.matchMedia(PHONE);
  phone.addEventListener("change", changed);
  return () => phone.removeEventListener("change", changed);
};

/** Whether the window is as narrow as a phone's. The tool is drawn again when that changes. */
export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches);
