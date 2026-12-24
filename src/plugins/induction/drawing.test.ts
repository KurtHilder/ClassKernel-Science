import { describe, expect, it } from "vitest";
import { Label, cutOff, onEachOther, written } from "../shared/writing.fixture";
import { DROP_TURNS, MAGNETS, PUSH_COIL, PUSH_TURNS, RING, SHOWN_EMF, acCurrent, acCurrentRate, chargeCount, chargeRate, dcCurrent, dcCurrentRate, dropRun, dropZ, emfAt, secondaryEmf } from "./induction";
import {
  PUSH_COIL_X,
  RingScene,
  chargeAlpha,
  chargeArrowReach,
  chargeShowsArrow,
  chargeSlot,
  chargeSpot,
  loopsFor,
  magnetLabelX,
  pushBands,
  pushMagnetX,
  Look,
  SMALL_DROP_GRAPH_H,
  SMALL_DROP_H,
  DROP_W,
  SMALL_GRAPH_W,
  SMALL_PUSH,
  SMALL_PUSH_H,
  SMALL_PUSH_W,
  SMALL_RESULTS_H,
  SMALL_RING_H,
  SMALL_RING_TRACES,
  SMALL_RING_TRACE_H,
  SMALL_RING_W,
  SMALL_SWITCH,
  SMALL_TRACE_H,
  drawDrop,
  drawDropGraph,
  drawLiveTrace,
  drawPush,
  drawResults,
  drawRing,
  overPushMagnet,
  overSwitch,
  pushPositionFor,
  pushRows,
  volts,
} from "./drawing";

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

describe("on a phone", () => {
  const LOOKS: Look[] = [
    { screen: true, question: false, small: true },
    { screen: true, question: true, small: true },
  ];

  /** Draws, and says what is cut off or on something else. */
  function faults(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number) {
    const labels = written(draw);
    expect(labels.length).toBeGreaterThan(0);
    return [...cutOff(labels, w, h), ...onEachOther(labels)];
  }

  it("the magnet and coil write every label whole and none on another, wherever the magnet is", () => {
    const found = new Set<string>();
    for (const look of LOOKS)
      for (const turns of [100, 1000])
        for (const strength of ["weak", "standard", "strong"])
          for (let cm = -30; cm <= 0; cm += 0.5)
            for (const [v, emf] of [[0, 0], [2, -1.999], [-2, 1.999], [0.03, -0.004]]) {
              const scene = { x: cm / 100, v, pole: emf > 0 ? "S" : "N", strength, turns, emf, fullScale: 0.15, needle: emf / 0.15, charge: 0.3 } as const;
              for (const f of faults((ctx) => drawPush(ctx, scene, look), SMALL_PUSH_W, SMALL_PUSH_H)) found.add(`${f} (${cm} cm, v ${v}, ${turns})`);
            }
    expect([...found].slice(0, 5)).toEqual([]);
  });

  it("no charge or its arrow reaches the pole letters' or the coil's name's place", () => {
    const rows = pushRows(true);
    // The pole letters' inner edges, beside the coil, as they are drawn (the magnet's own letters are white).
    const scene = { x: -0.3, v: 0, pole: "N", strength: "standard", turns: 200, emf: -1, fullScale: 1.5, needle: -0.6, charge: 0 } as const;
    const poles = pictured((ctx) => drawPush(ctx, scene, { screen: true, question: false, small: true })).labels.filter((l) => (l.words === "N" || l.words === "S") && l.colour !== "#fff");
    expect(poles.map((l) => l.words)).toEqual(["N", "S"]);
    const [near, far] = [edges(poles[0]).right, edges(poles[1]).left];
    let high = 0;
    for (const turns of PUSH_TURNS) {
      const n = chargeCount(turns);
      for (let i = 0; i < 200; i++)
        for (let k = 0; k < n; k++) {
          const c = chargeSpot(i / 200, k, n, loopsFor(turns, true), SMALL_PUSH);
          for (const up of [1, -1]) {
            const arrow = chargeShowsArrow(i / 200, k, n, up);
            const top = arrow && up > 0 ? c.y - chargeArrowReach(SMALL_PUSH.charge) : c.y - SMALL_PUSH.charge;
            expect(top).toBeGreaterThan(rows.coilLabelY + 10);
            // Where it comes as high as the letters, it is between them (5,4 is half an arrowhead: 0,45 of its 12).
            if (top >= rows.poleY + 9) continue;
            high++;
            expect({ turns, i, k, in: c.x - 5.4 > near && c.x + 5.4 < far }).toEqual({ turns, i, k, in: true });
          }
        }
    }
    expect(high).toBeGreaterThan(0);
  });

  it("draws at most 18 loops, more for more turns, and the charges' discs at most touch", () => {
    expect(PUSH_TURNS.map((n) => loopsFor(n, true))).toEqual([6, 7, 9, 10, 11, 18]);
    for (const turns of PUSH_TURNS) {
      const n = chargeCount(turns);
      expect(n).toBeGreaterThan(1);
      for (let i = 0; i < 200; i++) {
        const spots = Array.from({ length: n }, (_, k) => chargeSpot(i / 200, k, n, loopsFor(turns, true), SMALL_PUSH));
        spots.forEach((a, j) => spots.slice(j + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y), `${turns} turns`).toBeGreaterThan(2 * SMALL_PUSH.charge - 1)));
      }
    }
  });

  it("a finger finds the magnet on the small scene, and its place is read back", () => {
    for (let cm = -30; cm <= 0; cm++) {
      const x = cm / 100;
      const mx = pushMagnetX(x, true);
      // 30 scene units are 22 pixels on a phone 390 wide.
      for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) expect(overPushMagnet(mx + dx, SMALL_PUSH.cy + dy, x, true)).toBe(true);
      expect(overPushMagnet(mx + 60, SMALL_PUSH.cy, x, true)).toBe(false);
      expect(overPushMagnet(mx, SMALL_PUSH.cy + 90, x, true)).toBe(false);
      expect(pushPositionFor(mx, true)).toBeCloseTo(x, 9);
    }
  });

  it("the switch is at least 44 pixels to tap on the small ring", () => {
    const { x, y, w } = SMALL_SWITCH;
    const scale = 336 / SMALL_RING_W;
    for (const [sx, sy] of [[x, y], [x + w, y], [x + w / 2, y - 30 / scale], [x + w / 2, y + 14 / scale]]) expect(overSwitch(sx, sy, true)).toBe(true);
    expect(overSwitch(x + w + 40, y, true)).toBe(false);
    expect(overSwitch(x + w / 2, y - 80, true)).toBe(false);
  });

  it("the drop writes every label whole and none on another, from 0 to 30 cm", () => {
    const found = new Set<string>();
    for (const look of LOOKS)
      for (const turns of DROP_TURNS)
        for (const height of [0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3])
          for (const z of [dropZ({ height }, 0), 0, -0.08]) {
            for (const f of faults((ctx) => drawDrop(ctx, { turns, height, z, emf: -12.34 }, look), DROP_W, SMALL_DROP_H)) found.add(`${f} (${height} m, ${turns}, z ${z})`);
          }
    expect([...found].slice(0, 5)).toEqual([]);
  });

  it("a magnet dropped from far keeps its pole letters readable, wherever it has got to", () => {
    for (let z = 0.35; z >= -0.2; z -= 0.005) {
      const labels = written((ctx) => drawDrop(ctx, { turns: 200, height: 0.3, z, emf: 0 }, LOOKS[0]));
      const letters = labels.filter((l) => l.words === "N" || l.words === "S");
      // Both while the magnet is above or in the coil, neither once it has left the picture.
      if (z >= 0) expect(letters.length, `z ${z}`).toBe(2);
      else if (z < -0.15) expect(letters.length, `z ${z}`).toBe(0);
      else expect(letters.length, `z ${z}`).toBeLessThanOrEqual(2);
      for (const l of letters) expect(l.size).toBeGreaterThanOrEqual(13);
      expect(cutOff(labels, DROP_W, SMALL_DROP_H)).toEqual([]);
    }
  });

  it("the drop's two graphs write every label whole and none on another", () => {
    const found = new Set<string>();
    for (const look of LOOKS)
      for (const turns of DROP_TURNS)
        for (const magnet of MAGNETS)
          for (const height of [0, 0.3]) {
            const run = dropRun({ turns, moment: magnet.moment, height });
            const span = { time: run.end, emf: Math.abs(run.second.emf) * 1.15 };
            for (const [now, upTo] of [[null, 0], [run, run.end / 2], [run, run.end]] as const)
              for (const f of faults((ctx) => drawDropGraph(ctx, now, upTo, run, look, span), SMALL_GRAPH_W, SMALL_DROP_GRAPH_H)) found.add(f);
            const trials = DROP_TURNS.map((n) => ({ turns: n, peak: (Math.abs(run.first.emf) * n) / turns, magnetId: magnet.id, height }));
            for (const list of [[], trials.slice(0, 1), trials]) for (const f of faults((ctx) => drawResults(ctx, list, look), SMALL_GRAPH_W, SMALL_RESULTS_H)) found.add(f);
          }
    expect([...found].slice(0, 5)).toEqual([]);
  });

  it("the ring writes every label whole and none on another", () => {
    for (const look of LOOKS)
      for (const supply of ["dc", "ac"] as const)
        for (const closed of [false, true])
          for (const current of [-2, 0, 1.03, 2])
            for (const emf of [-12.34, 0, 12.34]) {
              const scene = { supply, closed, current, maxCurrent: RING.current, emf, fullScale: 3, needle: emf / 3 };
              expect(faults((ctx) => drawRing(ctx, scene, look), SMALL_RING_W, SMALL_RING_H)).toEqual([]);
            }
  });

  it("the live graphs write every number whole and none on another, late in a lesson too", () => {
    for (const now of [0, 4.2, 9999.7]) {
      const points: Array<[number, number]> = [[now, -1.488]];
      for (const full of [0.15, 1.5]) expect(faults((ctx) => drawLiveTrace(ctx, points, now, full, LOOKS[0], { unit: "mV" }), SMALL_GRAPH_W, SMALL_TRACE_H)).toEqual([]);
      const both = (ctx: CanvasRenderingContext2D) => {
        drawLiveTrace(ctx, points, now, RING.current * 1.25, LOOKS[0], { unit: "V", label: "I in the primary (A)", top: SMALL_RING_TRACES.tops[0], height: SMALL_RING_TRACES.height });
        drawLiveTrace(ctx, points, now, 3, LOOKS[0], { unit: "V", label: "emf in the secondary (V)", top: SMALL_RING_TRACES.tops[1], height: SMALL_RING_TRACES.height });
      };
      expect(faults(both, SMALL_GRAPH_W, SMALL_RING_TRACE_H)).toEqual([]);
    }
  });
});

/** A straight stretch of a line or an edge; a curve is many short ones. */
type Stretch = [number, number, number, number];
type Point = [number, number];
interface Picture {
  labels: Array<Label & { colour: string }>;
  /** What is stroked, with its ink. */
  lines: Array<{ at: Stretch; colour: string }>;
  /** The filled arrowheads, by their three corners (the tip first), the white ones under them left out. */
  heads: Point[][];
  /** The filled dots, by their centres and radii. */
  dots: Array<{ x: number; y: number; r: number }>;
}

/** What a drawing writes and draws: `written`'s labels, and beside them the shapes, which it only passes by. */
function pictured(draw: (ctx: CanvasRenderingContext2D) => void): Picture {
  const lines: Picture["lines"] = [];
  const heads: Point[][] = [];
  const dots: Picture["dots"] = [];
  const colours: string[] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const kept: number[][] = [];
  let path: Point[][] = [];
  let round: Picture["dots"] = [];
  let closed = false;
  const at = (x: number, y: number): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const box = (x: number, y: number, w: number, h: number): Point[] => [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h), at(x, y)];
  const labels = written((under) => {
    const shape: Record<string, (...a: number[]) => void> = {
      save: () => kept.push([...m]),
      restore: () => (m = kept.pop() ?? m),
      translate: (x, y) => ([m[4], m[5]] = at(x, y)),
      rotate: (t) => {
        const [a, b, c, d] = m;
        m = [a * Math.cos(t) + c * Math.sin(t), b * Math.cos(t) + d * Math.sin(t), c * Math.cos(t) - a * Math.sin(t), d * Math.cos(t) - b * Math.sin(t), m[4], m[5]];
      },
      beginPath: () => ((path = []), (round = []), (closed = false)),
      closePath: () => (closed = true),
      moveTo: (x, y) => path.push([at(x, y)]),
      lineTo: (x, y) => path[path.length - 1]?.push(at(x, y)),
      rect: (x, y, w, h) => path.push(box(x, y, w, h)),
      roundRect: (x, y, w, h) => path.push(box(x, y, w, h)),
      ellipse: (x, y, rx, ry, _, from, to) => path.push(Array.from({ length: 25 }, (__, i) => at(x + rx * Math.cos(from + ((to - from) * i) / 24), y + ry * Math.sin(from + ((to - from) * i) / 24)))),
      arc: (x, y, r, from, to) => {
        round.push({ x: at(x, y)[0], y: at(x, y)[1], r });
        shape.ellipse(x, y, r, r, 0, from, to);
      },
    };
    const colour = (of: "fillStyle" | "strokeStyle") => String((under as unknown as Record<string, unknown>)[of]);
    const put = (points: Point[]) => points.slice(1).forEach((q, i) => lines.push({ at: [...points[i], ...q], colour: colour("strokeStyle") }));
    draw(
      new Proxy(under, {
        get: (t, key) => {
          const real = (t as unknown as Record<string | symbol, unknown>)[key];
          return (...a: unknown[]) => {
            const n = a as number[];
            shape[key as string]?.(...n);
            if (key === "stroke") path.forEach((points) => put(closed ? [...points, points[0]] : points));
            if (key === "strokeRect") put(box(n[0], n[1], n[2], n[3]));
            if (key === "fill") {
              if (closed && path.length === 1 && path[0].length === 3 && colour("fillStyle") !== "#fff") heads.push(path[0]);
              dots.push(...round);
            }
            if (key === "fillText" && String(a[0]).trim()) colours.push(colour("fillStyle"));
            return typeof real === "function" ? real(...a) : undefined;
          };
        },
        set: (t, key, value) => Reflect.set(t, key, value),
      }),
    );
  });
  return { labels: labels.map((l, i) => ({ ...l, colour: colours[i] })), lines, heads, dots };
}

const edges = ({ corners }: Label) => {
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
const middle = (l: Label): Point => [(edges(l).left + edges(l).right) / 2, (edges(l).top + edges(l).bottom) / 2];

/** Whether a stretch comes within `room` of a label (a little wider than the fixture's: the browser's letters are). */
function near([x1, y1, x2, y2]: Stretch, l: Label, room: number): boolean {
  const e = edges(l);
  const wider = (e.right - e.left) * 0.015;
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) + 1;
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    if (x > e.left - wider - room && x < e.right + wider + room && y > e.top - room && y < e.bottom + room) return true;
  }
  return false;
}

// 3,5 units of room: the shared axes put a number 8 units from its axis, and the arrowhead there is 4 units either side.
/** The labels that a line, an edge or an arrowhead reaches. Not the white letters on a magnet. */
function struck({ labels, lines, heads }: Picture): string[] {
  const all = [...lines.filter((l) => l.colour !== "#fff").map((l) => l.at), ...heads.flatMap((h) => h.map((p, i): Stretch => [...p, ...h[(i + 1) % 3]]))];
  return labels.filter((l) => l.colour !== "#fff" && all.some((s) => near(s, l, 3.5))).map((l) => l.words);
}

const words = (p: Picture) => p.labels.map((l) => l.words).sort();
/** How far the highest label is from the picture's upper edge. */
const highest = (p: Picture) => Math.min(...p.labels.map((l) => edges(l).top));
const sorted = (list: string[]) => [...list].sort();
const has = (p: Picture, [x1, y1, x2, y2]: Stretch) =>
  p.lines.some(({ at: [a, b, c, d] }) => Math.hypot(a - x1, b - y1) + Math.hypot(c - x2, d - y2) < 1 || Math.hypot(a - x2, b - y2) + Math.hypot(c - x1, d - y1) < 1);

describe("on a phone, what is drawn", () => {
  const SEEN: Look = { screen: true, question: false, small: true };
  const HIDDEN: Look = { screen: true, question: true, small: true };
  const half = (PUSH_COIL.length * SMALL_PUSH.scale) / 2;
  const [left, right] = [SMALL_PUSH.cx - half, SMALL_PUSH.cx + half];
  const galvo = { x: SMALL_PUSH.cx, y: 300, r: 50 };
  const scene = (x: number, v: number, emf: number, turns = 200) => ({ x, v, pole: "N" as const, strength: "standard", turns, emf, fullScale: 0.15, needle: emf / 0.15, charge: 0.3 });
  const push = (s: Parameters<typeof drawPush>[1], look = SEEN) => pictured((ctx) => drawPush(ctx, s, look));

  it("the magnet and coil: every label there, question mode's hidden, and no line or arrowhead on one", () => {
    const shown = ["N", "S", "G", "medium magnet", "coil: 200 turns", "centre-zero galvanometer", "conventional current", "−30 mV", "in", "N", "S", "induced poles"];
    expect(words(push(scene(-0.1, 0.5, -0.03)))).toEqual(sorted(shown));
    expect(words(push(scene(-0.1, 0.5, -0.03), HIDDEN))).toEqual(sorted(["N", "S", "G", "medium magnet", "coil: 200 turns", "centre-zero galvanometer", "in"]));
    for (const turns of PUSH_TURNS)
      for (let cm = -30; cm <= 0; cm += 1)
        for (const [v, emf] of [[0, 0], [2, -1.999], [-2, 1.999]]) expect({ turns, cm, struck: struck(push(scene(cm / 100, v, emf, turns))) }).toEqual({ turns, cm, struck: [] });
  });

  it("the leads run unbroken from the coil's ends to the galvanometer", () => {
    const p = push(scene(-0.1, 0, 0));
    const bottom = SMALL_PUSH.cy + SMALL_PUSH.radius;
    for (const [lead, side] of [[left, -1], [right, 1]]) {
      const route: Point[] = [[lead, bottom], [lead, galvo.y - galvo.r - 10], [galvo.x + side * (galvo.r + 10), galvo.y - galvo.r - 10], [galvo.x + side * (galvo.r + 10), galvo.y], [galvo.x + side * galvo.r, galvo.y]];
      route.slice(1).forEach((q, i) => expect(has(p, [...route[i], ...q]), `${side} stretch ${i}`).toBe(true));
    }
  });

  it("the galvanometer's eleven marks fan evenly to 60° either way, and a full-scale needle lies along the last", () => {
    const pivot: Point = [galvo.x, galvo.y + galvo.r * 0.45];
    const from = (p: Picture, colour: string) => p.lines.filter((l) => l.colour === colour && Math.hypot(l.at[2] - pivot[0], l.at[3] - pivot[1]) <= galvo.r * 1.05 + 0.1 && l.at[3] < galvo.y && Math.abs(l.at[0] - galvo.x) < galvo.r);
    const angle = ([, , x, y]: Stretch) => (Math.atan2(x - pivot[0], pivot[1] - y) * 180) / Math.PI;
    for (const needle of [-1, 0, 1]) {
      const p = push({ ...scene(-0.1, 0, 0), needle });
      const marks = from(p, "#000").map((l) => angle(l.at)).filter((a) => Math.abs(a) <= 60.1);
      expect(marks.map((a) => Math.round(a))).toEqual([-60, -48, -36, -24, -12, 0, 12, 24, 36, 48, 60]);
      const red = p.lines.filter((l) => l.colour === "#c62828" && Math.hypot(l.at[0] - pivot[0], l.at[1] - pivot[1]) < 0.1);
      expect(red.map((l) => Math.round(angle(l.at)))).toEqual([needle * 60]);
    }
  });

  it("the motion arrow keeps its head over the magnet, and a current arrow's head always shows", () => {
    for (let cm = -30; cm <= 0; cm += 1)
      for (const v of [-2, 0.05, 2]) {
        const head = push(scene(cm / 100, v, 0)).heads.filter((h) => h[0][1] === 32);
        expect(head.length, `${cm} cm`).toBe(1);
        expect(Math.sign(head[0][0][0] - head[0][1][0])).toBe(Math.sign(v));
        expect(Math.abs(head[0][0][0] - pushMagnetX(cm / 100, true))).toBeLessThan(75);
      }
    for (const turns of PUSH_TURNS)
      for (let i = 0; i < 100; i++)
        for (const emf of [-1, 1]) {
          const p = push({ ...scene(-0.05, 0, emf, turns), charge: i / 100 });
          const clear = p.heads.filter((h) => p.dots.every((d) => Math.hypot(h[0][0] - d.x, h[0][1] - d.y) >= d.r));
          expect(clear.length, `${turns} turns, ${i}`).toBeGreaterThan(0);
        }
  });

  it("the drop: every label there, no line on one, and the height's arrowheads at the magnet and the coil", () => {
    for (const turns of DROP_TURNS)
      for (const height of [0, 0.005, 0.02, 0.1, 0.3]) {
        const drop = (look: Look) => pictured((ctx) => drawDrop(ctx, { turns, height, z: dropZ({ height }, 0), emf: -12.34 }, look));
        const p = drop(SEEN);
        const where = height ? `${String(height * 100).replace(".", ",")} cm` : "just above the coil";
        const always = ["N", "S", "voltage", "sensor", `${turns} turns`, where, "N-pole down"];
        expect(words(p)).toEqual(sorted([...always, "−12,34 V"]));
        expect(words(drop(HIDDEN))).toEqual(sorted(always));
        expect({ turns, height, struck: struck(p) }).toEqual({ turns, height, struck: [] });
        if (height) {
          // The magnet's lower end is its black outline's lowest corner; the coil's top, its highest loop's middle.
          const tips = p.heads.map((h) => h[0][1]).sort((a, b) => a - b);
          const loops = p.lines.filter((l) => l.colour === "#b87333" || l.colour === "#d7a878");
          const outline = p.lines.filter((l) => l.colour === "#000" && Math.abs(l.at[0] - l.at[2]) < 0.01 && Math.abs(l.at[0] - 200) < 40);
          expect(tips.length).toBe(2);
          expect(tips[0]).toBeCloseTo(Math.max(...outline.map((l) => Math.max(l.at[1], l.at[3]))), 1);
          const across = (Math.max(...loops.map((l) => l.at[0])) - 200) * 0.22;
          expect(tips[1]).toBeCloseTo(Math.min(...loops.map((l) => l.at[1])) + across, 0);
        } else expect(p.heads).toEqual([]);
      }
  });

  it("the ring: every label there, no line or arrowhead on one, and both circuits closed", () => {
    for (const supply of ["dc", "ac"] as const)
      for (const closed of [false, true])
        for (const [current, emf] of [[-2, -12.34], [0, -12.34], [2, -12.34], [2, 0], [0, 0]]) {
          const ring = (look: Look) => pictured((ctx) => drawRing(ctx, { supply, closed, current, maxCurrent: 2, emf, fullScale: 3, needle: emf ? -1 : 0 }, look));
          const p = ring(SEEN);
          const always = ["G", "soft-iron ring", "primary coil", "secondary coil", `${supply.toUpperCase()} supply`, ...(supply === "dc" ? [closed ? "switch closed" : "switch open (tap it)"] : [])];
          const amps = `I = ${current < 0 ? "−2,00" : current ? "2,00" : "0,00"} A`;
          const flux = supply === "ac" || emf ? ["changing flux"] : current ? ["steady flux"] : [];
          expect(words(p)).toEqual(sorted([...always, amps, emf ? "−12,34 V" : "0,00 V", ...flux]));
          expect(words(ring(HIDDEN))).toEqual(sorted(always));
          expect(struck(p)).toEqual([]);
          expect(p.heads.length).toBe(current ? 6 : 0);
          const b = 218;
          const primary: Point[] = [[84, 70], [18, 70], [18, 400], [290, 400], [290, 340], [170, 340]];
          const rest: Point[] = [[90, 340], [56, 340], [56, b], [84, b]];
          const secondary: Point[][] = [[[358, 70], [414, 70], [414, 106]], [[358, b], [414, b], [414, 182]]];
          for (const route of [primary, rest, ...secondary]) route.slice(1).forEach((q, i) => expect(has(p, [...route[i], ...q]), `${supply} ${route[i]} to ${q}`).toBe(true));
          // The supply sits on the bottom wire, its long plate towards the primary's upper lead.
          if (supply === "dc") {
            expect(has(p, [149, 400 - 16, 149, 400 + 16])).toBe(true);
            expect(has(p, [159, 400 - 8, 159, 400 + 8])).toBe(true);
          } else {
            // The AC supply: its circle on the bottom wire, and in it one wave, up and then down.
            expect(p.dots.filter((d) => d.r === 18)).toEqual([{ x: 154, y: 400, r: 18 }]);
            const wave = Array.from({ length: 21 }, (_, i): Point => [144 + i, 400 - 6 * Math.sin((i / 20) * 2 * Math.PI)]);
            wave.slice(1).forEach((q, i) => expect(has(p, [...wave[i], ...q]), `wave stretch ${i}`).toBe(true));
          }
        }
  });

  /** The numbers along both axes stand at even steps, the zero on its axis; returns where a value is. */
  function scales(p: Picture, numbers: { x: string[]; y: string[] }, under: number, above = 0) {
    const value = (s: string) => Number(s.replace("−", "-").replace(",", "."));
    const xs = p.labels.filter((l) => numbers.x.includes(l.words) && middle(l)[1] > under && middle(l)[1] < under + 25);
    const ys = p.labels.filter((l) => numbers.y.includes(l.words) && edges(l).right < 56 && middle(l)[1] > above && middle(l)[1] < under + 2);
    expect([xs.map((l) => l.words), ys.map((l) => l.words)]).toEqual([numbers.x, numbers.y]);
    const fit = (list: Label[], way: 0 | 1) => {
      const [first, last] = [list[0], list[list.length - 1]];
      const at = (v: number) => middle(first)[way] + ((v - value(first.words)) / (value(last.words) - value(first.words))) * (middle(last)[way] - middle(first)[way]);
      for (const l of list) expect(middle(l)[way], l.words).toBeCloseTo(at(value(l.words)), 0);
      return at;
    };
    const [X, Y] = [fit(xs, 0), fit(ys, 1)];
    expect(has(p, [X(0), Y(0), SMALL_GRAPH_W - 16, Y(0)]), "the axis at zero").toBe(true);
    return { X, Y };
  }
  const steps = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => String(Math.round((from + i * step) * 100) / 100).replace("-", "−").replace(".", ","));

  it("the live graphs: every number at its place, both axes' names and arrowheads, nothing on a label", () => {
    const five = steps(0, 5, 1);
    const one = pictured((ctx) => drawLiveTrace(ctx, [[0, 0], [1, -0.1]], 1, 0.15, SEEN, { unit: "mV" }));
    expect(words(one)).toEqual(sorted([...five, ...steps(-200, 200, 100), "emf (mV)", "t (s)"]));
    scales(one, { x: five, y: steps(-200, 200, 100) }, 204);
    expect(highest(one)).toBeGreaterThan(6);
    expect(one.heads.length).toBe(2);
    expect(struck(one)).toEqual([]);
    const two = pictured((ctx) => {
      drawLiveTrace(ctx, [[0, 0]], 1, 2.5, SEEN, { unit: "V", label: "I in the primary (A)", top: SMALL_RING_TRACES.tops[0], height: SMALL_RING_TRACES.height });
      drawLiveTrace(ctx, [[0, 0]], 1, 3, SEEN, { unit: "V", label: "emf in the secondary (V)", top: SMALL_RING_TRACES.tops[1], height: SMALL_RING_TRACES.height });
    });
    const axis = [...five, ...steps(-3, 3, 1), "t (s)"];
    expect(words(two)).toEqual(sorted([...axis, "I in the primary (A)", ...axis, "emf in the secondary (V)"]));
    expect(two.heads.length).toBe(4);
    scales(two, { x: five, y: steps(-3, 3, 1) }, 190, 20);
    scales(two, { x: five, y: steps(-3, 3, 1) }, 418, 256);
    expect(highest(two)).toBeGreaterThan(6);
    expect(struck(two)).toEqual([]);
  });

  it("the drop's graph: its numbers in place, each peak's dot on its value, both peaks named with a dot", () => {
    for (const [height, x, y] of [
      [0.005, steps(0, 0.2, 0.05), steps(-0.3, 0.3, 0.1)],
      [0.3, steps(0, 0.35, 0.05), steps(-0.8, 0.8, 0.2)],
    ] as const) {
      const run = dropRun({ turns: 200, moment: MAGNETS[0].moment, height });
      const span = { time: run.end, emf: Math.abs(run.second.emf) * 1.15 };
      const p = pictured((ctx) => drawDropGraph(ctx, run, run.end, null, SEEN, span));
      const names = [`first peak: ${volts(run.first.emf)}`, `second peak: ${volts(run.second.emf)}`];
      expect(words(p)).toEqual(sorted([...x, ...y, "emf (V)", "t (s)", ...names]));
      const at = scales(p, { x, y }, 306);
      expect(highest(p)).toBeGreaterThan(6);
      for (const [i, peak] of [run.first, run.second].entries()) {
        const key = p.labels.find((l) => l.words === names[i])!;
        const [mine, ofKey] = [p.dots.filter((d) => Math.abs(d.x - at.X(peak.t)) < 1 && Math.abs(d.y - at.Y(peak.emf)) < 1), p.dots.filter((d) => Math.abs(d.y - middle(key)[1]) < 1 && edges(key).left - d.x > 4 && edges(key).left - d.x < 14)];
        expect([mine.length, ofKey.length], names[i]).toEqual([1, 1]);
      }
      expect(struck(p)).toEqual([]);
      expect(p.heads.length).toBe(2);
    }
  });

  it("the results graph: a cross at each coil's average, the gradient written, nothing on a label", () => {
    const trials = DROP_TURNS.map((turns) => ({ turns, peak: turns / 500, magnetId: MAGNETS[0].id, height: 0.005 }));
    const p = pictured((ctx) => drawResults(ctx, trials, SEEN));
    const x = steps(0, 900, 100);
    const y = steps(0, 2, 0.5);
    expect(words(p)).toEqual(sorted([...x, ...y, "average peak emf (V)", "N", "gradient = 2,00 × 10⁻³ V per turn"]));
    const at = scales(p, { x, y }, 276);
    expect(highest(p)).toBeGreaterThan(6);
    for (const t of trials) {
      const [X, Y] = [at.X(t.turns), at.Y(t.peak)];
      expect(has(p, [X - 6, Y - 6, X + 6, Y + 6]) && has(p, [X - 6, Y + 6, X + 6, Y - 6]), `${t.turns}`).toBe(true);
    }
    expect(struck(p)).toEqual([]);
    // After an unfair test: the crosses, but no line and no gradient.
    const unfair = pictured((ctx) => drawResults(ctx, trials.map((t, i) => (i ? t : { ...t, height: 0.1 })), SEEN));
    expect(words(unfair)).toEqual(sorted([...x, ...y, "average peak emf (V)", "N"]));
  });
});

it("on a laptop the galvanometer's G stands under the needle's pivot, where the needle never passes", () => {
  for (const needle of [-1, -0.5, 0, 0.5, 1]) {
    const p = pictured((ctx) => drawPush(ctx, { x: -0.1, v: 0, pole: "N", strength: "standard", turns: 200, emf: 0, fullScale: 0.15, needle, charge: 0.3 }, { screen: true, question: false }));
    expect(words(p)).toContain("G");
    expect({ needle, struck: struck(p).filter((w) => w === "G" || w.endsWith(" G")) }).toEqual({ needle, struck: [] });
  }
});
