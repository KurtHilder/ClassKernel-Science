// Types shared between the tools and the site around them.

/** How the test timer's running countdown is drawn. */
export type TimerDisplay = "circle" | "hourglass" | "flip";

/**
 * A reusable test-timer set-up, remembered by the browser. A test is run as an
 * optional reading phase followed by a writing phase; either can be 0.
 */
export interface TimerPreset {
  name: string;
  readingMinutes: number;
  writingMinutes: number;
  display: TimerDisplay;
  /** Play a chime at phase changes and when time is up. */
  chime: boolean;
}
