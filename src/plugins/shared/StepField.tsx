import DecimalInput from "./DecimalInput";

/**
 * A number with big − and + buttons either side, for the figure tools. The site is used on a touch panel, where the
 * browser's own little arrows are far too small to hit. Each tool passes its own class for the row (`gp-field`…)
 * and imports the styles, tool-layout.css, itself: imported here, they would load in another order and move things.
 */
export default function StepField({
  label,
  suffix,
  value,
  onChange,
  min,
  max,
  step,
  decimals = 2,
  disabled = false,
  className,
}: {
  label: string;
  /** The unit, shown in brackets after the label. */
  suffix?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  disabled?: boolean;
  className: string;
}) {
  const nudge = (by: number) => onChange(Math.min(max, Math.max(min, Number((value + by).toFixed(decimals)))));
  return (
    <label className={disabled ? `${className} disabled` : className}>
      <span className="step-label">
        {label}
        {suffix ? <span className="muted"> ({suffix})</span> : null}
      </span>
      <span className="step-number">
        <button className="small" disabled={disabled} onClick={() => nudge(-step)} aria-label={`Decrease ${label}`}>
          −
        </button>
        <DecimalInput label={suffix ? `${label} (${suffix})` : label} value={value} min={min} max={max} decimals={decimals} disabled={disabled} onChange={onChange} />
        <button className="small" disabled={disabled} onClick={() => nudge(step)} aria-label={`Increase ${label}`}>
          +
        </button>
      </span>
    </label>
  );
}
