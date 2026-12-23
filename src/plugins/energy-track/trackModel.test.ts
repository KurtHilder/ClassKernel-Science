import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, G, PRESETS, TrackParams, energiesOf, frictionNow, makeTrack, memo, pointX, speedOf, startRun, step } from "./trackModel";

const params = (patch: Partial<TrackParams> = {}): TrackParams => ({ ...DEFAULT_PARAMS, ...patch });
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.heights;

describe("the track", () => {
  it("goes through its points, and never overshoots them between", () => {
    const h = preset("two-valleys");
    const t = makeTrack(h);
    h.forEach((y, i) => expect(t.y(pointX(i))).toBeCloseTo(y, 9));
    for (let x = 0; x <= 10; x += 0.01) {
      const i = Math.min(5, Math.floor(x / (10 / 6)));
      expect(t.y(x)).toBeGreaterThanOrEqual(Math.min(h[i], h[i + 1]) - 1e-9);
      expect(t.y(x)).toBeLessThanOrEqual(Math.max(h[i], h[i + 1]) + 1e-9);
    }
  });
  it("its slope is the height's gradient", () => {
    const t = makeTrack(preset("valley"));
    for (const x of [0.7, 2.5, 4.1, 8.8]) expect(t.slope(x)).toBeCloseTo((t.y(x + 1e-5) - t.y(x - 1e-5)) / 2e-5, 4);
  });
});

describe("no friction (G10): mechanical energy is conserved", () => {
  it("rises to its starting height on the other side of a valley, and is fastest at the bottom", () => {
    const p = params();
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    let far = 0;
    let fastest = 0;
    for (let i = 0; i < 400; i++) {
      step(run, p, t, 0.01);
      far = Math.max(far, run.x);
      fastest = Math.max(fastest, speedOf(run, p, t));
      expect(energiesOf(run, p, t).em).toBeCloseTo(run.E0, 9);
    }
    expect(far).toBeCloseTo(10 - 0.2, 2);
    expect(fastest).toBeCloseTo(Math.sqrt(2 * G * (run.h0 - 0.3)), 1);
  });
  it("can't get over a hill higher than where it started", () => {
    const p = params({ heights: preset("hill") });
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    let far = 0;
    for (let i = 0; i < 1000; i++) {
      step(run, p, t, 0.01);
      far = Math.max(far, run.x);
    }
    expect(far).toBeLessThan(5);
    expect(far).toBeGreaterThan(3.5);
  });
  it("bounces off the buffer at the end of the flat and comes back", () => {
    const p = params({ heights: preset("ramp") });
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    let reachedEnd = false;
    let back = 10;
    for (let i = 0; i < 1500; i++) {
      step(run, p, t, 0.01);
      if (run.x > 9 && run.dir === -1) reachedEnd = true;
      if (reachedEnd) back = Math.min(back, run.x);
    }
    expect(reachedEnd).toBe(true);
    expect(back).toBeLessThan(0.5);
  });
  it("G10 has no friction, whatever the setting", () => {
    const p = params({ friction: 0.3 });
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    step(run, p, t, 5);
    expect(run.lost).toBe(0);
  });
});

describe("friction (G12): W_nc = ΔEk + ΔEp", () => {
  it("friction's work is μmg × the horizontal distance, and balances the energies", () => {
    const p = params({ grade: "g12", friction: 0.1 });
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    let path = 0;
    let x = run.x;
    for (let i = 0; i < 3000; i++) {
      step(run, p, t, 0.001);
      path += Math.abs(run.x - x);
      x = run.x;
    }
    const e = energiesOf(run, p, t);
    expect(run.lost / (0.1 * p.mass * G * path)).toBeCloseTo(1, 4);
    expect(e.wnc).toBeCloseTo(e.ek + e.ep - run.E0, 9);
    expect(e.em).toBeLessThan(run.E0);
  });
  it("comes to rest in the valley, and the working says so", () => {
    const p = params({ grade: "g12", friction: 0.2 });
    const t = makeTrack(p.heights);
    const run = startRun(p, t);
    step(run, p, t, 60);
    expect(run.stopped).toBe(true);
    expect(Math.abs(t.slope(run.x))).toBeLessThanOrEqual(0.2);
    const steps = memo(run, p, t);
    expect(steps.map((s) => s.head)).toEqual(["Let go from rest", "Now", "The work done by friction"]);
    expect(steps[2].lines[0]).toBe("W_{nc} = ΔE_k + ΔE_p");
  });
  it("says W_nc = ΔE_k + ΔE_p follows from the work–energy theorem, and isn't the theorem itself", () => {
    expect(frictionNow("−3,1", "39,2", "36,1")).toContain(" to 36,1 J. That follows from the work–energy theorem: W_{nc} = ΔE_k + ΔE_p. Each swing");
  });
  it("friction can hold a cart let go on a gentle slope", () => {
    const p = params({ grade: "g12", friction: 0.3, release: 5 });
    const t = makeTrack(p.heights);
    expect(startRun(p, t).stopped).toBe(true);
  });
});
