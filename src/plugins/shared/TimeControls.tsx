import { PointerEvent as ReactPointerEvent, useEffect, useRef } from "react";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { formatFixed } from "../numbers";
import { STEPS, stepLabel } from "./timeSteps";
import "./time-controls.css";

type Dir = 1 | -1;

/**
 * One step back or on a press (or with Enter or Space), and on and on while
 * it is held down.
 */
function StepButton({ dir, step, onStep, disabled }: { dir: Dir; step: number; onStep: (dir: Dir) => void; disabled: boolean }) {
  const timer = useRef<number | null>(null);
  // A press held long enough to repeat has done its steps: the click that ends it adds none.
  const repeated = useRef(false);
  // The steps while it is held go to the tool as it is now, not as it was when the press began.
  const latest = useRef(onStep);
  latest.current = onStep;
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);
  const hold = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    repeated.current = false;
    stop();
    const again = (delay: number) => {
      timer.current = window.setTimeout(() => {
        repeated.current = true;
        latest.current(dir);
        again(60);
      }, delay);
    };
    again(450);
  };
  const label = stepLabel(step);
  const name = `${dir < 0 ? "Back" : "Forward"} ${label}`;
  return (
    <button
      className="sim-time-step"
      disabled={disabled}
      onPointerDown={hold}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.detail === 0 || !repeated.current) onStep(dir);
        repeated.current = false;
      }}
      aria-label={name}
      title={`${name} (${dir < 0 ? "←" : "→"} key; hold to keep going)`}
    >
      {dir < 0 && <Icon name="chevron_left" size={20} />}
      {dir < 0 ? "−" : "+"}
      {label}
      {dir > 0 && <Icon name="chevron_right" size={20} />}
    </button>
  );
}

/**
 * The time under a simulation's pictures, to choose a moment: a step back, a
 * slider through the run, a step on, and the size of a step. The tool's
 * onStep and onGo pause the run at the moment chosen.
 */
export default function TimeControls({
  t,
  start = 0,
  end,
  step,
  onStep,
  onGo,
  onStepSize,
  steps = STEPS,
  disabled = false,
}: {
  /** The time on the screen, s. */
  t: number;
  /** Where the slider starts, s: 0, unless the start of a long run has been let go. */
  start?: number;
  /** How far the slider reaches, s. */
  end: number;
  /** The size of a step, s: one of the steps offered. */
  step: number;
  onStep: (dir: Dir) => void;
  onGo: (t: number) => void;
  onStepSize: (step: number) => void;
  /** The step sizes offered, s: STEPS unless the tool needs others (a slow wave, half a second). */
  steps?: readonly number[];
  /** Nothing to step through (a run that can't happen). */
  disabled?: boolean;
}) {
  // The slider in whole steps up to the end or just past it, so that its far end (the End key, or
  // dragging it right) is the end of the run itself, not the last whole step before it.
  const top = Math.round(Math.ceil(end / step - 1e-9) * step * 1e6) / 1e6;
  // The slider's own start, a whole number of steps, so that its steps land on whole steps.
  const from = Math.round(Math.ceil(start / step - 1e-9) * step * 1e6) / 1e6;
  return (
    <div className={`sim-time${steps.length > 3 ? " sim-time-many" : ""}`} role="group" aria-label="Choose the moment">
      <StepButton dir={-1} step={step} onStep={onStep} disabled={disabled} />
      <input
        type="range"
        className="sim-time-scrub"
        aria-label="Time into the run"
        aria-valuetext={`${formatFixed(t, 3)} s`}
        min={from}
        max={top}
        step={step}
        value={Math.max(from, Math.min(t, end))}
        disabled={disabled}
        onChange={(e) => onGo(Math.max(start, Math.min(end, Number(e.target.value))))}
      />
      <StepButton dir={1} step={step} onStep={onStep} disabled={disabled} />
      <Segmented<number> small label="Step size" options={steps.map((v) => ({ value: v, label: stepLabel(v) }))} value={step} onChange={onStepSize} />
    </div>
  );
}

/** The arrow keys step too, while `on`, in teacher mode as well, unless a field, a list, a slider or a message has them. */
export function useStepKeys(onStep: (dir: Dir) => void, on = true): void {
  const latest = useRef(onStep);
  latest.current = onStep;
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const at = e.target as HTMLElement | null;
      if (at?.closest("input, select, textarea, [contenteditable='true'], [role='slider'], [role='radiogroup'], [role='tablist'], [role='dialog']:not(.teacher-mode)")) return;
      e.preventDefault();
      latest.current(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
}
