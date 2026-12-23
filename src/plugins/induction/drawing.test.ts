import { describe, expect, it } from "vitest";
import { PUSH_COIL, PUSH_TURNS, RING, SHOWN_EMF, acCurrent, acCurrentRate, chargeCount, chargeRate, dcCurrent, dcCurrentRate, emfAt, secondaryEmf } from "./induction";
import { PUSH_COIL_X, RingScene, chargeAlpha, chargeArrowReach, chargeShowsArrow, chargeSlot, chargeSpot, drawRing, loopsFor, magnetLabelX, pushBands, pushMagnetX } from "./drawing";
import { written } from "../shared/writing.fixture";

// The coil's leads sit at its two ends, as drawPush places them.
const HALF_COIL = (PUSH_COIL.length * 2000) / 2;
const LEFT_LEAD = PUSH_COIL_X - HALF_COIL;
const RIGHT_LEAD = PUSH_COIL_X + HALF_COIL;
/** The drawn coil's centre line and radius, scene units. */
const COIL_Y = 150;
const RAD = PUSH_COIL.radius * 2000;

/**
 * Half the width, scene units, of each magnet's name in 14 px Arial, measured in
 * Chromium: weak magnet 83,3; medium magnet 100,4; strong magnet 89,5.
 */
const NAME_HALF = { weak: 41.6, medium: 50.2, strong: 44.7 };

/** The push coil with N turns, for emfAt. Only the turns differ from the drawn coil. */
function coilOf(turns: number) {
  return { turns, ...PUSH_COIL };
}

describe("chargeSpot", () => {
  it("keeps every charge on the front, from the bottom of the coil up to the top", () => {
    for (let i = 0; i < 200; i++) {
      const charge = i / 200;
      const s = chargeSpot(charge, 0, 3, 9);
      expect(s.along).toBeGreaterThanOrEqual(0);
      expect(s.along).toBeLessThan(1);
      expect(s.y).toBeGreaterThanOrEqual(COIL_Y - RAD - 1e-9);
      expect(s.y).toBeLessThanOrEqual(COIL_Y + RAD + 1e-9);
    }
  });

  it("starts at the bottom of the front and goes up as the charge grows", () => {
    expect(chargeSpot(0, 0, 4, 11).along).toBe(0);
    expect(chargeSpot(0, 0, 4, 11).y).toBeCloseTo(COIL_Y + RAD, 6);
    const a = chargeSpot(0.1, 0, 4, 11);
    const b = chargeSpot(0.11, 0, 4, 11);
    expect(b.along).toBeGreaterThan(a.along);
    expect(b.y).toBeLessThan(a.y);
  });

  it("restarts seamlessly: the charge is wrapped modulo 1, so a whole turn changes nothing", () => {
    for (let i = 0; i < 200; i++) {
      const charge = i / 200;
      for (let n = 2; n <= 7; n++) {
        for (let k = 0; k < n; k++) {
          const a = chargeSpot(charge, k, n, 13);
          const b = chargeSpot(charge + 1, k, n, 13);
          const c = chargeSpot(charge + 0.5, k, n, 13);
          expect(b.x).toBeCloseTo(a.x, 9);
          expect(b.y).toBeCloseTo(a.y, 9);
          expect(c.x).toBeCloseTo(a.x, 9);
          expect(c.y).toBeCloseTo(a.y, 9);
        }
      }
    }
  });

  it("agrees with chargeRate and emfAt: a push of the N-pole makes the charges go up", () => {
    // The N-pole (moment > 0) moving in from the left, towards the coil: emf < 0.
    const emf = emfAt(-0.1, 0.5, 3, coilOf(200));
    expect(emf).toBeLessThan(-SHOWN_EMF);
    const rate = chargeRate(emf);
    expect(rate).toBeGreaterThan(0);
    const before = chargeSpot(0.1, 0, 3, 9);
    const after = chargeSpot(0.1 + rate * 0.01, 0, 3, 9);
    expect(before.along).toBeLessThan(0.9);
    expect(after.y).toBeLessThan(before.y);
  });

  it("agrees with chargeRate and emfAt: a pull of the N-pole makes the charges go down", () => {
    const emf = emfAt(-0.1, -0.5, 3, coilOf(200));
    expect(emf).toBeGreaterThan(SHOWN_EMF);
    const rate = chargeRate(emf);
    expect(rate).toBeLessThan(0);
    const before = chargeSpot(0.3, 0, 3, 9);
    const after = chargeSpot(0.3 + rate * 0.01, 0, 3, 9);
    expect(before.along).toBeGreaterThan(0.1);
    expect(after.y).toBeGreaterThan(before.y);
  });
});

describe("chargeAlpha", () => {
  it("falls to half at the top and comes back up from half at the bottom, never lower", () => {
    expect(chargeAlpha(0)).toBeCloseTo(0.5, 9);
    expect(chargeAlpha(0.5)).toBe(1);
    expect(chargeAlpha(0.95)).toBeCloseTo(0.75, 9);
    for (let i = 0; i <= 1000; i++) {
      expect(chargeAlpha(i / 1000)).toBeGreaterThanOrEqual(0.5);
      expect(chargeAlpha(i / 1000)).toBeLessThanOrEqual(1);
    }
  });
});

describe("chargeShowsArrow", () => {
  it("always gives at least one charge an arrow, for every count from 2 to 7, at 200 phases in both directions", () => {
    for (const up of [1, -1]) {
      for (let n = 2; n <= 7; n++) {
        for (let i = 0; i < 200; i++) {
          const charge = i / 200;
          const shown = Array.from({ length: n }, (_, k) => k).filter((k) => chargeShowsArrow(charge, k, n, up));
          if (shown.length < 1) throw new Error(`no arrow at n ${n}, charge ${charge}, up ${up}`);
        }
      }
    }
  });
});

describe("chargeSlot", () => {
  it("gives each charge its own place in the cycle, for every count from 2 to 7", () => {
    for (let n = 2; n <= 7; n++) {
      const places = Array.from({ length: n }, (_, k) => chargeSlot(k, n));
      expect([...places].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });

  it("gives n = 7 the places 0, 4, 1, 5, 2, 6, 3, and n = 6 the places 0, 3, 1, 4, 2, 5", () => {
    expect(Array.from({ length: 7 }, (_, k) => chargeSlot(k, 7))).toEqual([0, 4, 1, 5, 2, 6, 3]);
    expect(Array.from({ length: 6 }, (_, k) => chargeSlot(k, 6))).toEqual([0, 3, 1, 4, 2, 5]);
  });
});

describe("disc spacing", () => {
  // The smallest centre-to-centre gap for each turns setting, over 200 phases, with the drawn loops.
  for (const turns of PUSH_TURNS) {
    it(`keeps any two charge centres at least 25.5 apart at ${turns} turns, over 200 phases`, () => {
      const n = chargeCount(turns);
      const loops = loopsFor(turns);
      let smallest = Infinity;
      for (let i = 0; i < 200; i++) {
        const spots = Array.from({ length: n }, (_, k) => chargeSpot(i / 200, k, n, loops));
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            smallest = Math.min(smallest, Math.hypot(spots[a].x - spots[b].x, spots[a].y - spots[b].y));
          }
        }
      }
      expect(smallest).toBeGreaterThanOrEqual(25.5);
    });
  }
});

describe("magnetLabelX", () => {
  it("never puts a name within 6 units of either lead, for every x from -0.30 to 0 m", () => {
    for (const name of ["weak", "medium", "strong"] as const) {
      const half = NAME_HALF[name];
      for (let i = 0; i <= 30; i++) {
        const x = -0.3 + i * 0.01;
        const lab = magnetLabelX(pushMagnetX(x), half);
        const l = lab - half;
        const r = lab + half;
        for (const lead of [LEFT_LEAD, RIGHT_LEAD]) {
          const clear = r <= lead - 6 || l >= lead + 6;
          if (!clear) throw new Error(`${name} at x=${x.toFixed(2)}: name [${l.toFixed(1)}, ${r.toFixed(1)}] within 6 of lead ${lead}`);
        }
      }
    }
  });

  it("sits between the two leads once the magnet's centre is past the left lead", () => {
    for (const name of ["weak", "medium", "strong"] as const) {
      const half = NAME_HALF[name];
      for (let i = 0; i <= 30; i++) {
        const x = -0.3 + i * 0.01;
        const mx = pushMagnetX(x);
        if (mx < LEFT_LEAD + 1e-6) continue;
        const lab = magnetLabelX(mx, half);
        expect(lab - half).toBeGreaterThanOrEqual(LEFT_LEAD + 6 - 1e-9);
        expect(lab + half).toBeLessThanOrEqual(RIGHT_LEAD - 6 + 1e-9);
      }
    }
  });

  it("follows the magnet exactly while the magnet is clear of the coil", () => {
    const mx = pushMagnetX(-0.2);
    expect(magnetLabelX(mx, NAME_HALF.medium)).toBe(mx);
  });
});

describe("the ring's flux label (P2)", () => {
  const label = (scene: Pick<RingScene, "supply" | "closed" | "current" | "emf">, question = false) =>
    written((ctx) => drawRing(ctx, { ...scene, maxCurrent: RING.current, fullScale: 3, needle: 0 }, { screen: true, question }))
      .map((l) => l.words)
      .filter((w) => / flux$/.test(w))
      .join();
  const dc = (closed: boolean, since: number, from: number) => ({ supply: "dc" as const, closed, current: dcCurrent(closed, since, from), emf: secondaryEmf(dcCurrentRate(closed, since, from)) });

  it("says changing only while the flux changes: just after closing or opening", () => {
    expect(label(dc(true, 0, 0))).toBe("changing flux");
    expect(label(dc(true, 0.5, 0))).toBe("changing flux");
    expect(label(dc(true, 3, 0))).toBe("steady flux");
    expect(label(dc(false, 0.1, RING.current))).toBe("changing flux");
    // The current has almost gone, but the emf is still there to be seen.
    expect(label(dc(false, 0.17, RING.current))).toBe("changing flux");
    expect(label(dc(false, 1, RING.current))).toBe("");
    expect(label(dc(false, 100, 0))).toBe("");
  });

  it("says changing all the time with AC, at the peaks and at no current too", () => {
    for (let t = 0; t <= 2; t += 0.01) expect(label({ supply: "ac", closed: false, current: acCurrent(t), emf: secondaryEmf(acCurrentRate(t)) })).toBe("changing flux");
  });

  it("stays away in question mode", () => {
    expect(label(dc(true, 0, 0), true)).toBe("");
    expect(label(dc(true, 3, 0), true)).toBe("");
  });
});

describe("motion label clearance", () => {
  // The motion arrow and its word sit on a fixed row, so their place does not depend on the magnet's x:
  // the vertical clearance below holds for every magnet position, strength and direction.
  const bands = pushBands();
  const clear = (a: readonly [number, number], b: readonly [number, number]) => a[1] < b[0] || b[1] < a[0];

  it("keeps the motion arrow and its word clear of the coil label and the pole letters", () => {
    for (const other of [bands.coilLabel, bands.poles]) {
      expect(clear(bands.motion, other)).toBe(true);
      expect(clear(bands.motionWord, other)).toBe(true);
    }
  });

  it("keeps the motion arrow clear of its word", () => {
    expect(clear(bands.motion, bands.motionWord)).toBe(true);
  });

  it("keeps every charge's up-arrow tip no higher than y 86, for each turns setting over 200 phases", () => {
    for (const turns of PUSH_TURNS) {
      const n = chargeCount(turns);
      const loops = loopsFor(turns);
      for (let i = 0; i < 200; i++) {
        for (let k = 0; k < n; k++) {
          const spot = chargeSpot(i / 200, k, n, loops);
          if (!chargeShowsArrow(i / 200, k, n, 1)) continue;
          expect(spot.y - chargeArrowReach()).toBeGreaterThanOrEqual(86);
        }
      }
    }
  });

  it("keeps the motion word and arrow above the charges' arrows, which start at y 86", () => {
    expect(bands.motionWord[1]).toBeLessThan(86);
    expect(bands.motion[1]).toBeLessThan(86);
  });
});
