import { create } from "zustand";
import { ACCESS_KEY, PASSWORD_HASH, passwordMatches, rememberedUnlock } from "./access";

// Whether this browser has the full toolbox (src/tools/access.ts), remembered
// until Log out. ClassKernel Science's own.

interface AccessState {
  unlocked: boolean;
  /**
   * Unlocks the full toolbox if `typed` is the password; false if it isn't.
   * Rejects with NoPasswordCheck where the browser can't check one (not on https).
   */
  unlock(typed: string): Promise<boolean>;
  /** Log out: the full toolbox is locked again on this browser. */
  lock(): void;
}

function readUnlocked(): boolean {
  try {
    return rememberedUnlock(localStorage.getItem(ACCESS_KEY));
  } catch {
    return false;
  }
}

export const useAccess = create<AccessState>((set) => ({
  unlocked: readUnlocked(),

  async unlock(typed) {
    if (!(await passwordMatches(typed))) return false;
    try {
      localStorage.setItem(ACCESS_KEY, PASSWORD_HASH);
    } catch {
      // Not remembered by this browser; unlocked until the page closes.
    }
    set({ unlocked: true });
    return true;
  },

  lock() {
    try {
      localStorage.removeItem(ACCESS_KEY);
    } catch {
      // Nothing was remembered.
    }
    set({ unlocked: false });
  },
}));

// Another tab of the site logged in or out: this one follows.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === ACCESS_KEY || e.key === null) useAccess.setState({ unlocked: readUnlocked() });
  });
}
