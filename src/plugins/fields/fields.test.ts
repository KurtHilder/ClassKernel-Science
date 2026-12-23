import { describe, expect, it } from "vitest";
import {
  BOARD_H,
  BOARD_W,
  G,
  GridSetup,
  K,
  PLANETS,
  PlanetSetup,
  contributions,
  fieldLines,
  gAt,
  gFor,
  heightFor,
  isFree,
  isZero,
  planetById,
  preset,
  sceneOf,
  snap,
  strengthAt,
  sum,
} from "./fields";

const grid = (id: Parameters<typeof preset>[0]) => preset(id) as GridSetup;
const close = (a: number, b: number, rel = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.abs(b) + 1e-30);

describe("vector addition on a line and at right angles", () => {
  it("the net field midway between unlike charges: both to the right, added", () => {
    const scene = sceneOf(grid("unlike"));
    const cs = contributions(scene);
    // E = kQ/r² = (9,0 × 10⁹)(2 × 10⁻⁶)/(0,15)² = 8,00 × 10⁵ N·C⁻¹ each.
    cs.forEach((c) => close(c.magnitude, (K * 2e-6) / 0.15 ** 2));
    expect(cs[0].towards).toBe(false); // away from the positive charge
    expect(cs[1].towards).toBe(true); // towards the negative one
    const net = sum(cs);
    close(net.x, 1.6e6);
    expect(Math.abs(net.y)).toBeLessThan(1e-6);
  });

  it("the net force on the middle charge of three in a line", () => {
    const scene = sceneOf(grid("line"));
    const [f1, f3] = contributions(scene);
    // F = kQq/r²: 0,288 N towards Q₁ (left) and 0,432 N towards Q₃ (right).
    close(f1.magnitude, (K * 2e-6 * 1e-6) / 0.25 ** 2);
    close(f1.magnitude, 0.288, 1e-12);
    close(f3.magnitude, 0.432, 1e-12);
    expect(f1.vector.x).toBeLessThan(0);
    expect(f3.vector.x).toBeGreaterThan(0);
    close(sum([f1, f3]).x, 0.144, 1e-12);
  });

  it("the net force on the charge at the right angle: components, magnitude and angle", () => {
    const scene = sceneOf(grid("right"));
    const [f1, f3] = contributions(scene);
    // Q₁ (+3 μC) 0,3 m to the left repels: 0,6 N to the right. Q₃ (−4 μC) 0,2 m above attracts: 1,8 N up.
    close(f1.vector.x, 0.6, 1e-12);
    expect(Math.abs(f1.vector.y)).toBeLessThan(1e-12);
    close(f3.vector.y, 1.8, 1e-12);
    expect(Math.abs(f3.vector.x)).toBeLessThan(1e-12);
    const net = sum([f1, f3]);
    close(Math.hypot(net.x, net.y), Math.sqrt(0.6 ** 2 + 1.8 ** 2), 1e-12);
    close((Math.atan2(net.y, net.x) * 180) / Math.PI, (Math.atan(3) * 180) / Math.PI, 1e-12);
  });

  it("the field above two like charges points straight up: the sideways parts cancel", () => {
    const scene = sceneOf(grid("like"));
    const net = sum(contributions(scene));
    expect(Math.abs(net.x)).toBeLessThan(1e-6 * Math.abs(net.y));
    expect(net.y).toBeGreaterThan(0);
  });

  it("midway between equal like charges is a neutral point", () => {
    const s = grid("like");
    const scene = sceneOf({ ...s, p: { x: 8, y: 6.5 } });
    const cs = contributions(scene);
    expect(isZero(sum(cs), cs)).toBe(true);
  });

  it("gravity always attracts: two masses, and the Earth and the Moon", () => {
    const [f] = contributions(sceneOf(grid("pair")));
    // F = Gm₁m₂/r² = (6,7 × 10⁻¹¹)(5)(10)/(0,3)² = 3,72 × 10⁻⁸ N, towards m₁ (left).
    close(f.magnitude, (G * 5 * 10) / 0.3 ** 2);
    expect(f.magnitude * 1e8).toBeCloseTo(3.72, 2);
    expect(f.towards).toBe(true);
    expect(f.vector.x).toBeLessThan(0);
    const [moon] = contributions(sceneOf(grid("earth-moon")));
    close(moon.r, 3.84e8, 1e-9);
    close(moon.magnitude, (G * 5.98e24 * 7.35e22) / 3.84e8 ** 2);
    expect(moon.magnitude).toBeGreaterThan(1.9e20);
    expect(moon.magnitude).toBeLessThan(2.1e20);
  });

  it("the gravitational field at P points towards the masses", () => {
    const s = grid("pair");
    const cs = contributions(sceneOf({ ...s, target: "P" }));
    cs.forEach((c) => {
      expect(c.towards).toBe(true);
      close(c.magnitude, (G * s.bodies[c.source].amount) / c.r ** 2);
    });
  });
});

describe("the inverse-square law", () => {
  it("double the distance, a quarter of the force", () => {
    const scene = sceneOf(grid("pair"));
    close(strengthAt(scene, 0, 0.6), strengthAt(scene, 0, 0.3) / 4);
    close(strengthAt(scene, 0, 0.3), contributions(scene)[0].magnitude);
  });
});

describe("g on the planets", () => {
  it("the Earth's g from the IEB data sheet's G and the usual M and R is 9,84 m·s⁻²", () => {
    const earth = planetById("earth");
    // (6,7 × 10⁻¹¹)(5,98 × 10²⁴)/(6,38 × 10⁶)²
    expect(G).toBe(6.7e-11);
    expect(gAt(earth, earth.radius)).toBeCloseTo(9.84, 2);
  });

  it("on the Earth's surface g is the data sheet's 9,8; above it and on the others it is GM/r²", () => {
    const earth = planetById("earth");
    expect(gFor(earth, 0)).toBe(9.8);
    expect(gFor(earth, earth.radius)).toBe(gAt(earth, 2 * earth.radius));
    expect(gFor(earth, earth.radius)).toBeCloseTo(2.46, 2);
    for (const p of PLANETS) if (p.id !== "earth") expect(gFor(p, 0)).toBe(gAt(p, p.radius));
  });

  it("each planet's g is close to NASA's (the giants spin, and are measured at the equator)", () => {
    const nasa: Record<string, number> = { mercury: 3.7, venus: 8.9, earth: 9.8, moon: 1.6, mars: 3.7, jupiter: 24.8, saturn: 10.4, uranus: 8.9, neptune: 11.1 };
    for (const p of PLANETS) expect(Math.abs(gAt(p, p.radius) - nasa[p.id]) / nasa[p.id]).toBeLessThan(0.03);
  });

  it("an object one radius above the surface: twice as far from the centre, a quarter of g", () => {
    const s = preset("planet") as PlanetSetup;
    const earth = planetById("earth");
    const scene = sceneOf({ ...s, height: earth.radius });
    const [w] = contributions(scene);
    close(w.r, 2 * earth.radius, 1e-12);
    close(w.magnitude, (60 * gAt(earth, earth.radius)) / 4);
    expect(w.vector.y).toBeLessThan(0); // down, towards the centre
  });

  it("dragging the object sets its height in steps of R/8, from the surface up to 3R", () => {
    const s = preset("planet") as PlanetSetup;
    const R = planetById("earth").radius;
    expect(heightFor(s, 7.5)).toBe(0);
    expect(heightFor(s, 9)).toBe(0);
    expect(heightFor(s, 5.5)).toBeCloseTo(R, 6);
    expect(heightFor(s, -3)).toBeCloseTo(3 * R, 6);
    // Steps of R/2: a little above R/2 snaps to R/2.
    expect(heightFor(s, 6.4)).toBeCloseTo(R / 2, 6);
  });
});

describe("field lines", () => {
  const near = (v: { x: number; y: number }, b: { x: number; y: number }, d = 0.35) => Math.hypot(v.x - b.x, v.y - b.y) <= d;
  const offBoard = (v: { x: number; y: number }) => v.x < 0 || v.x > BOARD_W || v.y < 0 || v.y > BOARD_H;

  it("run from the positive charge to the negative one, or off the board", () => {
    const s = grid("unlike");
    const lines = fieldLines("electric", s.bodies);
    expect(lines.length).toBeGreaterThanOrEqual(16);
    for (const l of lines) {
      const end = l.points[l.points.length - 1];
      const start = l.points[0];
      expect(near(start, s.bodies[0]) || offBoard(start), "starts on + or off the board").toBe(true);
      expect(near(end, s.bodies[1]) || offBoard(end), "ends on − or off the board").toBe(true);
      expect(l.arrows.length).toBeGreaterThan(0);
    }
  });

  it("from like charges, never end on a charge: they leave the board or stop at the neutral point", () => {
    const s = grid("like");
    for (const l of fieldLines("electric", s.bodies)) {
      const end = l.points[l.points.length - 1];
      expect(s.bodies.some((b) => near(end, b, 0.25))).toBe(false);
    }
  });

  it("twice the charge, twice the lines", () => {
    const lines = fieldLines("electric", [{ x: 4, y: 5, amount: 2e-6 }, { x: 12, y: 5, amount: 1e-6 }]);
    const fromEach = [0, 1].map((i) => lines.filter((l) => near(l.points[0], [{ x: 4, y: 5 }, { x: 12, y: 5 }][i])).length);
    expect(fromEach).toEqual([16, 8]);
  });

  it("for masses, come in from off the board and end on a mass, with arrows pointing in", () => {
    const s = grid("pair");
    const lines = fieldLines("gravity", s.bodies);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      const end = l.points[l.points.length - 1];
      const at = s.bodies.find((b) => near(end, b));
      expect(at, "ends on a mass").toBeTruthy();
      // The arrow nearest the mass points towards it.
      const a = l.arrows[l.arrows.length - 1];
      if (!a) continue;
      const towards = Math.atan2(at!.y - a.y, at!.x - a.x);
      expect(Math.cos(a.angle - towards)).toBeGreaterThan(0.7);
    }
  });
});

describe("moving things on the board", () => {
  it("snaps to half a square, inside the board", () => {
    expect(snap({ x: 3.3, y: 4.8 })).toEqual({ x: 3.5, y: 5 });
    expect(snap({ x: -2, y: 40 })).toEqual({ x: 0.5, y: BOARD_H - 0.5 });
  });

  it("won't put two things on the same spot", () => {
    const s = grid("unlike");
    expect(isFree(s, { x: 5, y: 5 }, 1)).toBe(false);
    expect(isFree(s, { x: 8, y: 5 }, 1)).toBe(false); // P is there
    expect(isFree(s, { x: 9, y: 5 }, 1)).toBe(true);
  });
});
