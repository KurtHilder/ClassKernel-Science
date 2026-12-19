// The particles in a box, for the States and Heating tabs. Each particle is
// solid, liquid or gas, and moves as that state's particles do:
//
// - solid: vibrating about its own place in a regular pattern, more as it warms;
// - liquid: close together at the bottom (held there by gravity), jostling and
//   sliding past each other;
// - gas: moving fast in straight lines until it hits a wall or another particle.
//
// On the Heating tab the model says how much is solid, liquid and gas; the
// picture follows it, a particle at a time: melting takes particles from the
// edges of the solid, freezing puts them back, boiling takes them from the top
// of the liquid (with bubbles rising through it) and condensing brings them
// back down. The picture never drives the model.

import { seededRandom } from "../shared/canvas";

export type Role = "solid" | "liquid" | "gas";

export interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  role: Role;
  /** Its place in the solid's pattern (index into sites), or −1. */
  site: number;
  /** Phases of its vibration. */
  px: number;
  py: number;
}

export interface Bubble {
  x: number;
  y: number;
  r: number;
}

export interface Box {
  /** The inside, in scene units, from its top left. */
  w: number;
  h: number;
  /** A particle's radius. */
  r: number;
  dots: Dot[];
  /** The solid's places, bottom row first. */
  sites: Array<{ x: number; y: number }>;
  /** The order sites melt in: the edges first, the middle last. */
  meltOrder: number[];
  /** Where the lid is: 0 at the top of the box, more as it is pushed down. */
  lid: number;
  /** Where the lid is going (Try to squash them). */
  lidTarget: number;
  bubbles: Bubble[];
  /** Temperature, K: it sets the speeds. */
  kelvin: number;
  /** Seconds the box has run, of screen time. */
  t: number;
  /** One particle's recent path (Trace one particle): [x, y], oldest first. */
  trail: Array<[number, number]>;
  rand: () => number;
  /** Is it boiling (bubbles)? */
  boiling: boolean;
}

/** Room temperature, K: the speeds below are for it. */
const ROOM = 298;
/** A gas particle's speed at room temperature, units·s⁻¹. */
const GAS_SPEED = 150;
/** A liquid particle's jostling speed at room temperature. */
const LIQUID_SPEED = 45;
/** Gravity on the liquid, units·s⁻². */
const GRAVITY = 700;
/** The longest step taken at once, s. */
const SUB = 1 / 240;
/** Keep the traced particle's path for this long, s. */
const TRAIL_S = 4;
/**
 * How much of its space a liquid fills: jumbled, with small gaps, rather than
 * crushed by gravity into a neat pattern that would look like a solid.
 */
const LIQUID_FILL = 0.66;

/** Where the top of the liquid should be: the room the solid and the liquid take up, spread across the box. */
function liquidLevel(box: Box): number {
  let area = 0;
  for (const d of box.dots) {
    if (d.role === "liquid") area += (Math.PI * box.r * box.r) / LIQUID_FILL;
    else if (d.role === "solid") area += 4 * box.r * box.r;
  }
  return box.h - area / box.w;
}

export function gasSpeed(kelvin: number): number {
  return GAS_SPEED * Math.sqrt(Math.max(kelvin, 20) / ROOM);
}

export function liquidSpeed(kelvin: number): number {
  return LIQUID_SPEED * Math.sqrt(Math.max(kelvin, 20) / ROOM);
}

/** How far a solid particle swings about its place: more as it warms. */
export function vibration(kelvin: number, r: number): number {
  return r * (0.06 + 0.16 * Math.sqrt(Math.max(kelvin, 20) / ROOM));
}

/** The solid's places: a block cols × rows on the floor, in the middle. */
function lattice(w: number, h: number, r: number, cols: number, rows: number): Array<{ x: number; y: number }> {
  const gap = 2 * r * 1.04;
  const left = (w - (cols - 1) * gap) / 2;
  const sites: Array<{ x: number; y: number }> = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) sites.push({ x: left + i * gap, y: h - r - j * gap });
  return sites;
}

/** The edges melt first: the outer places, then the top, the middle last. */
function meltingOrder(cols: number, rows: number): number[] {
  const score = (k: number) => {
    const i = k % cols;
    const j = Math.floor(k / cols);
    // How deep inside the block it is (0 on its sides and top), then higher first.
    const depth = Math.min(i, cols - 1 - i, rows - 1 - j);
    return depth * 1000 - j;
  };
  return Array.from({ length: cols * rows }, (_, k) => k).sort((a, b) => score(a) - score(b));
}

export interface BoxShape {
  w: number;
  h: number;
  r: number;
  cols: number;
  rows: number;
}

/** A box of particles, all in one state to begin with. */
export function createBox(shape: BoxShape, role: Role, kelvin: number, seed: number, count = shape.cols * shape.rows): Box {
  const rand = seededRandom(seed);
  const sites = lattice(shape.w, shape.h, shape.r, shape.cols, shape.rows);
  const box: Box = {
    w: shape.w,
    h: shape.h,
    r: shape.r,
    dots: [],
    sites,
    meltOrder: meltingOrder(shape.cols, shape.rows),
    lid: 0,
    lidTarget: 0,
    bubbles: [],
    kelvin,
    t: 0,
    trail: [],
    rand,
    boiling: false,
  };
  for (let k = 0; k < count; k++) {
    const site = sites[k % sites.length];
    const angle = rand() * Math.PI * 2;
    const dot: Dot = { x: site.x, y: site.y, vx: 0, vy: 0, role: "solid", site: k, px: rand() * Math.PI * 2, py: rand() * Math.PI * 2 };
    if (role === "liquid") {
      // Jumbled into the bottom of the box: settled by the steps below.
      dot.role = "liquid";
      dot.site = -1;
      dot.x = shape.r + rand() * (shape.w - 2 * shape.r);
      dot.y = shape.h - shape.r - rand() * shape.h * 0.45;
      dot.vx = Math.cos(angle) * liquidSpeed(kelvin);
      dot.vy = Math.sin(angle) * liquidSpeed(kelvin);
    } else if (role === "gas") {
      dot.role = "gas";
      dot.site = -1;
      dot.x = shape.r + rand() * (shape.w - 2 * shape.r);
      dot.y = shape.r + rand() * (shape.h - 2 * shape.r);
      dot.vx = Math.cos(angle) * gasSpeed(kelvin);
      dot.vy = Math.sin(angle) * gasSpeed(kelvin);
    }
    box.dots.push(dot);
  }
  if (role === "liquid") for (let i = 0; i < 480; i++) stepBox(box, SUB);
  return box;
}

export function count(box: Box, role: Role): number {
  return box.dots.reduce((n, d) => n + (d.role === role ? 1 : 0), 0);
}

/** The top of the liquid (the smallest y of a liquid particle), or the floor. */
export function liquidTop(box: Box): number {
  let top = box.h;
  for (const d of box.dots) if (d.role === "liquid") top = Math.min(top, d.y - box.r);
  return top;
}

/** The top of everything that isn't gas: where the lid stops when solid or liquid. */
function condensedTop(box: Box): number {
  let top = box.h;
  for (const d of box.dots) if (d.role !== "gas") top = Math.min(top, d.y - box.r);
  return top;
}

/** Change particles' states, one at a time, until the box holds this many of each. */
export function reconcile(box: Box, want: { solid: number; liquid: number; gas: number }): void {
  const r = box.r;
  for (let guard = 0; guard < box.dots.length * 3; guard++) {
    const solid = count(box, "solid");
    const gas = count(box, "gas");
    const liquid = box.dots.length - solid - gas;
    if (solid > want.solid) {
      // Melting: the solid particle whose place melts first leaves it.
      const taken = new Set(box.dots.filter((d) => d.role === "solid").map((d) => d.site));
      const site = box.meltOrder.find((k) => taken.has(k));
      const d = box.dots.find((x) => x.role === "solid" && x.site === site)!;
      const a = box.rand() * Math.PI * 2;
      d.role = "liquid";
      d.site = -1;
      d.vx = Math.cos(a) * liquidSpeed(box.kelvin);
      d.vy = Math.sin(a) * liquidSpeed(box.kelvin);
    } else if (gas > want.gas && liquid + gas > 0) {
      // Condensing: the lowest gas particle joins the liquid.
      let best: Dot | null = null;
      for (const d of box.dots) if (d.role === "gas" && (!best || d.y > best.y)) best = d;
      best!.role = "liquid";
    } else if (solid < want.solid) {
      // Freezing: the place that melted last fills first, with the liquid particle nearest it.
      const taken = new Set(box.dots.filter((d) => d.role === "solid").map((d) => d.site));
      const site = [...box.meltOrder].reverse().find((k) => !taken.has(k));
      if (site === undefined) break;
      const s = box.sites[site];
      let best: Dot | null = null;
      let bestD = Infinity;
      for (const d of box.dots) {
        if (d.role === "solid") continue;
        // A liquid particle if there is one; a gas particle only when no liquid is left.
        const dist = Math.hypot(d.x - s.x, d.y - s.y) + (d.role === "gas" ? 1e6 : 0);
        if (dist < bestD) {
          bestD = dist;
          best = d;
        }
      }
      if (!best) break;
      best.role = "solid";
      best.site = site;
      best.vx = best.vy = 0;
    } else if (gas < want.gas) {
      // Boiling: the particle at the top of the liquid escapes, upwards.
      let best: Dot | null = null;
      for (const d of box.dots) if (d.role === "liquid" && (!best || d.y < best.y)) best = d;
      if (!best) break;
      const a = -Math.PI / 2 + (box.rand() - 0.5) * 1.2;
      best.role = "gas";
      best.vx = Math.cos(a) * gasSpeed(box.kelvin);
      best.vy = Math.sin(a) * gasSpeed(box.kelvin);
      best.y = Math.max(r, best.y - r * 0.5);
    } else break;
  }
}

/** Move the box on by dt seconds of screen time. */
export function stepBox(box: Box, dt: number): void {
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(SUB, left);
    left -= h;
    substep(box, h);
  }
}

function substep(box: Box, h: number) {
  const { r, w } = box;
  box.t += h;
  const dots = box.dots;
  const vGas = gasSpeed(box.kelvin);
  const vLiquid = liquidSpeed(box.kelvin);
  const swing = vibration(box.kelvin, r);
  // The lid glides to where it is going; with solid or liquid under it, it stops on top of them.
  const stop = condensedTop(box);
  const target = Math.min(box.lidTarget, stop);
  box.lid += Math.sign(target - box.lid) * Math.min(Math.abs(target - box.lid), 120 * h);
  const top = box.lid;
  const floor = box.h;
  const level = liquidLevel(box);

  for (const d of dots) {
    if (d.role === "solid") {
      const s = box.sites[d.site];
      const tx = s.x + swing * Math.sin(box.t * 23 + d.px) + swing * 0.5 * Math.sin(box.t * 37 + d.py);
      const ty = s.y + swing * Math.sin(box.t * 29 + d.py) + swing * 0.5 * Math.sin(box.t * 41 + d.px);
      // A particle that has just frozen glides into its place.
      const k = Math.min(1, h * 14);
      d.x += (tx - d.x) * k;
      d.y += (ty - d.y) * k;
      continue;
    }
    if (d.role === "liquid") {
      // Above the liquid's level it falls back; below, it only settles gently, so the liquid stays jumbled.
      d.vy += (d.y < level ? GRAVITY : GRAVITY * 0.12) * h;
      // Jostled by its neighbours: a random nudge, and its speed kept near the liquid's.
      d.vx += (box.rand() - 0.5) * vLiquid * 80 * h;
      d.vy += (box.rand() - 0.5) * vLiquid * 80 * h;
      const v = Math.hypot(d.vx, d.vy);
      const cap = vLiquid * 2.2;
      if (v > cap) {
        d.vx *= cap / v;
        d.vy *= cap / v;
      }
    } else {
      // A gas particle keeps its speed: straight lines between collisions.
      const v = Math.hypot(d.vx, d.vy) || 1;
      d.vx *= vGas / v;
      d.vy *= vGas / v;
    }
    d.x += d.vx * h;
    d.y += d.vy * h;
    if (d.x < r) {
      d.x = r;
      d.vx = Math.abs(d.vx);
    } else if (d.x > w - r) {
      d.x = w - r;
      d.vx = -Math.abs(d.vx);
    }
    if (d.y < top + r) {
      d.y = top + r;
      d.vy = Math.abs(d.vy);
    } else if (d.y > floor - r) {
      d.y = floor - r;
      d.vy = d.role === "liquid" ? -Math.abs(d.vy) * 0.3 : -Math.abs(d.vy);
    }
  }

  // Particles don't overlap: pushed apart, and bounced (a gas fully, a liquid softly).
  const reach = 2 * r;
  for (let i = 0; i < dots.length; i++) {
    const a = dots[i];
    for (let j = i + 1; j < dots.length; j++) {
      const b = dots[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const dist = Math.hypot(dx, dy);
      if (dist >= reach || dist === 0) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = reach - dist;
      const aFixed = a.role === "solid";
      const bFixed = b.role === "solid";
      if (aFixed && bFixed) continue;
      const share = aFixed ? 0 : bFixed ? 1 : 0.5;
      a.x -= nx * overlap * share;
      a.y -= ny * overlap * share;
      b.x += nx * overlap * (1 - share);
      b.y += ny * overlap * (1 - share);
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel >= 0) continue;
      const bounce = a.role === "gas" || b.role === "gas" ? 1 : 0.2;
      const impulse = -(1 + bounce) * rel;
      if (aFixed) {
        b.vx += impulse * nx;
        b.vy += impulse * ny;
      } else if (bFixed) {
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
      } else {
        a.vx -= (impulse / 2) * nx;
        a.vy -= (impulse / 2) * ny;
        b.vx += (impulse / 2) * nx;
        b.vy += (impulse / 2) * ny;
      }
    }
  }

  // Pushing apart can nudge a particle through a wall or the lid: put it back.
  for (const d of dots) {
    if (d.role === "solid") continue;
    d.x = Math.max(r, Math.min(w - r, d.x));
    d.y = Math.max(top + r, Math.min(floor - r, d.y));
  }

  // Bubbles while it boils: from the bottom of the liquid, up to its surface.
  const surface = liquidTop(box);
  if (box.boiling && surface < box.h - 3 * r && box.rand() < h * 4) {
    box.bubbles.push({ x: r * 2 + box.rand() * (w - 4 * r), y: box.h - r, r: r * (0.5 + box.rand() * 0.5) });
  }
  for (const b of box.bubbles) {
    b.y -= 70 * h;
    b.r += 3 * h;
  }
  box.bubbles = box.bubbles.filter((b) => b.y - b.r > surface);

  // The traced particle's path.
  const traced = dots[0];
  if (traced) {
    const last = box.trail[box.trail.length - 1];
    if (!last || Math.hypot(traced.x - last[0], traced.y - last[1]) > 1.5) box.trail.push([traced.x, traced.y]);
    if (box.trail.length > TRAIL_S * 60) box.trail.splice(0, box.trail.length - TRAIL_S * 60);
  }
}

/**
 * Pairs of particles close enough to pull on each other: each solid particle and its neighbours in the pattern; in a
 * liquid only those touching, which keep changing as they slide past each other; none in a gas.
 */
export function neighbours(box: Box): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const lattice = 2 * box.r * 1.18;
  const touching = 2 * box.r * 1.04;
  for (let i = 0; i < box.dots.length; i++) {
    const a = box.dots[i];
    if (a.role === "gas") continue;
    for (let j = i + 1; j < box.dots.length; j++) {
      const b = box.dots[j];
      if (b.role === "gas") continue;
      const reach = a.role === "solid" && b.role === "solid" ? lattice : touching;
      if (Math.hypot(a.x - b.x, a.y - b.y) < reach) out.push([i, j]);
    }
  }
  return out;
}

/** The counts the model asks for, of n particles, from the fractions melted and boiled. */
export function wanted(n: number, melted: number, boiled: number): { solid: number; liquid: number; gas: number } {
  const gas = Math.round(boiled * n);
  const notSolid = Math.max(gas, Math.round(melted * n));
  return { solid: n - notSolid, liquid: notSolid - gas, gas };
}
