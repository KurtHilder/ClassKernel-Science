import { CSSProperties, useState } from "react";
import { formatNumber, parseDecimal } from "../numbers";

/**
 * A box for a number, written the South African way: it shows the decimal
 * comma (0,1 not 0.1) and takes a comma or a point as typed, which a browser's
 * own number box doesn't do everywhere. Half-typed text ("0,", "−") is left
 * alone while typing; a value in range goes straight to onChange, and one out
 * of range is outlined and pulled into range when the box loses focus.
 */
export default function DecimalInput({
  value,
  onChange,
  label,
  min = -Infinity,
  max = Infinity,
  decimals = 4,
  empty,
  allowNegative = min < 0,
  width,
  disabled,
  className,
  style,
}: {
  value: number;
  onChange: (value: number) => void;
  /** Read out by screen readers: what the number is, and its unit. */
  label?: string;
  min?: number;
  max?: number;
  /** The most decimals shown when the box isn't being typed in. */
  decimals?: number;
  /** The number an emptied box means, such as 0 for a phase left out of the timer. Without it, the box goes back to its value. */
  empty?: number;
  /** Read a negative number even where none is allowed: it is then pulled up to the least allowed. */
  allowNegative?: boolean;
  width?: number;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const read = (text: string) => (empty !== undefined && !text.trim() ? empty : parseDecimal(text, allowNegative));
  const typed = draft === null ? null : read(draft);
  const bad = draft !== null && (typed === null || typed < min || typed > max);
  const shown = formatNumber(value, decimals).replace(/^-/, "−");

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={bad || undefined}
      className={`decimal-input ${bad ? "bad" : ""} ${className ?? ""}`.trim()}
      style={width ? { width, ...style } : style}
      disabled={disabled}
      value={draft ?? shown}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = read(e.target.value);
        if (n !== null && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        if (typed !== null && (typed < min || typed > max)) onChange(Math.min(max, Math.max(min, typed)));
        setDraft(null);
      }}
    />
  );
}
