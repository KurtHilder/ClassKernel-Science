import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DROP_TURNS,
  MAGNETS,
  MOVE_TIME,
  PUSH_FAR,
  PUSH_RANGES,
  PUSH_TURNS,
  RING,
  SHOWN_EMF,
  acCurrent,
  chargeCount,
  chargeRate,
  dcCurrent,
  dcCurrentRate,
  dropGraphText,
  dropRun,
  emfAt,
  fairTest,
  gradientThroughOrigin,
  linkShape,
  linkSlope,
  linkage,
  magnetById,
  movePosition,
  nearEndPole,
  pushCoil,
  restingPlace,
  ringExplanation,
  secondaryEmf,
  trialSetup,
  trialTable,
  type Move,
  type Speed,
} from "./induction";

const coil = pushCoil(200);

describe("the flux linkage of a magnet on the coil's axis", () => {
  it("is greatest with the magnet in the middle, symmetrical, and next to nothing far away", () => {
    expect(linkShape(0, coil)).toBeGreaterThan(linkShape(0.03, coil));
    expect(linkShape(0.05, coil)).toBeCloseTo(linkShape(-0.05, coil), 12);
    expect(linkShape(1, coil)).toBeLessThan(0.002);
    expect(linkShape(0, coil)).toBeLessThan(2);
  });

  it("its slope is the derivative of the shape", () => {
    for (const z of [-0.2, -0.05, 0.01, 0.07]) {
      const h = 1e-6;
      expect(linkSlope(z, coil)).toBeCloseTo((linkShape(z + h, coil) - linkShape(z - h, coil)) / (2 * h), 5);
    }
  });

  it("is proportional to N and to the magnet's strength", () => {
    expect(linkage(0.02, 3, pushCoil(400))).toBeCloseTo(2 * linkage(0.02, 3, coil), 15);
    expect(linkage(0.02, 6, coil)).toBeCloseTo(2 * linkage(0.02, 3, coil), 15);
  });
});

describe("EM-04: pushing and pulling the magnet", () => {
  it("no motion, no emf", () => {
    expect(emfAt(-0.1, 0, 3, coil)).toBeCloseTo(0, 15);
  });

  it("pushing in and pulling out give opposite emfs; the S-pole reverses it too", () => {
    // The magnet waits on the left (negative z), N-pole pointing right at the coil (+ moment).
    const pushIn = emfAt(-0.08, 0.5, 3, coil);
    const pullOut = emfAt(-0.08, -0.5, 3, coil);
    const sPushIn = emfAt(-0.08, 0.5, -3, coil);
    expect(Math.sign(pushIn)).toBe(-Math.sign(pullOut));
    expect(sPushIn).toBeCloseTo(-pushIn, 15);
  });

  it("faster, stronger or more turns: a bigger emf, in proportion", () => {
    const base = emfAt(-0.08, 0.5, 3, coil);
    expect(emfAt(-0.08, 1, 3, coil)).toBeCloseTo(2 * base, 15);
    expect(emfAt(-0.08, 0.5, 6, coil)).toBeCloseTo(2 * base, 15);
    expect(emfAt(-0.08, 0.5, 3, pushCoil(400))).toBeCloseTo(2 * base, 15);
  });

  it("the emf is proportional to N at all six turn stops, at the same z and v", () => {
    const perTurn = emfAt(-0.08, 0.5, 3, pushCoil(PUSH_TURNS[0])) / PUSH_TURNS[0];
    expect(PUSH_TURNS).toEqual([100, 200, 300, 400, 500, 1000]);
    for (const n of PUSH_TURNS) {
      expect(emfAt(-0.08, 0.5, 3, pushCoil(n)) / n).toBeCloseTo(perTurn, 15);
    }
  });

  it("the weak, medium and strong magnets give emfs in the ratio 1 : 2 : 4", () => {
    const [weak, standard, strong] = MAGNETS.map((m) => emfAt(-0.08, 0.5, m.moment, coil));
    expect(standard / weak).toBeCloseTo(2, 12);
    expect(strong / weak).toBeCloseTo(4, 12);
    expect(MAGNETS.map((m) => m.moment)).toEqual([1.5, 3, 6]);
  });

  it("a scripted push starts and ends at rest, in from far out", () => {
    expect(movePosition("push", "slow", 0, -PUSH_FAR)).toBeCloseTo(-PUSH_FAR, 12);
    expect(movePosition("push", "slow", 5, -PUSH_FAR)).toBeCloseTo(0, 12);
    expect(movePosition("pull", "fast", 5, 0)).toBeCloseTo(-PUSH_FAR, 12);
  });

  it("Lenz: an increasing linkage makes the near end repel", () => {
    expect(nearEndPole(1)).toBe("N");
    expect(nearEndPole(-1)).toBe("S");
    expect(nearEndPole(0)).toBeNull();
  });

  it("the charge rate has the sign of the emf's opposite: an emf below zero drives charges up the front", () => {
    expect(chargeRate(-0.5)).toBeGreaterThan(0);
    expect(chargeRate(0.5)).toBeLessThan(0);
  });

  it("shows 2, 3, 4, 5, 6 and 7 charges for 100, 200, 300, 400, 500 and 1 000 turns", () => {
    expect([100, 200, 300, 400, 500, 1000].map(chargeCount)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it("keeps the count between 2 and 7 for any turns, and rounds from a straight line between the stops", () => {
    expect(chargeCount(50)).toBe(2);
    expect(chargeCount(5000)).toBe(7);
    for (let t = 1; t <= 2000; t += 7) {
      const n = chargeCount(t);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(7);
    }
    // Between 100 and 200 turns the line runs from 2 to 3, so 150 turns is 2 or 3 (rounded from 2.5).
    expect([2, 3]).toContain(chargeCount(150));
  });

  it("the charges stay put below 3 mV either way, and move from 3 mV up", () => {
    expect(SHOWN_EMF).toBe(0.003);
    expect(chargeRate(0)).toBe(0);
    expect(chargeRate(0.0029)).toBe(0);
    expect(chargeRate(-0.0029)).toBe(0);
    expect(chargeRate(0.003)).toBeLessThan(0);
    expect(chargeRate(-0.003)).toBeGreaterThan(0);
  });

  it("the charges speed up as the emf grows, and stop growing at 4 turns a second from 1.5 V", () => {
    expect(Math.abs(chargeRate(-0.5))).toBeGreaterThan(Math.abs(chargeRate(-0.01)));
    expect(Math.abs(chargeRate(-0.01))).toBeGreaterThan(0);
    expect(chargeRate(-1.5)).toBeCloseTo(4, 12);
    expect(chargeRate(1.5)).toBeCloseTo(-4, 12);
    expect(chargeRate(-3)).toBeCloseTo(4, 12);
    expect(chargeRate(5)).toBeCloseTo(-4, 12);
  });

  it("the magnet rests inside, part-way or outside the coil", () => {
    expect(restingPlace(0)).toBe("inside the coil");
    expect(restingPlace(-0.3)).toBe("outside the coil");
    expect(restingPlace(-0.05)).toBe("part-way into the coil");
  });

  it("the boundaries: wholly inside up to 15 mm from the centre, wholly outside from 65 mm", () => {
    expect(restingPlace(0.015)).toBe("inside the coil");
    expect(restingPlace(-0.015)).toBe("inside the coil");
    expect(restingPlace(0.0151)).toBe("part-way into the coil");
    expect(restingPlace(-0.0649)).toBe("part-way into the coil");
    expect(restingPlace(0.065)).toBe("outside the coil");
    expect(restingPlace(-0.065)).toBe("outside the coil");
  });

  // The largest emf in a scripted move, found by stepping movePosition through it
  // and taking the velocity from each step. The magnet's centre is the z.
  function scriptedPeak(move: Move, speed: Speed, moment: number, turns: number, from: number): number {
    const dt = 1e-4;
    const T = MOVE_TIME[speed];
    const c = pushCoil(turns);
    let peak = 0;
    for (let t = 0; t < T; t += dt) {
      const x0 = movePosition(move, speed, t, from);
      const x1 = movePosition(move, speed, t + dt, from);
      const e = emfAt((x0 + x1) / 2, (x1 - x0) / dt, moment, c);
      if (Math.abs(e) > Math.abs(peak)) peak = e;
    }
    return peak;
  }

  it("a fast push with the strong magnet and 1 000 turns peaks at 1.4 to 1.5 V, within the 1 500 mV range", () => {
    const peak = Math.abs(scriptedPeak("push", "fast", 6, 1000, -PUSH_FAR));
    expect(peak).toBeGreaterThan(1.4);
    expect(peak).toBeLessThan(1.5);
    expect(peak).toBeLessThan(PUSH_RANGES[1]);
  });

  it("a slow push with the medium magnet and 200 turns peaks at about 0,050 V", () => {
    const peak = Math.abs(scriptedPeak("push", "slow", 3, 200, -PUSH_FAR));
    expect(peak).toBeGreaterThan(0.048);
    expect(peak).toBeLessThan(0.052);
  });
});

describe("EM-05: a magnet dropped through a coil", () => {
  const setup = { turns: 200, moment: magnetById("standard").moment, height: 0.005 };
  const run = dropRun(setup);

  it("gives two peaks of opposite sign, the second larger as the magnet speeds up", () => {
    expect(Math.sign(run.first.emf)).toBe(-Math.sign(run.second.emf));
    expect(Math.abs(run.second.emf)).toBeGreaterThan(Math.abs(run.first.emf));
    expect(run.first.t).toBeLessThan(run.middle);
    expect(run.second.t).toBeGreaterThan(run.middle);
    // Through zero as the magnet passes the middle: the linkage is at its greatest.
    const mid = run.samples.reduce((b, s) => (Math.abs(s.t - run.middle) < Math.abs(b.t - run.middle) ? s : b));
    expect(Math.abs(mid.emf)).toBeLessThan(0.02);
  });

  it("the 200-turn coil's first peak is about 0,3 V, as the practical book's data", () => {
    expect(Math.abs(run.first.emf)).toBeGreaterThan(0.25);
    expect(Math.abs(run.first.emf)).toBeLessThan(0.36);
  });

  it("the peak emf is directly proportional to N", () => {
    const peaks = DROP_TURNS.map((turns) => Math.abs(dropRun({ ...setup, turns }).first.emf));
    expect(peaks[1]).toBeCloseTo(2 * peaks[0], 9);
    expect(peaks[2]).toBeCloseTo(4 * peaks[0], 9);
  });

  it("a stronger magnet, or a higher drop, gives a bigger peak", () => {
    const strong = dropRun({ ...setup, moment: magnetById("strong").moment });
    const higher = dropRun({ ...setup, height: 0.2 });
    expect(Math.abs(strong.first.emf)).toBeGreaterThan(Math.abs(run.first.emf));
    expect(Math.abs(higher.first.emf)).toBeGreaterThan(Math.abs(run.first.emf));
    expect(MAGNETS.map((m) => m.id)).toEqual(["weak", "standard", "strong"]);
  });

  it("repeat drops differ a little, never by much", () => {
    const a = Math.abs(dropRun(trialSetup(setup, 1)).first.emf);
    const b = Math.abs(dropRun(trialSetup(setup, -1)).first.emf);
    expect(a).not.toBeCloseTo(b, 4);
    expect(Math.abs(a - b) / Math.abs(run.first.emf)).toBeLessThan(0.1);
  });

  it("tables the trials by coil, averages them, and spots an unfair test", () => {
    const t = (turns: number, peak: number, magnetId = "standard", height = 0.005) => ({ turns, peak, magnetId, height });
    const trials = [t(200, 0.3), t(200, 0.32), t(400, 0.61)];
    const rows = trialTable(trials);
    expect(rows.map((r) => r.turns)).toEqual([200, 400, 800]);
    expect(rows[0].average).toBeCloseTo(0.31, 12);
    expect(rows[2].average).toBeNull();
    expect(fairTest(trials)).toBe(true);
    expect(fairTest([...trials, t(800, 1.3, "strong")])).toBe(false);
    expect(fairTest([...trials, t(800, 1.3, "standard", 0.1)])).toBe(false);
  });

  it("claims no proportion from trials that weren't a fair test (P6)", () => {
    const unfair = "The trials weren't a fair test, so this graph shows nothing about N alone: use the same magnet and drop height.";
    expect(dropGraphText(false, 0.00155, 3)).toBe(unfair);
    expect(dropGraphText(false, 0.00155, 1)).toBe(unfair);
    expect(dropGraphText(true, 0.00155, 3)).toBe("A straight line through the origin: the peak emf is directly proportional to N. Gradient 1,55 × 10⁻³ V per turn.");
    expect(dropGraphText(true, null, 0)).toBe("Plot the average peak emf against N: a straight line through the origin shows the peak emf is directly proportional to N.");
  });

  it("the book's exam data lie on a line through the origin", () => {
    const m = gradientThroughOrigin([
      [200, 0.31],
      [400, 0.62],
      [600, 0.95],
      [800, 1.24],
    ])!;
    expect(m * 1000).toBeCloseTo(1.556, 2);
    expect(gradientThroughOrigin([])).toBeNull();
  });
});

describe("EM-06: mutual induction", () => {
  it("explains holding the switch closed as holding it, not as closing it (P1)", () => {
    expect(ringExplanation("Switch held closed")).toBe("With the switch held closed the primary's current is steady, so the flux in the ring is steady: no change of flux, no emf. The needle stays at zero.");
    expect(ringExplanation("Switch closed")).toMatch(/^Closing the switch: /);
    expect(ringExplanation("Switch opened")).toMatch(/^Opening the switch: /);
    expect(ringExplanation("AC")).toMatch(/^With AC /);
    expect(ringExplanation("First coil connected to an AC supply instead")).toMatch(/^With AC /);
  });

  it("closing the switch: the current grows to its steady value, and the emf dies away while it is held", () => {
    expect(dcCurrent(true, 0, 0)).toBe(0);
    expect(dcCurrent(true, 10, 0)).toBeCloseTo(RING.current, 9);
    expect(secondaryEmf(dcCurrentRate(true, 10, 0))).toBeCloseTo(0, 9);
  });

  it("opening it gives a bigger kick the other way: the current collapses faster", () => {
    const on = secondaryEmf(dcCurrentRate(true, 0, 0));
    const off = secondaryEmf(dcCurrentRate(false, 0, RING.current));
    expect(Math.sign(on)).toBe(-Math.sign(off));
    expect(Math.abs(off)).toBeGreaterThan(Math.abs(on));
  });

  it("AC keeps changing, so the secondary's emf never stops", () => {
    expect(acCurrent(0)).toBeCloseTo(0, 12);
    expect(acCurrent(0.25 / RING.frequency)).toBeCloseTo(RING.current, 12);
  });
});

describe("the readings", () => {
  it("write a reading that rounds to zero without a minus sign", async () => {
    const { mV, volts } = await import("./drawing");
    expect(volts(-0.001)).toBe("0,00 V");
    expect(volts(-0.25)).toBe("−0,25 V");
    expect(mV(-0.0002)).toBe("0 mV");
    expect(mV(-0.038)).toBe("−38 mV");
  });
});

describe("the saved set-up, loaded from this computer", () => {
  // The store reads localStorage once, when it is first imported, so each case
  // stubs localStorage and loads a fresh copy of the module.
  async function loadWith(saved: unknown) {
    const store = {
      getItem: (key: string) => (key === "classkernel.induction.params" && saved !== undefined ? JSON.stringify(saved) : null),
      setItem: () => {},
      removeItem: () => {},
    };
    Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true, writable: true });
    vi.resetModules();
    const mod = await import("./inductionStore");
    return mod.useInduction.getState().params;
  }

  beforeEach(() => {
    vi.resetModules();
  });

  it("the defaults: medium magnet, 200 turns, the 150 mV range", async () => {
    const p = await loadWith(undefined);
    expect(p.pushMagnet).toBe("standard");
    expect(p.pushTurns).toBe(200);
    expect(p.pushRange).toBe(0.15);
  });

  it("an old saved 150 turns falls back to 200; 300 is kept", async () => {
    expect((await loadWith({ pushTurns: 150 })).pushTurns).toBe(200);
    expect((await loadWith({ pushTurns: 300 })).pushTurns).toBe(300);
  });

  it("an unknown magnet falls back to the medium one; a known one is kept", async () => {
    expect((await loadWith({ pushMagnet: "ultra" })).pushMagnet).toBe("standard");
    expect((await loadWith({ pushMagnet: "strong" })).pushMagnet).toBe("strong");
  });

  it("a range that is not offered falls back to 0,15 V; 1,5 V is kept", async () => {
    expect((await loadWith({ pushRange: 0.5 })).pushRange).toBe(0.15);
    expect((await loadWith({ pushRange: 1.5 })).pushRange).toBe(1.5);
  });
});
