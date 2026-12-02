import { create } from "zustand";
import { Theme, ThemeChoice, readThemeChoice, resolveTheme, saveThemeChoice, systemDarkQuery } from "../lib/theme";

interface ThemeState {
  choice: ThemeChoice;
  /** What is showing now: the choice, with Match this device worked out. */
  theme: Theme;
  setChoice: (choice: ThemeChoice) => void;
}

const query = systemDarkQuery();
const initial = readThemeChoice();

export const useTheme = create<ThemeState>((set) => ({
  choice: initial,
  theme: resolveTheme(initial, !!query?.matches),
  setChoice: (choice) => {
    saveThemeChoice(choice);
    const theme = resolveTheme(choice, !!query?.matches);
    set({ choice, theme });
    apply(theme);
  },
}));

/**
 * Colour the page. The colour scheme is always St Benedict's College's navy
 * and gold (the `navy` palette in styles.css); only light or dark changes.
 */
function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.palette = "navy";
}

/** Called once, before the first render. Follows the device while Match this device is chosen. */
export function initTheme(): void {
  apply(useTheme.getState().theme);
  query?.addEventListener("change", (e) => {
    const { choice } = useTheme.getState();
    if (choice !== "system") return;
    const theme = resolveTheme(choice, e.matches);
    useTheme.setState({ theme });
    apply(theme);
  });
}
