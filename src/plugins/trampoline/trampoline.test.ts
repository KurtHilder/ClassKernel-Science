import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARAMS,
  G,
  HOLD_HEIGHT,
  MAT_K,
  RELEASES,
  Release,
  TEDDY_CONTACT,
  TEDDY_E,
  TrampParams,
  STEPS,
  breakpoints,
  canLetGo,
  childAt,
  childCycle,
  childContacts,
  nextChildContact,
  plan,
  stateAt,
  stepTime,
  teddyAt,
} from "./trampoline";
import { memo } from "./memo";

const P = (patch: Partial<TrampParams> = {}): TrampParams => ({ ...DEFAULT_PARAMS, ...patch });
const text = (steps: ReturnType<typeof memo>) => steps.flatMap((s) => s.lines).join("\n");

describe("the child's bounce", () => {
  it("leaves the mat at v = √(2gH) and is in the air for 2v/g", () => {
    const c = childCycle(P({ bounceHeight: 1.2 }));
    expect(c.v0).toBeCloseTo(Math.sqrt(2 * 9.8 * 1.2), 12);
    expect(c.flight).toBeCloseTo((2 * c.v0) / 9.8, 12);
    // From the top: at the mat after half the flight, moving down at v₀.
    const s = childAt(c, 1.2, c.flight / 2 - 1e-9);
    expect(s.y).toBeCloseTo(0, 6);
    expect(s.v).toBeCloseTo(-c.v0, 6);
  });

  it("on the springy mat: sinks until the mat's energy equals what it brought, and leaves at the speed it came", () => {
    for (const [m, H] of [
      [30, 1.2],
      [20, 0.5],
      [50, 2],
    ]) {
      const p = P({ childMass: m, bounceHeight: H });
      const c = childCycle(p);
      // ½mv₀² + mg·s = ½ks² at the lowest point.
      expect(0.5 * m * c.v0 ** 2 + m * G * c.maxSqueeze).toBeCloseTo(0.5 * MAT_K * c.maxSqueeze ** 2, 6);
      const bottom = childAt(c, H, c.flight / 2 + c.contact / 2);
      expect(bottom.y).toBeCloseTo(-c.maxSqueeze, 9);
      expect(bottom.v).toBeCloseTo(0, 9);
      expect(bottom.a).toBeCloseTo(c.maxAccel, 6);
      expect(c.maxForce).toBeCloseTo(m * (G + c.maxAccel), 6);
      const leaving = childAt(c, H, c.flight / 2 + c.contact + 1e-9);
      expect(leaving.y).toBeCloseTo(0, 6);
      expect(leaving.v).toBeCloseTo(c.v0, 6);
      // Back to the same height: the next top.
      expect(childAt(c, H, c.period).y).toBeCloseTo(H, 9);
    }
  });

  it("a 30 kg child bouncing 1,2 m high: about 0,3 s on the mat, sinking about 0,5 m", () => {
    const c = childCycle(P());
    expect(c.contact).toBeGreaterThan(0.25);
    expect(c.contact).toBeLessThan(0.4);
    expect(c.maxSqueeze).toBeGreaterThan(0.4);
    expect(c.maxSqueeze).toBeLessThan(0.6);
  });

  it("its velocity is the gradient of its position, and its acceleration the gradient of its velocity", () => {
    const p = P();
    const c = childCycle(p);
    const h = 1e-6;
    for (let t = 0.013; t < 3 * c.period; t += 0.0371) {
      const s = childAt(c, p.bounceHeight, t);
      const before = childAt(c, p.bounceHeight, t - h);
      const after = childAt(c, p.bounceHeight, t + h);
      expect((after.y - before.y) / (2 * h)).toBeCloseTo(s.v, 4);
      expect((after.v - before.v) / (2 * h)).toBeCloseTo(s.a, 3);
    }
  });

  it("on the instant mat: the velocity reverses at the mat, with no time spent on it", () => {
    const p = P({ mat: "instant" });
    const c = childCycle(p);
    expect(c.contact).toBe(0);
    expect(c.period).toBeCloseTo(c.flight, 12);
    const t = c.flight / 2;
    expect(childAt(c, p.bounceHeight, t - 1e-9).v).toBeCloseTo(-c.v0, 6);
    expect(childAt(c, p.bounceHeight, t + 1e-9).v).toBeCloseTo(c.v0, 6);
    expect(childAt(c, p.bounceHeight, t + 0.1).a).toBe(-G);
  });

  it("finds the contacts in a window and the next one after a time", () => {
    const c = childCycle(P());
    const list = childContacts(c, 0, 3 * c.period);
    expect(list.length).toBe(3);
    expect(list[0][0]).toBeCloseTo(c.flight / 2, 12);
    expect(list[1][0] - list[0][0]).toBeCloseTo(c.period, 12);
    expect(list[0][1] - list[0][0]).toBeCloseTo(c.contact, 12);
    expect(nextChildContact(c, c.flight / 2 + 0.01)[0]).toBeCloseTo(c.period + c.flight / 2, 12);
  });

  it("warns when the mat would have to stretch further than it is above the ground", () => {
    expect(plan(P(), null).problem).toBe("");
    expect(plan(P({ childMass: 90, bounceHeight: 3 }), null).problem).toMatch(/hit the ground/);
    expect(plan(P({ childMass: 90, bounceHeight: 3, mat: "instant" }), null).problem).toBe("");
  });
});

describe("letting go of the teddy", () => {
  it("waits for the button, and then lets go with the child's velocity, held above the child's feet", () => {
    const p = P({ release: "button" });
    const waiting = plan(p, null);
    expect(waiting.release).toBeNull();
    expect(waiting.tEnd).toBe(Infinity);
    const held = stateAt(p, waiting, 0.7);
    expect(held.teddy.held).toBe(true);
    expect(held.teddy.y - held.child.y).toBeCloseTo(HOLD_HEIGHT.head, 12);
    expect(held.teddy.v).toBe(held.child.v);
    const pl = plan(p, 1.9);
    const child = childAt(pl.cycle, p.bounceHeight, 1.9);
    expect(pl.release?.v).toBeCloseTo(child.v, 12);
    expect(pl.release?.y).toBeCloseTo(child.y + HOLD_HEIGHT.head, 12);
    expect(pl.tEnd).toBeGreaterThan(1.9);
  });

  it("each chosen moment is where the papers would put it, on the second bounce", () => {
    const H = 1.2;
    const v0 = Math.sqrt(2 * G * H);
    const expected: Record<Exclude<Release, "button">, [number, number]> = {
      top: [H, 0],
      halfDown: [H / 2, -Math.sqrt(G * H)],
      touch: [0, -v0],
      bottom: [-childCycle(P()).maxSqueeze, 0],
      leave: [0, v0],
      halfUp: [H / 2, Math.sqrt(G * H)],
    };
    for (const mat of ["springy", "instant"] as const) {
      for (const { id, springyOnly } of RELEASES) {
        if (id === "button" || (springyOnly && mat === "instant")) continue;
        const p = P({ release: id, mat, bounceHeight: H });
        const pl = plan(p, null);
        const r = pl.release!;
        const [y, v] = expected[id];
        expect(r.childY, `${id} ${mat}`).toBeCloseTo(y, 9);
        expect(r.v, `${id} ${mat}`).toBeCloseTo(v, 9);
        expect(r.t).toBeGreaterThanOrEqual(pl.cycle.period - 1e-9);
        expect(r.t).toBeLessThan(2 * pl.cycle.period);
        // The child really is there then (away from the instant mat's jump in velocity).
        if (!(mat === "instant" && (id === "touch" || id === "leave"))) {
          const s = childAt(pl.cycle, H, r.t);
          expect(s.y).toBeCloseTo(r.childY, 6);
          expect(s.v).toBeCloseTo(r.v, 6);
        }
      }
    }
  });

  it("the lowest point is the moment of touching on the instant mat", () => {
    const pl = plan(P({ release: "bottom", mat: "instant" }), null);
    expect(pl.release?.v).toBeCloseTo(-pl.cycle.v0, 9);
  });

  it("in free fall: the highest point and the speed at the mat follow the equations of motion", () => {
    const p = P({ release: "leave" });
    const pl = plan(p, null);
    const r = pl.release!;
    const path = pl.teddy!;
    // Thrown up at v₀ from 1,5 m: rises v₀²/2g, so its base peaks at H + 1,5 m.
    expect(path.peaks[0].y).toBeCloseTo(p.bounceHeight + HOLD_HEIGHT.head, 9);
    expect(path.peaks[0].t - r.t).toBeCloseTo(r.v / G, 9);
    const first = path.landings[0];
    expect(first.speedIn).toBeCloseTo(Math.sqrt(r.v ** 2 + 2 * G * r.y), 9);
    expect(first.t - r.t).toBeCloseTo((r.v + first.speedIn) / G, 9);
    const mid = teddyAt(path, r.t + 0.3);
    expect(mid.a).toBe(-G);
    expect(mid.v).toBeCloseTo(r.v - G * 0.3, 9);
    expect(mid.y).toBeCloseTo(r.y + r.v * 0.3 - 0.5 * G * 0.09, 9);
  });

  it("while both are in the air they move together: the teddy stays the same height above the child's feet", () => {
    for (const release of ["top", "halfDown", "leave", "halfUp"] as const) {
      const p = P({ release });
      const pl = plan(p, null);
      const r = pl.release!;
      const [touch] = nextChildContact(pl.cycle, r.t + 1e-6);
      for (let t = r.t; t < Math.min(touch, pl.teddy!.landings[0].t); t += 0.01) {
        const s = stateAt(p, pl, t);
        expect(s.teddy.held).toBe(t < r.t);
        expect(s.teddy.y - s.child.y, release).toBeCloseTo(HOLD_HEIGHT.head, 6);
        expect(s.teddy.v - s.child.v, release).toBeCloseTo(0, 6);
      }
    }
  });

  it("its mass makes no difference to how it moves", () => {
    const light = plan(P({ release: "top", teddyMass: 0.2 }), null).teddy!;
    const heavy = plan(P({ release: "top", teddyMass: 4 }), null).teddy!;
    expect(heavy.landings.map((l) => l.t)).toEqual(light.landings.map((l) => l.t));
    expect(heavy.restAt).toBe(light.restAt);
  });

  it("bounces with half its speed on the instant mat, a little lower each time, until it lies still", () => {
    const pl = plan(P({ release: "top", mat: "instant" }), null);
    const { landings, restAt } = pl.teddy!;
    expect(landings.length).toBeGreaterThan(2);
    for (const l of landings.slice(0, -1)) expect(l.speedOut).toBeCloseTo(TEDDY_E * l.speedIn, 12);
    expect(landings[landings.length - 1].speedOut).toBe(0);
    expect(teddyAt(pl.teddy!, restAt + 1)).toMatchObject({ y: 0, v: 0, a: 0, atRest: true });
    expect(pl.tEnd).toBeGreaterThan(restAt);
  });

  it("on the springy mat: squashes for about 0,12 s and keeps about half its speed, pushed up by the mat", () => {
    const pl = plan(P({ release: "top" }), null);
    const path = pl.teddy!;
    const first = path.landings[0];
    expect(first.speedOut / first.speedIn).toBeGreaterThan(TEDDY_E - 0.08);
    expect(first.speedOut / first.speedIn).toBeLessThan(TEDDY_E + 0.08);
    const sq = path.segs.find((s) => s.kind === "squash")!;
    expect(sq.t1 - sq.t0).toBeGreaterThan(TEDDY_CONTACT * 0.8);
    expect(sq.t1 - sq.t0).toBeLessThan(TEDDY_CONTACT * 1.2);
    const inMat = teddyAt(path, (sq.t0 + sq.t1) / 2);
    expect(inMat.onMat).toBe(true);
    expect(inMat.y).toBeLessThan(0);
    expect(inMat.a).toBeGreaterThan(0);
    // It leaves at the mat's level, moving up at the speed recorded.
    const out = teddyAt(path, sq.t1);
    expect(out.y).toBeCloseTo(0, 9);
    expect(out.v).toBeCloseTo(first.speedOut, 9);
    expect(path.landings[path.landings.length - 1].speedOut).toBe(0);
    expect(Number.isFinite(path.restAt)).toBe(true);
  });

  it("on the springy mat it settles soon after its last bounce, resting just into the mat", () => {
    for (const release of ["top", "leave", "touch"] as const) {
      const pl = plan(P({ release }), null);
      const path = pl.teddy!;
      // Five or six bounces, each about half as long as the one before: a couple of seconds, not more.
      expect(path.restAt - path.landings[0].t, release).toBeLessThan(3);
      const still = teddyAt(path, path.restAt + 0.5);
      expect(still.atRest).toBe(true);
      expect(still.y).toBeLessThanOrEqual(0);
      expect(still.y).toBeGreaterThan(-0.03);
    }
  });

  it("let go at the bottom of the mat: from rest, so it starts by falling", () => {
    const pl = plan(P({ release: "bottom" }), null);
    const r = pl.release!;
    expect(r.childOnMat).toBe(true);
    expect(r.v).toBeCloseTo(0, 9);
    expect(pl.teddy!.peaks[0].t).toBeGreaterThan(pl.teddy!.landings[0].t);
    expect(pl.teddy!.landings[0].speedIn).toBeCloseTo(Math.sqrt(2 * G * r.y), 9);
  });

  it("lists the moments the graphs must sample exactly", () => {
    const pl = plan(P({ release: "top" }), null);
    const pts = breakpoints(pl, 0, pl.tEnd);
    expect(pts).toContain(pl.release!.t);
    expect(pts).toContain(pl.teddy!.landings[0].t);
    expect(pts).toContain(pl.cycle.flight / 2);
  });
});

describe("the memo", () => {
  it("works the teddy let go at the top of the bounce, up positive", () => {
    const pl = plan(P({ release: "top" }), null);
    const m = text(memo(P({ release: "top" }), pl, "up"));
    expect(m).toContain("Upwards is positive, so a = −9,8 m·s⁻²");
    expect(m).toContain("v_i = 4,85 m·s⁻¹: the child leaves the mat at 4,85 m·s⁻¹");
    expect(m).toContain("the teddy's base is 1,20 + 1,5 = 2,70 m above it");
    expect(m).toContain("v_i = 0,00 m·s⁻¹ (the top of the bounce)");
    expect(m).toContain("Δx = −2,70 m");
    // v² = 2(9,8)(2,7) = 52,92 → v = 7,27 m·s⁻¹; Δt = 7,27/9,8 = 0,74 s.
    expect(m).toContain("= 52,92 → v_f = −7,27 m·s⁻¹ (moving downwards)");
    expect(m).toContain("= 0,74 s after letting go");
    expect(m).toContain("It hits the mat at a speed of 7,27 m·s⁻¹.");
    expect(m).toContain("the teddy stays 1,5 m above the child's feet");
    expect(m).not.toContain("Up to its highest point");
  });

  it("let go on the way up: it rises first, and down positive flips the signs", () => {
    const p = P({ release: "leave" });
    const pl = plan(p, null);
    const steps = memo(p, pl, "down");
    expect(steps.map((s) => s.head)).toContain("Up to its highest point");
    const m = text(steps);
    expect(m).toContain("Downwards is positive, so a = 9,8 m·s⁻²");
    expect(m).toContain("v_i = −4,85 m·s⁻¹ (upwards)");
    expect(m).toContain("0 = −4,85 + (9,8)Δt → Δt = 0,49 s");
    expect(m).toContain("Δx = −1,20 m");
    expect(m).toContain("its base reaches 2,70 m above the mat");
    expect(m).toContain("the child's feet are level with the mat (0 m), so the teddy's base is 1,5 m above it.");
  });

  it("waits for the button before working the teddy", () => {
    const m = text(memo(P(), plan(P(), null), "up"));
    expect(m).toContain("Press Let go of the teddy");
    expect(m).not.toContain("Free fall");
  });

  it("let go while the child is on the mat: the mat pushes the child, not the teddy", () => {
    const p = P({ release: "bottom" });
    const m = text(memo(p, plan(p, null), "up"));
    expect(m).toContain("The child is on the mat when the teddy is let go");
    expect(m).toContain("momentarily at rest");
  });
});

describe("choosing a moment", () => {
  it("steps a millisecond, ten or a tenth of a second at a time", () => {
    expect(STEPS).toEqual([0.001, 0.01, 0.1]);
    expect(stepTime(2.65, 0.001, 1, 10)).toBe(2.651);
    expect(stepTime(2.65, 0.001, -1, 10)).toBe(2.649);
    expect(stepTime(2.65, 0.01, 1, 10)).toBe(2.66);
    expect(stepTime(2.65, 0.1, -1, 10)).toBe(2.6);
    expect(stepTime(2.65, 0.1, 1, 10)).toBe(2.7);
  });

  it("from a moment between steps (where a run was paused), goes from the time on the screen to the next whole step", () => {
    // 2,6504 s shows as 2,650 s: a step back shows 2,649 s, a step on 2,651 s.
    expect(stepTime(2.6504, 0.001, -1, 10)).toBe(2.649);
    expect(stepTime(2.6504, 0.001, 1, 10)).toBe(2.651);
    // 2,6556 s shows as 2,656 s: steps of 10 ms go to 2,66 and 2,65 s.
    expect(stepTime(2.6556, 0.01, 1, 10)).toBe(2.66);
    expect(stepTime(2.6556, 0.01, -1, 10)).toBe(2.65);
    expect(stepTime(2.6556, 0.1, 1, 10)).toBe(2.7);
    expect(stepTime(2.6556, 0.1, -1, 10)).toBe(2.6);
  });

  it("a thousand steps of 1 ms make exactly a second: no rounding creeps in", () => {
    let t = 0;
    for (let i = 0; i < 1000; i++) t = stepTime(t, 0.001, 1, 10);
    expect(t).toBe(1);
    for (let i = 0; i < 1000; i++) t = stepTime(t, 0.001, -1, 10);
    expect(t).toBe(0);
  });

  it("never goes before the start or past the end of the run", () => {
    expect(stepTime(0, 0.001, -1, 10)).toBe(0);
    expect(stepTime(0.05, 0.1, -1, 10)).toBe(0);
    expect(stepTime(9.9995, 0.001, 1, 10)).toBe(10);
    // Waiting for the button, the run has no end yet.
    expect(stepTime(25, 0.1, 1, Infinity)).toBe(25.1);
  });

  it("Let go works again after going back to before it was pressed: letting go moves to then", () => {
    const p = P({ release: "button" });
    expect(canLetGo(p, null, 1.2)).toBe(true);
    // Pressed at 2 s: not again later in the same run…
    expect(canLetGo(p, 2, 2)).toBe(false);
    expect(canLetGo(p, 2, 2.5)).toBe(false);
    // …but back before 2 s, it can be let go earlier.
    expect(canLetGo(p, 2, 1.999)).toBe(true);
    // A chosen moment lets go by itself: no button.
    expect(canLetGo(P({ release: "top" }), null, 1)).toBe(false);
  });
});
