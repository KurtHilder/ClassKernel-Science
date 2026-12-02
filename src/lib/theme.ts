// Light, Dark, or whatever this device uses. Remembered by this browser only
// (the classroom board and a laptop can differ), and read before anything is
// drawn, so the page never flashes white on its way to dark.

export type ThemeChoice = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const THEME_KEY = "classkernel.theme";

/** A stored value as a choice: anything unknown (or nothing) is Light, the default. */
export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  return value === "dark" || value === "system" ? value : "light";
}

/** The theme a choice comes to, given whether the device is set to dark. */
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  return choice === "system" ? (systemDark ? "dark" : "light") : choice;
}

export function readThemeChoice(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(THEME_KEY));
  } catch {
    return "light";
  }
}

export function saveThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Not remembered; still applies until the page closes.
  }
}

/** The "dark mode" media query, where the browser has one. */
export function systemDarkQuery(): MediaQueryList | null {
  try {
    return typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  } catch {
    return null;
  }
}
