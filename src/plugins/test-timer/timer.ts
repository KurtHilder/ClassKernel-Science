// The test timer's countdown, as plain functions over a state object so it can
// run outside any one screen (see ./timerStore.ts) and be tested in
// Node. Time always comes in as an argument; nothing here reads the clock.

export interface TimerPhase {
  label: string;
  seconds: number;
}

export interface TimerState {
  phases: TimerPhase[];
  phase: number;
  /** Seconds left in the current phase. */
  remaining: number;
  /** When the current phase ends (ms since epoch) while running. */
  deadline: number;
  running: boolean;
  finished: boolean;
}

/** What a tick asks the caller to do: nothing, a phase-change chime, or the end chime. */
export type TimerEvent = "none" | "phase" | "finish";

export function startTimer(phases: TimerPhase[], now: number): TimerState {
  return { phases, phase: 0, remaining: phases[0].seconds, deadline: now + phases[0].seconds * 1000, running: true, finished: false };
}

/**
 * Advance to the time `now`, moving to the next phase or finishing when one
 * runs out. A phase counts from the end of the one before it, not from when
 * this looked: in a tab out of sight, or on a laptop that was asleep, that can
 * be much later.
 */
export function tick(s: TimerState, now: number): { state: TimerState; event: TimerEvent } {
  if (!s.running) return { state: s, event: "none" };
  let { phase, deadline } = s;
  while (now >= deadline && phase < s.phases.length - 1) deadline += s.phases[++phase].seconds * 1000;
  if (now >= deadline) return { state: { ...s, phase, deadline, remaining: 0, running: false, finished: true }, event: "finish" };
  return { state: { ...s, phase, deadline, remaining: (deadline - now) / 1000 }, event: phase === s.phase ? "none" : "phase" };
}

/** When this phase and those after it end (ms since epoch), if the timer runs on. */
export function phaseEnds(s: TimerState): number[] {
  let end = s.deadline;
  return s.phases.slice(s.phase).map((p, i) => (i === 0 ? end : (end += p.seconds * 1000)));
}

/** Is this a timer? What the tab kept over a reload may be damaged, or from another version of the site. */
export function isTimer(v: unknown): v is TimerState {
  const s = v as TimerState | null;
  return (
    !!s &&
    Array.isArray(s.phases) &&
    s.phases.every((p) => typeof p?.label === "string" && Number.isFinite(p.seconds)) &&
    Number.isInteger(s.phase) &&
    !!s.phases[s.phase] &&
    Number.isFinite(s.remaining) &&
    Number.isFinite(s.deadline) &&
    typeof s.running === "boolean" &&
    typeof s.finished === "boolean"
  );
}

export function pauseTimer(s: TimerState, now: number): TimerState {
  if (!s.running) return s;
  return { ...s, running: false, remaining: Math.max(0, (s.deadline - now) / 1000) };
}

export function resumeTimer(s: TimerState, now: number): TimerState {
  if (s.running || s.finished || s.remaining <= 0) return s;
  return { ...s, running: true, deadline: now + s.remaining * 1000 };
}

export function addMinute(s: TimerState): TimerState {
  if (s.finished) return s;
  return { ...s, remaining: s.remaining + 60, deadline: s.deadline + (s.running ? 60000 : 0) };
}

/** Jump to the next phase, or end the timer from the last one. */
export function skipPhase(s: TimerState, now: number): TimerState {
  if (s.phase < s.phases.length - 1) {
    const next = s.phases[s.phase + 1].seconds;
    return { ...s, phase: s.phase + 1, remaining: next, deadline: now + next * 1000, finished: false };
  }
  return { ...s, remaining: 0, running: false, finished: true };
}

/** "mm:ss" (or "h:mm:ss") for a countdown, rounding up so 0:00 means done. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ---------- colour progression ----------
// As a phase runs down the graphic moves green → blue → orange → red.
export const COLOR_STOPS = ["#006600", "#1F497D", "#D6701C", "#CF1717"];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** elapsed 0 (full) → 1 (empty), interpolated across the four stops. */
export function phaseColor(elapsed: number): string {
  const e = Math.max(0, Math.min(1, elapsed));
  const segCount = COLOR_STOPS.length - 1;
  const seg = Math.min(segCount - 1, Math.floor(e * segCount));
  const localT = e * segCount - seg;
  return mix(COLOR_STOPS[seg], COLOR_STOPS[seg + 1], localT);
}
