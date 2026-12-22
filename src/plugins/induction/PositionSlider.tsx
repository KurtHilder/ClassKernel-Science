// The magnet's position under the picture: a strip from far out (-30 cm) to
// fully in the coil's centre (0). It is uncontrolled because the animation
// loop writes the input's value and the readout every frame; a finger on the
// strip goes through onGo, the same path as a drag on the picture, so a fast
// slide gives a big emf and a stop gives none. Styles in sliders.css.

import { RefObject } from "react";
import { formatFixed } from "../numbers";
import "./sliders.css";

/**
 * The readout for a position in cm from the coil's centre: its distance from
 * the centre, or "at the centre" when it is within 0,05 cm of it. Used by the
 * slider's words, its aria-valuetext and the view's per-frame writes, so the
 * wording lives only here.
 */
export function positionText(cm: number): string {
  return Math.abs(cm) < 0.05 ? "at the centre" : `${formatFixed(Math.abs(cm), 1)} cm from the centre`;
}

export default function PositionSlider({
  onGo,
  onGrab,
  inputRef,
  valueRef,
  disabled = false,
}: {
  /** Called with the magnet's position in metres as the strip is moved. */
  onGo: (metres: number) => void;
  /** Called when a finger first presses the strip, so a scripted move can be taken over. */
  onGrab?: () => void;
  inputRef: RefObject<HTMLInputElement>;
  valueRef: RefObject<HTMLSpanElement>;
  disabled?: boolean;
}) {
  return (
    <div className="em-position">
      <div className="em-position-head">
        <span className="em-position-label">Magnet&rsquo;s position</span>
        <span className="em-position-value" ref={valueRef}>
          {positionText(-30)}
        </span>
      </div>
      <div className="em-position-row">
        <span className="em-position-end" aria-hidden="true">Out</span>
        <input
          ref={inputRef}
          className="em-position-track"
          type="range"
          defaultValue={-30}
          min={-30}
          max={0}
          step={0.1}
          disabled={disabled}
          aria-label="Magnet's position"
          aria-valuetext={positionText(-30)}
          onPointerDown={() => onGrab?.()}
          onChange={(e) => onGo(Number(e.target.value) / 100)}
        />
        <span className="em-position-end" aria-hidden="true">In</span>
      </div>
    </div>
  );
}
