import { describe, expect, it } from "vitest";
import { PUSH_COIL, SHOWN_EMF, chargeRate, emfAt } from "./induction";
import { PUSH_COIL_X, chargeShowsArrow, chargeSpot, magnetLabelX, pushMagnetX } from "./drawing";

// The coil's leads sit at its two ends, as drawPush places them.
const HALF_COIL = (PUSH_COIL.length * 2000) / 2;
const LEFT_LEAD = PUSH_COIL_X - HALF_COIL;
const RIGHT_LEAD = PUSH_COIL_X + HALF_COIL;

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
  it("moves a front charge up the front when the charge increases", () => {
    for (const loops of [6, 18, 30]) {
      for (const k of [0, 1, 2] as const) {
        for (const charge of [0.05, 0.2, 0.37]) {
          const a = chargeSpot(charge, k, loops);
          const b = chargeSpot(charge + 0.01, k, loops);
          // Only check the front half: on it, increasing charge goes up (y falls).
          if (!a.front || !b.front) continue;
          expect(b.y).toBeLessThan(a.y);
        }
      }
    }
  });

  it("moves a back charge down when the charge increases", () => {
    let checked = 0;
    for (const loops of [6, 30]) {
      for (const k of [0, 1, 2] as const) {
        for (const charge of [0.05, 0.2, 0.37, 0.6]) {
          const a = chargeSpot(charge, k, loops);
          const b = chargeSpot(charge + 0.01, k, loops);
          if (a.front || b.front) continue;
          expect(b.y).toBeGreaterThan(a.y);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("agrees with chargeRate and emfAt: a push of the N-pole makes the front charges go up", () => {
    // The N-pole (moment > 0) moving in from the left, towards the coil: emf < 0.
    const emf = emfAt(-0.1, 0.5, 3, coilOf(200));
    expect(emf).toBeLessThan(-SHOWN_EMF);
    const rate = chargeRate(emf);
    expect(rate).toBeGreaterThan(0);
    // Advance the phase by the rate for a short time: the front charge at this phase must rise.
    const before = chargeSpot(0.1, 0, 30);
    const after = chargeSpot(0.1 + rate * 0.01, 0, 30);
    expect(before.front).toBe(true);
    expect(after.y).toBeLessThan(before.y);
  });

  it("agrees with chargeRate and emfAt: a pull of the N-pole makes the front charges go down", () => {
    const emf = emfAt(-0.1, -0.5, 3, coilOf(200));
    expect(emf).toBeGreaterThan(SHOWN_EMF);
    const rate = chargeRate(emf);
    expect(rate).toBeLessThan(0);
    const before = chargeSpot(0.1, 0, 30);
    const after = chargeSpot(0.1 + rate * 0.01, 0, 30);
    expect(after.y).toBeGreaterThan(before.y);
  });
});

describe("chargeShowsArrow", () => {
  it("always gives at least one of the three front charges an arrow, at 200 phases in both directions", () => {
    for (const up of [1, -1]) {
      for (let i = 0; i < 200; i++) {
        const charge = i / 200;
        const shown = ([0, 1, 2] as const).filter((k) => chargeSpot(charge, k, 30).front && chargeShowsArrow(charge, k, up));
        if (shown.length < 1) throw new Error(`no arrow at charge ${charge}, up ${up}`);
      }
    }
  });

  it("never gives a back charge an arrow", () => {
    for (const up of [1, -1]) {
      for (let i = 0; i < 200; i++) {
        const charge = i / 200;
        for (const k of [0, 1, 2] as const) {
          if (!chargeSpot(charge, k, 30).front) expect(chargeShowsArrow(charge, k, up)).toBe(false);
        }
      }
    }
  });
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
