// A slider that can only stop on its stops: the native range input moves over
// the stop's index, so nothing between two stops can be chosen, and the keys
// move exactly one stop. Used for choices with a few named steps, such as the
// magnet's strength or the coil's turns. Works in the ordinary panel and in
// teacher mode; styles in sliders.css.

import { useEffect, useRef, useState } from "react";
import { useTeacherFlash } from "../shared/TeacherMode";
import "./sliders.css";

/** The thumb is this wide (px); its centre runs from half a thumb in from each end of the track. */
const THUMB = 28;

/** Where a point at fraction `f` of the way along the stops sits under the thumb, as a CSS length. */
function thumbAt(f: number): string {
  return `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${f})`;
}

export default function SnapSlider<T extends string | number>({
  label,
  stops,
  value,
  affects = [],
  onChange,
}: {
  label: string;
  stops: { value: T; label: string }[];
  /** The value of the stop chosen. A value that matches no stop shows the first. */
  value: T;
  /** The readouts this slider changes. */
  affects?: string[];
  onChange: (v: T) => void;
}) {
  const flash = useTeacherFlash();
  const [changed, setChanged] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const last = Math.max(stops.length - 1, 0);
  const found = stops.findIndex((s) => s.value === value);
  const index = found < 0 ? 0 : found;
  // A single stop has nothing to move between: its one tick sits in the middle.
  const frac = (i: number) => (last > 0 ? i / last : 0.5);
  const fill = thumbAt(frac(index));

  // A choice made by a click on a tick or by the input: the same change either way.
  const choose = (i: number) => {
    if (i === index || !stops[i]) return;
    onChange(stops[i].value);
    flash(affects);
    setChanged(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setChanged(false), 900);
  };

  return (
    <div className={`em-snap ${changed ? "em-snap-changed" : ""}`}>
      <div className="em-snap-head">
        <span className="em-snap-label">{label}</span>
        <span className="em-snap-value">{stops[index]?.label}</span>
      </div>
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={index}
        aria-label={label}
        aria-valuetext={stops[index]?.label}
        style={{ ["--fill" as string]: fill }}
        onChange={(e) => choose(Number(e.target.value))}
      />
      {/* The labels under the track are for looking at only: the input above is the control, so a
          screen reader hears the stop once, and a tick is not a second tab stop. */}
      <div className="em-snap-ticks" aria-hidden="true">
        {stops.map((s, i) => (
          <span
            key={String(s.value)}
            className={`em-snap-tick ${i === index ? "em-snap-tick-on" : ""}`}
            style={{ left: thumbAt(frac(i)) }}
            onClick={() => choose(i)}
          >
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
