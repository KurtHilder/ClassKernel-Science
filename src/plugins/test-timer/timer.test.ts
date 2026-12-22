import { describe, expect, it } from "vitest";
import { addMinute, formatCountdown, isTimer, pauseTimer, phaseEnds, resumeTimer, skipPhase, startTimer, tick } from "./timer";

const phases = [
  { label: "Reading time", seconds: 60 },
  { label: "Writing time", seconds: 120 },
];
const T0 = 1_000_000;

describe("test timer", () => {
  it("counts down from the deadline, not from ticks", () => {
    const s = startTimer(phases, T0);
    const { state, event } = tick(s, T0 + 15_500);
    expect(event).toBe("none");
    expect(state.remaining).toBeCloseTo(44.5, 6);
  });

  it("moves to the next phase with a chime, then finishes", () => {
    let s = startTimer(phases, T0);
    let r = tick(s, T0 + 60_000);
    expect(r.event).toBe("phase");
    expect(r.state.phase).toBe(1);
    expect(r.state.remaining).toBe(120);
    s = r.state;
    r = tick(s, T0 + 60_000 + 120_000);
    expect(r.event).toBe("finish");
    expect(r.state).toMatchObject({ running: false, finished: true, remaining: 0 });
  });

  it("counts a phase from the end of the one before, however late it looks", () => {
    // 10 minutes' reading and 3 hours' writing, looked at again only after an hour (a laptop that was asleep).
    const test = [
      { label: "Reading time", seconds: 600 },
      { label: "Writing time", seconds: 3 * 3600 },
    ];
    const { state, event } = tick(startTimer(test, T0), T0 + 3600_000);
    expect(event).toBe("phase");
    expect(state.phase).toBe(1);
    expect(state.remaining).toBe(130 * 60);
    // It ends when it always would have: 3 hours 10 minutes after the start.
    expect(tick(state, T0 + 190 * 60_000 - 1).event).toBe("none");
    expect(tick(state, T0 + 190 * 60_000).event).toBe("finish");
  });

  it("finishes at once when every phase has ended since it last looked", () => {
    const { state, event } = tick(startTimer(phases, T0), T0 + 3600_000);
    expect(event).toBe("finish");
    expect(state).toMatchObject({ phase: 1, running: false, finished: true, remaining: 0 });
  });

  it("knows when each phase still to come ends", () => {
    const s = startTimer(phases, T0);
    expect(phaseEnds(s)).toEqual([T0 + 60_000, T0 + 180_000]);
    expect(phaseEnds(addMinute(s))).toEqual([T0 + 120_000, T0 + 240_000]);
    expect(phaseEnds(skipPhase(s, T0 + 5_000))).toEqual([T0 + 125_000]);
  });

  it("can be kept as text over a reload, and knows a damaged one", () => {
    const s = startTimer(phases, T0);
    for (const good of [s, pauseTimer(s, T0 + 10_000), tick(s, T0 + 3600_000).state]) {
      expect(isTimer(JSON.parse(JSON.stringify(good)))).toBe(true);
    }
    const bad = [null, 7, "", {}, { ...s, phases: [] }, { ...s, phases: [null] }, { ...s, phase: 2 }, { ...s, phase: "length" }, { ...s, deadline: null }, { ...s, running: 1 }];
    for (const v of bad) expect(isTimer(v), JSON.stringify(v)).toBe(false);
  });

  it("holds still while paused and picks up where it left off", () => {
    let s = startTimer(phases, T0);
    s = pauseTimer(s, T0 + 10_000);
    expect(s.remaining).toBeCloseTo(50, 6);
    expect(tick(s, T0 + 500_000).state.remaining).toBeCloseTo(50, 6); // time passes, nothing moves
    s = resumeTimer(s, T0 + 500_000);
    expect(tick(s, T0 + 510_000).state.remaining).toBeCloseTo(40, 6);
  });

  it("adds a minute whether running or paused", () => {
    let s = startTimer(phases, T0);
    s = addMinute(s);
    expect(tick(s, T0 + 60_000).state.remaining).toBeCloseTo(60, 6);
    s = pauseTimer(s, T0 + 60_000);
    s = addMinute(s);
    expect(s.remaining).toBeCloseTo(120, 6);
  });

  it("skips to the next phase, and ends from the last", () => {
    let s = startTimer(phases, T0);
    s = skipPhase(s, T0 + 5_000);
    expect(s).toMatchObject({ phase: 1, remaining: 120 });
    s = skipPhase(s, T0 + 6_000);
    expect(s).toMatchObject({ finished: true, running: false, remaining: 0 });
    expect(addMinute(s)).toBe(s);
    expect(resumeTimer(s, T0)).toBe(s);
  });

  it("formats the countdown, rounding up", () => {
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(0.2)).toBe("00:01");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(3725)).toBe("1:02:05");
  });
});
