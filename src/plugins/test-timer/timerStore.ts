import { create } from "zustand";
import { TimerDisplay } from "../../lib/types";
import { chime, readyChime } from "../../lib/chime";
import {
  TimerPhase,
  TimerState,
  addMinute as addMinuteTo,
  isTimer,
  pauseTimer,
  phaseEnds,
  resumeTimer,
  skipPhase,
  startTimer,
  tick,
} from "./timer";

/**
 * The test timer, kept outside any one screen so leaving the timer view
 * doesn't stop it: the countdown runs here, the timer screen shows it full
 * size, and the small pop-up (TimerMini) shows it everywhere else. This tab
 * keeps it over a reload too, until it is stopped or the tab is closed.
 */
interface TimerStore {
  /** The running (or finished) timer; null when none is set. */
  timer: TimerState | null;
  display: TimerDisplay;
  chimeOn: boolean;
  /** The teacher closed the "Time's up" pop-up for this timer. */
  dismissed: boolean;
  start(phases: TimerPhase[], display: TimerDisplay, chimeOn: boolean): void;
  pause(): void;
  resume(): void;
  addMinute(): void;
  skip(): void;
  stop(): void;
  dismiss(): void;
}

type Kept = Pick<TimerStore, "timer" | "display" | "chimeOn" | "dismissed">;

/** Where this tab keeps the timer (sessionStorage: gone when the tab is closed). */
const KEPT_KEY = "classkernel.test-timer.running";

/** The timer this tab had before a reload, brought up to date without a chime for what ended meanwhile. */
function readKept(): Kept {
  const none: Kept = { timer: null, display: "circle", chimeOn: true, dismissed: false };
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT_KEY) ?? "null") as Kept | null;
    return kept && isTimer(kept.timer) ? { ...none, ...kept, timer: tick(kept.timer, Date.now()).state } : none;
  } catch {
    return none;
  }
}

function keep() {
  const { timer, display, chimeOn, dismissed } = useTimer.getState();
  try {
    if (timer) sessionStorage.setItem(KEPT_KEY, JSON.stringify({ timer, display, chimeOn, dismissed }));
    else sessionStorage.removeItem(KEPT_KEY);
  } catch {
    // Not kept by this browser; it still runs until the page closes.
  }
}

let interval: ReturnType<typeof setInterval> | undefined;
let alarms: Array<ReturnType<typeof setTimeout>> = [];

/** After any change to the timer but counting down: keep it, and look at the time only while it runs. */
function changed() {
  keep();
  clearInterval(interval);
  alarms.forEach(clearTimeout);
  alarms = [];
  const { timer } = useTimer.getState();
  if (!timer?.running) return;
  interval = setInterval(look, 200);
  // In a tab out of sight the browser may run the interval only once a minute. A single timer set by a
  // tap still comes on time, so there is one for the end of each phase (a moment after, not before).
  alarms = phaseEnds(timer).map((end) => setTimeout(look, end - Date.now() + 50));
}

/** Count down to the time it is now, with a chime when a phase or the test has ended. */
function look() {
  const { timer, chimeOn } = useTimer.getState();
  if (!timer) return;
  const { state, event } = tick(timer, Date.now());
  useTimer.setState({ timer: state });
  if (event === "none") return;
  if (chimeOn) chime(event === "finish" ? 3 : 2);
  if (event === "finish") changed();
  else keep();
}

function update(fn: (t: TimerState) => TimerState) {
  const { timer } = useTimer.getState();
  if (!timer) return;
  useTimer.setState({ timer: fn(timer) });
  changed();
}

export const useTimer = create<TimerStore>((set, get) => ({
  ...readKept(),
  start(phases, display, chimeOn) {
    if (phases.length === 0) return;
    if (chimeOn) readyChime();
    set({ timer: startTimer(phases, Date.now()), display, chimeOn, dismissed: false });
    changed();
  },
  pause: () => update((t) => pauseTimer(t, Date.now())),
  resume() {
    if (get().chimeOn) readyChime();
    update((t) => resumeTimer(t, Date.now()));
  },
  addMinute: () => update(addMinuteTo),
  skip: () => update((t) => skipPhase(t, Date.now())),
  stop() {
    set({ timer: null, dismissed: false });
    changed();
  },
  dismiss() {
    set({ dismissed: true });
    keep();
  },
}));

// A timer kept over a reload counts on. A browser keeps a page silent until it is tapped, so its chime is set up in the
// first tap.
const { timer: kept, chimeOn: keptChime } = useTimer.getState();
if (kept) changed();
if (kept?.running && keptChime) window.addEventListener("click", readyChime, { once: true, capture: true });
