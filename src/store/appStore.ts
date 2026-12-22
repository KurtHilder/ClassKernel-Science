import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { TimerPreset } from "../lib/types";
import { PRESETS_KEY, parsePresets } from "../tools/routing";

// The site's shared state: which tool is open, the toast and dialog every tool
// can raise, and the test timer's saved presets. The file keeps the name and
// the hooks (useApp, useAppPick) the tools were written against, so a tool
// shared with ClassKernel works here unchanged.

export type View = "home" | "plugin";

/** A toast message, optionally with a single action (such as Reload), and then Not now as well. */
export interface Toast {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** An in-page modal replacing window.confirm / window.prompt. */
export interface DialogRequest {
  kind: "confirm" | "prompt";
  title: string;
  body?: string;
  confirmLabel?: string;
  /** Style the confirm button as destructive. */
  danger?: boolean;
  placeholder?: string;
  initial?: string;
  /** Mask the prompt's input and offer a number pad. */
  secret?: boolean;
  /** The most characters the prompt's input takes. */
  maxLength?: number;
}

export interface AppState {
  view: View;
  /** Id of the tool the "plugin" view is showing (see src/plugins/registry.ts). */
  activePlugin: string | null;
  /** A short message, gone by itself. */
  toast: Toast | null;
  /** The message with a button. It stays until a button is pressed; a short one only covers it for a moment. */
  notice: Toast | null;
  dialog: DialogRequest | null;
  /** The test timer's saved set-ups, remembered by this browser. */
  timerPresets: TimerPreset[];

  setView(view: View): void;
  openPlugin(id: string): void;
  showToast(message: string, action?: { label: string; run: () => void }): void;
  confirmDialog(opts: Omit<DialogRequest, "kind" | "placeholder" | "initial">): Promise<boolean>;
  promptDialog(opts: Omit<DialogRequest, "kind" | "danger">): Promise<string | null>;
  /** Called by the dialog component with the outcome (false/null = cancelled). */
  resolveDialog(result: boolean | string | null): void;
  setTimerPresets(presets: TimerPreset[]): Promise<void>;
}

function readPresets(): TimerPreset[] {
  try {
    return parsePresets(localStorage.getItem(PRESETS_KEY)) ?? [];
  } catch {
    return [];
  }
}

function savePresets(presets: TimerPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Not remembered; the presets still work until the page closes.
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let dialogResolve: ((result: boolean | string | null) => void) | null = null;

export const useApp = create<AppState>((set) => ({
  view: "home",
  activePlugin: null,
  toast: null,
  notice: null,
  dialog: null,
  timerPresets: readPresets(),

  setView(view) {
    set({ view, ...(view === "plugin" ? {} : { activePlugin: null }) });
  },

  openPlugin(id) {
    set({ view: "plugin", activePlugin: id });
  },

  showToast(message, action) {
    if (action) return set({ notice: { message, actionLabel: action.label, onAction: action.run } });
    set({ toast: { message } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2500);
  },

  confirmDialog(opts) {
    dialogResolve?.(false);
    return new Promise<boolean>((resolve) => {
      dialogResolve = resolve as (r: boolean | string | null) => void;
      set({ dialog: { kind: "confirm", ...opts } });
    });
  },

  promptDialog(opts) {
    dialogResolve?.(null);
    return new Promise<string | null>((resolve) => {
      dialogResolve = resolve as (r: boolean | string | null) => void;
      set({ dialog: { kind: "prompt", ...opts } });
    });
  },

  resolveDialog(result) {
    const resolve = dialogResolve;
    dialogResolve = null;
    set({ dialog: null });
    resolve?.(result);
  },

  async setTimerPresets(timerPresets) {
    set({ timerPresets });
    savePresets(timerPresets);
  },
}));

/**
 * Several fields at once, re-rendering only when one of them changes:
 * `const { toast, showToast } = useAppPick("toast", "showToast")`.
 */
export function useAppPick<K extends keyof AppState>(...keys: K[]): Pick<AppState, K> {
  return useApp(
    useShallow((s) => {
      const picked = {} as Pick<AppState, K>;
      for (const k of keys) picked[k] = s[k];
      return picked;
    }),
  );
}
