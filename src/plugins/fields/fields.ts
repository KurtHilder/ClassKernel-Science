// Electric and gravitational fields on one board: point charges or masses on a
// grid of squares, the net field at a point P or the net force on one of them
// by vector addition, and the field lines. Coulomb's law and Newton's law of
// universal gravitation have the same inverse-square form, so one engine does
// both. Pure: no drawing, so it can be tested in Node.

export type Tab = "electric" | "gravity";

/** The data sheet's constants. */
export const K = 9.0e9;
export const G = 6.7e-11;

/** The board, in squares. */
export const BOARD_W = 16;
export const BOARD_H = 10;

export type ChargeUnit = "μC" | "nC";
export const CHARGE_UNITS: Record<ChargeUnit, number> = { μC: 1e-6, nC: 1e-9 };

export interface Vec {
  x: number;
  y: number;
}

/** A point charge (C) or a point mass (kg) on the board, at (x, y) in squares, y down the board. */
export interface Body {
  x: number;
  y: number;
  amount: number;
  /** Its own name ("Earth"), in place of Q₁ or m₁. */
  name?: string;
  /** Drawn to scale, in squares (a planet); otherwise a dot. */
  radius?: number;
}

/** Charges or masses placed on the grid. */
export interface GridSetup {
  kind: "grid";
  tab: Tab;
  preset: PresetId;
  /** Metres per square. */
  square: number;
  /** How charges are written. */
  chargeUnit: ChargeUnit;
  /** How masses are written: 1 for kg, 1e24 for × 10²⁴ kg. */
  massUnit: number;
  bodies: Body[];
  /** The point P, in squares. */
  p: Vec;
  /** What is worked out: the field at P, or the force on one of the bodies (its index). */
  target: "P" | number;
}

/** A planet with an object on it or above it. */
export interface PlanetSetup {
  kind: "planet";
  tab: "gravity";
  preset: "planet";
  planet: PlanetId;
  /** The object's mass, kg. */
  mass: number;
  /** Its height above the surface, m. */
  height: number;
}

export type Setup = GridSetup | PlanetSetup;

// ---------- the planets ----------

export type PlanetId = "mercury" | "venus" | "earth" | "moon" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune";

export interface Planet {
  id: PlanetId;
  name: string;
  /** kg */
  mass: number;
  /** m: the mean radius for the rocky ones, to the cloud tops (1 bar) at the equator for the giants. */
  radius: number;
  colour: string;
}

/** The Earth's are the usual values (they aren't on the IEB's data sheet); the rest from NASA's planetary fact sheet. */
export const PLANETS: Planet[] = [
  { id: "mercury", name: "Mercury", mass: 0.33e24, radius: 2.44e6, colour: "#9e9e9e" },
  { id: "venus", name: "Venus", mass: 4.87e24, radius: 6.05e6, colour: "#e0b060" },
  { id: "earth", name: "Earth", mass: 5.98e24, radius: 6.38e6, colour: "#3f7fbf" },
  { id: "moon", name: "the Moon", mass: 0.0735e24, radius: 1.74e6, colour: "#bdbdbd" },
  { id: "mars", name: "Mars", mass: 0.642e24, radius: 3.40e6, colour: "#c1440e" },
  { id: "jupiter", name: "Jupiter", mass: 1898e24, radius: 71.5e6, colour: "#c99e6b" },
  { id: "saturn", name: "Saturn", mass: 568e24, radius: 60.3e6, colour: "#e3c88a" },
  { id: "uranus", name: "Uranus", mass: 86.8e24, radius: 25.6e6, colour: "#7fd0d8" },
  { id: "neptune", name: "Neptune", mass: 102e24, radius: 24.8e6, colour: "#4065d8" },
];

export const planetById = (id: PlanetId): Planet => PLANETS.find((p) => p.id === id) ?? PLANETS[2];

/** On the board, the planet is 2 squares in radius, its centre below the middle of the board: up to 3R above its surface fits. */
export const PLANET_RADIUS = 2;
export const PLANET_CENTRE: Vec = { x: BOARD_W / 2, y: 9.5 };
export const MAX_HEIGHT_R = 3;

/** g = GM/r² at a distance r from the planet's centre, m·s⁻². */
export function gAt(planet: Planet, r: number): number {
  return (G * planet.mass) / (r * r);
}

/** g on the Earth's surface, as the data sheet gives it. Its rounded G, with M and R, gives 9,84. */
export const G_EARTH = 9.8;

/** Whether g at this height is the data sheet's own value: on the Earth's surface. */
export const isGiven = (planet: Planet, height: number): boolean => planet.id === "earth" && height === 0;

/** g for an object at this height: the data sheet's 9,8 on the Earth's surface, GM/r² anywhere else. */
export function gFor(planet: Planet, height: number): number {
  return isGiven(planet, height) ? G_EARTH : gAt(planet, planet.radius + height);
}

// ---------- the set-ups ----------

export type PresetId = "one" | "unlike" | "like" | "line" | "right" | "pair" | "line-masses" | "right-masses" | "earth-moon" | "planet";

export interface Preset {
  id: PresetId;
  tab: Tab;
  name: string;
}

export const PRESETS: Preset[] = [
  { id: "one", tab: "electric", name: "One charge" },
  { id: "unlike", tab: "electric", name: "Two unlike charges" },
  { id: "like", tab: "electric", name: "Two like charges" },
  { id: "line", tab: "electric", name: "Three charges in a line" },
  { id: "right", tab: "electric", name: "Three charges at right angles" },
  { id: "pair", tab: "gravity", name: "Two masses" },
  { id: "line-masses", tab: "gravity", name: "Three masses in a line" },
  { id: "right-masses", tab: "gravity", name: "Three masses at right angles" },
  { id: "earth-moon", tab: "gravity", name: "The Earth and the Moon" },
  { id: "planet", tab: "gravity", name: "On a planet" },
];

const μC = 1e-6;
const CM5 = 0.05;

/** A set-up as it starts. */
export function preset(id: PresetId): Setup {
  const grid = (tab: Tab, bodies: Body[], p: Vec, target: "P" | number, square = CM5, massUnit = 1): GridSetup => ({
    kind: "grid",
    tab,
    preset: id,
    square,
    chargeUnit: "μC",
    massUnit,
    bodies,
    p,
    target,
  });
  switch (id) {
    case "one":
      return grid("electric", [{ x: 6, y: 5, amount: 2 * μC }], { x: 10, y: 5 }, "P");
    case "unlike":
      return grid("electric", [{ x: 5, y: 5, amount: 2 * μC }, { x: 11, y: 5, amount: -2 * μC }], { x: 8, y: 5 }, "P");
    case "like":
      // P above the middle, with room above it for the vectors.
      return grid("electric", [{ x: 5, y: 6.5, amount: 2 * μC }, { x: 11, y: 6.5, amount: 2 * μC }], { x: 8, y: 3.5 }, "P");
    case "line":
      return grid("electric", [{ x: 3, y: 5, amount: 2 * μC }, { x: 8, y: 5, amount: -1 * μC }, { x: 13, y: 5, amount: 3 * μC }], { x: 8, y: 2 }, 1);
    case "right":
      return grid("electric", [{ x: 4, y: 7, amount: 3 * μC }, { x: 10, y: 7, amount: 2 * μC }, { x: 10, y: 3, amount: -4 * μC }], { x: 6, y: 3 }, 1);
    case "pair":
      return grid("gravity", [{ x: 5, y: 5, amount: 5 }, { x: 11, y: 5, amount: 10 }], { x: 8, y: 2 }, 1);
    case "line-masses":
      return grid("gravity", [{ x: 3, y: 5, amount: 4 }, { x: 8, y: 5, amount: 2 }, { x: 13, y: 5, amount: 6 }], { x: 8, y: 2 }, 1);
    case "right-masses":
      return grid("gravity", [{ x: 4, y: 7, amount: 5 }, { x: 10, y: 7, amount: 2 }, { x: 10, y: 3, amount: 8 }], { x: 6, y: 3 }, 1);
    case "earth-moon": {
      // 1 square = 5 × 10⁷ m: the Moon 3,84 × 10⁸ m from the Earth.
      const square = 5e7;
      return grid(
        "gravity",
        [
          { x: 3, y: 5, amount: 5.98e24, name: "Earth" },
          { x: 3 + 3.84e8 / square, y: 5, amount: 7.35e22, name: "Moon" },
        ],
        { x: 8, y: 2 },
        1,
        square,
        1e24,
      );
    }
    case "planet":
      return { kind: "planet", tab: "gravity", preset: "planet", planet: "earth", mass: 60, height: 0 };
  }
}

// ---------- the board as drawn ----------

/** What is on the board: the bodies (squares), P, what is worked out, and metres per square. */
export interface Scene {
  tab: Tab;
  bodies: Body[];
  p: Vec;
  target: "P" | number;
  square: number;
}

export function sceneOf(s: Setup): Scene {
  if (s.kind === "grid") return { tab: s.tab, bodies: s.bodies, p: s.p, target: s.target, square: s.square };
  const planet = planetById(s.planet);
  const square = planet.radius / PLANET_RADIUS;
  const objectY = PLANET_CENTRE.y - PLANET_RADIUS - s.height / square;
  return {
    tab: "gravity",
    bodies: [
      { ...PLANET_CENTRE, amount: planet.mass, name: planet.name, radius: PLANET_RADIUS },
      { x: PLANET_CENTRE.x, y: objectY, amount: s.mass, name: "the object" },
    ],
    p: { x: PLANET_CENTRE.x, y: objectY },
    target: 1,
    square,
  };
}

/** A body's name: its own, or Q₁, Q₂ … (charges) and m₁, m₂ … (masses), for the memo's Sub. */
export function bodyName(scene: Scene, i: number): string {
  return scene.bodies[i].name ?? `${scene.tab === "electric" ? "Q" : "m"}_${i + 1}`;
}

// ---------- the vectors ----------

export interface Contribution {
  /** The body it comes from. */
  source: number;
  /** From the source to the target, m, x to the right and y up. */
  dx: number;
  dy: number;
  r: number;
  /** N·C⁻¹, N·kg⁻¹ or N. */
  magnitude: number;
  /** x to the right, y up. */
  vector: Vec;
  /** Towards the source (attraction, or a field towards a negative charge or a mass); otherwise away from it. */
  towards: boolean;
}

/** Each other body's field at P, or force on the target body. */
export function contributions(scene: Scene): Contribution[] {
  const at = scene.target === "P" ? scene.p : scene.bodies[scene.target];
  const on = scene.target === "P" ? null : scene.bodies[scene.target];
  const out: Contribution[] = [];
  scene.bodies.forEach((b, i) => {
    if (i === scene.target) return;
    const dx = (at.x - b.x) * scene.square;
    const dy = -(at.y - b.y) * scene.square;
    const r = Math.hypot(dx, dy);
    if (r === 0) return;
    let signed: number; // + away from the source, − towards it
    if (scene.tab === "electric") signed = on ? (K * b.amount * on.amount) / (r * r) : (K * b.amount) / (r * r);
    else signed = on ? (-G * b.amount * on.amount) / (r * r) : (-G * b.amount) / (r * r);
    out.push({
      source: i,
      dx,
      dy,
      r,
      magnitude: Math.abs(signed),
      vector: { x: (signed * dx) / r, y: (signed * dy) / r },
      towards: signed < 0,
    });
  });
  return out;
}

export function sum(cs: Contribution[]): Vec {
  return cs.reduce((v, c) => ({ x: v.x + c.vector.x, y: v.y + c.vector.y }), { x: 0, y: 0 });
}

/** Too small to be anything but rounding: a neutral point. */
export function isZero(v: Vec, cs: Contribution[]): boolean {
  const biggest = Math.max(0, ...cs.map((c) => c.magnitude));
  return Math.hypot(v.x, v.y) <= 1e-9 * biggest;
}

// ---------- the field lines ----------

export interface FieldLine {
  /** In squares, in the direction of the field. */
  points: Vec[];
  /** Where its arrows go, and which way they point (radians, on the board: y down). */
  arrows: Array<{ x: number; y: number; angle: number }>;
}

/** The field's direction at a board point (any size: only its direction is used), y down. */
function rawField(tab: Tab, bodies: Body[], x: number, y: number): Vec {
  let fx = 0;
  let fy = 0;
  for (const b of bodies) {
    const dx = x - b.x;
    const dy = y - b.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1e-12) continue;
    const s = (tab === "electric" ? b.amount : -b.amount) / (d2 * Math.sqrt(d2));
    fx += s * dx;
    fy += s * dy;
  }
  return { x: fx, y: fy };
}

/** Lines per body: in proportion to its charge or mass, the biggest with `most`, none with fewer than 2. */
function lineCounts(bodies: Body[], most: number): number[] {
  const big = Math.max(...bodies.map((b) => Math.abs(b.amount)));
  return bodies.map((b) => (b.amount === 0 || big === 0 ? 0 : Math.max(2, Math.round((most * Math.abs(b.amount)) / big))));
}

export interface LineOptions {
  /** Lines from the biggest body. */
  most?: number;
  /** How far from a body a line starts and ends, squares. */
  near?: number;
  step?: number;
  /** Only these bodies' lines (the planet's, not the object's). */
  only?: number[];
}

/**
 * Field lines: from each positive charge to a negative one or off the board, and in from off the board to
 * each negative charge; for masses, in from off the board to each mass. Traced in squares with RK4.
 */
export function fieldLines(tab: Tab, bodies: Body[], opts: LineOptions = {}): FieldLine[] {
  const most = opts.most ?? 16;
  const step = opts.step ?? 0.04;
  const counts = lineCounts(bodies, most);
  const radius = (b: Body) => Math.max(opts.near ?? 0.3, (b.radius ?? 0) + 0.02);
  const scale = Math.max(...bodies.map((b) => Math.abs(b.amount))) || 1;
  const lines: FieldLine[] = [];

  const trace = (from: number, angle: number, sign: 1 | -1): { points: Vec[]; endsAt: number | null } => {
    const b = bodies[from];
    const r0 = radius(b);
    let x = b.x + Math.cos(angle) * r0;
    let y = b.y + Math.sin(angle) * r0;
    const points: Vec[] = [{ x: b.x + Math.cos(angle) * (b.radius ?? 0), y: b.y + Math.sin(angle) * (b.radius ?? 0) }, { x, y }];
    const dir = (px: number, py: number): Vec | null => {
      const f = rawField(tab, bodies, px, py);
      const m = Math.hypot(f.x, f.y);
      // Weaker than this, it is at a neutral point: the line stops.
      if (m < 1e-4 * (scale / 1)) return null;
      return { x: (sign * f.x) / m, y: (sign * f.y) / m };
    };
    let last: Vec | null = null;
    for (let n = 0; n < 2500; n++) {
      const k1 = dir(x, y);
      if (!k1) break;
      const k2 = dir(x + (step / 2) * k1.x, y + (step / 2) * k1.y);
      const k3 = k2 && dir(x + (step / 2) * k2.x, y + (step / 2) * k2.y);
      const k4 = k3 && dir(x + step * k3.x, y + step * k3.y);
      if (!k2 || !k3 || !k4) break;
      const vx = (k1.x + 2 * k2.x + 2 * k3.x + k4.x) / 6;
      const vy = (k1.y + 2 * k2.y + 2 * k3.y + k4.y) / 6;
      // Turned back on itself: it has reached a neutral point.
      if (last && last.x * vx + last.y * vy < -0.3) break;
      last = { x: vx, y: vy };
      x += step * vx;
      y += step * vy;
      points.push({ x, y });
      for (let j = 0; j < bodies.length; j++) {
        if (j === from) continue;
        if (Math.hypot(x - bodies[j].x, y - bodies[j].y) < radius(bodies[j])) {
          const e = bodies[j];
          const a = Math.atan2(y - e.y, x - e.x);
          points.push({ x: e.x + Math.cos(a) * (e.radius ?? 0), y: e.y + Math.sin(a) * (e.radius ?? 0) });
          return { points, endsAt: j };
        }
      }
      if (x < -0.5 || x > BOARD_W + 0.5 || y < -0.5 || y > BOARD_H + 0.5) break;
    }
    return { points, endsAt: null };
  };

  bodies.forEach((b, i) => {
    if (opts.only && !opts.only.includes(i)) return;
    const n = counts[i];
    for (let k = 0; k < n; k++) {
      const angle = (2 * Math.PI * k) / n;
      if (tab === "electric" && b.amount > 0) {
        const { points, endsAt } = trace(i, angle, 1);
        lines.push(withArrows(points, endsAt !== null));
      } else {
        // In towards a negative charge or a mass: traced outwards from it, then turned round.
        const { points, endsAt } = trace(i, angle, -1);
        // A line from a positive charge is drawn from that end already.
        if (tab === "electric" && endsAt !== null && bodies[endsAt].amount > 0) continue;
        lines.push(withArrows(points.reverse(), false, true));
      }
    }
  });
  return lines;
}

/** Arrows along a line: one in the middle of a line between two bodies; otherwise one near the body and then every few squares. */
function withArrows(points: Vec[], between: boolean, fromEnd = false): FieldLine {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = lengths[lengths.length - 1];
  const at: number[] = [];
  if (between) at.push(total / 2);
  else {
    // Measured from the body: the start of a line leaving it, the end of one coming in.
    for (let s = 1.3; s < total - 0.4; s += 3.5) at.push(fromEnd ? total - s : s);
  }
  const arrows = at.map((s) => {
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < s) i++;
    const a = points[i - 1];
    const b = points[i];
    const f = lengths[i] === lengths[i - 1] ? 0 : (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  return { points, arrows };
}

// ---------- moving things ----------

/** Snap to half a square, inside the board. */
export function snap(v: Vec): Vec {
  const s = (n: number, max: number) => Math.min(max - 0.5, Math.max(0.5, Math.round(n * 2) / 2));
  return { x: s(v.x, BOARD_W), y: s(v.y, BOARD_H) };
}

/** Is this spot free of the other bodies and P (at least half a square from each)? */
export function isFree(setup: GridSetup, v: Vec, moving: "P" | number): boolean {
  const others: Vec[] = setup.bodies.filter((_, i) => i !== moving);
  if (moving !== "P") others.push(setup.p);
  return others.every((o) => Math.hypot(o.x - v.x, o.y - v.y) >= 0.5);
}

/** The object's height for a board y (dragged), m: on the surface up to 3R, in steps of R/2, so r is a simple multiple of R. */
export function heightFor(setup: PlanetSetup, y: number): number {
  const planet = planetById(setup.planet);
  const square = planet.radius / PLANET_RADIUS;
  const h = (PLANET_CENTRE.y - PLANET_RADIUS - y) * square;
  const stepH = planet.radius / 2;
  return Math.min(MAX_HEIGHT_R * planet.radius, Math.max(0, Math.round(h / stepH) * stepH));
}

/** The inverse-square pair for the graphs: the target and one source, F = C/r² (or E, g). */
export function strengthAt(scene: Scene, source: number, r: number): number {
  const b = scene.bodies[source];
  const on = scene.target === "P" ? null : scene.bodies[scene.target];
  const c = scene.tab === "electric" ? K * Math.abs(b.amount) * (on ? Math.abs(on.amount) : 1) : G * b.amount * (on ? on.amount : 1);
  return c / (r * r);
}
