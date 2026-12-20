import { useCallback, useState } from "react";
import Icon from "../components/Icon";
import "./explanations.css";

// The Explanations switch in the header (ClassKernel Science's own, not
// ClassKernel's): the grey notes under a simulation's settings that explain
// them, shown or hidden in every simulation at once, and remembered by this
// browser. The notes stay in the tools' own code; explanations.css hides them
// by the tools' class names when the switch is off.

/** The simulations with explanations under their settings: the switch is in the header while one is open. */
export const EXPLAINED_TOOLS: ReadonlySet<string> = new Set([
  "inclined-plane",
  "collisions",
  "trampoline",
  "ac-generator",
  "dc-motor",
  "faradays-law",
  "circuits",
  "photoelectric-effect",
  "fields",
  "collision-theory",
  "chemical-equilibrium",
  "ph-curves",
  "galvanic-cells",
  "electrolytic-cells",
  "particle-model",
  "limiting-reactants",
  "gas-laws",
  "molecular-shape",
  "energy-track",
  "refraction",
  "wave-machine",
]);

const KEY = "classkernel.site.explanations";

function shownAtFirst(): boolean {
  try {
    return localStorage.getItem(KEY) !== "hidden";
  } catch {
    return true;
  }
}

/** Whether the explanations are shown (they are, until the switch is turned off), and the way to change it. */
export function useExplanations(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(shownAtFirst);
  const change = useCallback((on: boolean) => {
    setShown(on);
    try {
      if (on) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, "hidden");
    } catch {
      // Not remembered by this browser; it still works until the page closes.
    }
  }, []);
  return [shown, change];
}

/** The switch: a pill in the header with the word and an on/off track (on a phone, a round button with the icon alone). */
export function ExplanationsSwitch({ shown, onChange }: { shown: boolean; onChange: (shown: boolean) => void }) {
  return (
    <button
      type="button"
      className="site-explain"
      role="switch"
      aria-checked={shown}
      aria-label="Explanations"
      title={shown ? "Hide the explanations under the settings" : "Show the explanations under the settings"}
      onClick={() => onChange(!shown)}
    >
      <Icon name="info" size={20} />
      <span className="site-explain-word">Explanations</span>
      <span className="site-explain-track" aria-hidden>
        <span className="site-explain-knob" />
      </span>
    </button>
  );
}
