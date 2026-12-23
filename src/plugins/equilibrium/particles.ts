// The particles in the picture. Each stands for a fixed amount of its
// substance, so their numbers follow the model; and they react both ways at
// the model's own forward and reverse rates, so at equilibrium the picture
// still shows both reactions happening, equally often (a dynamic
// equilibrium). The picture follows the maths: it never drives it.
//
// Positions are fractions of the container's inside, so when the syringe is
// pushed in the particles are squeezed with it, and when water is added to the
// beaker they spread into the new depth.

import { seededRandom } from "../shared/canvas";
import { EqSim, REACTIONS, ReactionId, kelvin, rateConstants, rates } from "./equilibrium";

/** mol each particle stands for. */
export const PER_PARTICLE: Record<ReactionId, number> = { n2o4: 0.004, hi: 0.004, haber: 0.04, cobalt: 0.0002 };
/** Chloride, forty times the cobalt, gets its own dots: one for this many mol. */
export const CHLORIDE_PER_DOT = 0.008;
/** The cobalt reaction's chloride: drawn as dots of its own, not reacting in the picture. */
const CHLORIDE = 1;

export type Way = "forward" | "reverse";

/** A place (0–1 across and down) and a direction of travel. */
export interface Spot {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A phone's container, of another shape, and how far a particle keeps from its walls, all in its scene's units. */
export type PhoneRoom = Room & { keep: number };

export interface Particle {
  /** Where a phone shows it: there it moves in the phone's container, by itself, so that it goes every way alike. */
  seen?: Spot;
  species: number;
  /** 0–1 across and down the container's inside. */
  x: number;
  y: number;
  /** Direction of travel, a unit vector. */
  dx: number;
  dy: number;
  angle: number;
  spin: number;
}

export interface Flash {
  x: number;
  y: number;
  /** Box time it happened, s. */
  t: number;
  way: Way;
  /** Where a phone shows it. */
  seen?: { x: number; y: number };
}

export interface ParticleBox {
  reaction: ReactionId;
  rand: () => number;
  particles: Particle[];
  flashes: Flash[];
  /** Reactions owed but not yet drawn (fractions carried to the next frame). */
  owedF: number;
  owedR: number;
  /** Real seconds the box has run, for the flashes. */
  t: number;
}

/** The container's inside, in scene units: how far a particle's step is as a fraction of it. */
export interface Room {
  w: number;
  h: number;
}

/** How far a particle's centre keeps from the walls, in scene units: about a molecule's radius. */
export const MARGIN = 14;
/** How long a flash shows, s. */
export const FLASH_LIFE = 0.6;
/** At most this many flashes start in one frame (a big change can make dozens of reactions at once). */
const FLASHES_PER_FRAME = 4;

/** How many of each species the picture should hold for these amounts. */
export function targetCounts(reaction: ReactionId, n: number[]): number[] {
  return n.map((x, i) => Math.round(x / (reaction === "cobalt" && i === CHLORIDE ? CHLORIDE_PER_DOT : PER_PARTICLE[reaction])));
}

function newParticle(rand: () => number, species: number, x?: number, y?: number): Particle {
  const a = rand() * Math.PI * 2;
  return {
    species,
    x: x ?? 0.03 + rand() * 0.94,
    y: y ?? 0.05 + rand() * 0.9,
    dx: Math.cos(a),
    dy: Math.sin(a),
    angle: rand() * Math.PI * 2,
    spin: (rand() - 0.5) * 3,
  };
}

export function createBox(sim: EqSim, seed = 1): ParticleBox {
  const rand = seededRandom(seed);
  const box: ParticleBox = { reaction: sim.reaction, rand, particles: [], flashes: [], owedF: 0, owedR: 0, t: 0 };
  targetCounts(sim.reaction, sim.state.n).forEach((count, species) => {
    for (let i = 0; i < count; i++) box.particles.push(newParticle(rand, species));
  });
  return box;
}

/** Does this species take part in the picture's reactions (chloride doesn't: its dots are on another scale)? */
const reacts = (reaction: ReactionId, species: number) => !(reaction === "cobalt" && species === CHLORIDE);

/**
 * One reaction in the picture: the particles it needs, close together, become
 * its products where they were. False if there aren't enough particles.
 */
function react(box: ParticleBox, way: Way, flash: boolean): boolean {
  const r = REACTIONS[box.reaction];
  const used = r.species
    .map((s, i) => ({ species: i, count: Math.abs(s.nu), side: way === "forward" ? s.nu < 0 : s.nu > 0 }))
    .filter((x) => x.side && reacts(box.reaction, x.species));
  const made = r.species
    .map((s, i) => ({ species: i, count: Math.abs(s.nu), side: way === "forward" ? s.nu > 0 : s.nu < 0 }))
    .filter((x) => x.side && reacts(box.reaction, x.species));
  const pool = box.particles;
  for (const u of used) if (pool.filter((p) => p.species === u.species).length < u.count) return false;
  // Start from one at random, then take the nearest of each kind still needed.
  const first = pool.filter((p) => p.species === used[0].species);
  const seed = first[Math.floor(box.rand() * first.length)];
  const taken = new Set<Particle>([seed]);
  for (const u of used) {
    let need = u.count - (u.species === seed.species ? 1 : 0);
    const near = pool
      .filter((p) => p.species === u.species && !taken.has(p))
      .sort((a, b) => Math.hypot(a.x - seed.x, a.y - seed.y) - Math.hypot(b.x - seed.x, b.y - seed.y));
    for (const p of near) {
      if (need <= 0) break;
      taken.add(p);
      need--;
    }
  }
  const cx = [...taken].reduce((s, p) => s + p.x, 0) / taken.size;
  const cy = [...taken].reduce((s, p) => s + p.y, 0) / taken.size;
  const shown = [...taken].flatMap((p) => p.seen ?? []);
  const seen = shown.length ? { x: shown.reduce((s, p) => s + p.x, 0) / shown.length, y: shown.reduce((s, p) => s + p.y, 0) / shown.length } : undefined;
  box.particles = pool.filter((p) => !taken.has(p));
  for (const m of made) {
    for (let i = 0; i < m.count; i++) {
      const p = newParticle(box.rand, m.species, clamp(cx + (box.rand() - 0.5) * 0.04), clamp(cy + (box.rand() - 0.5) * 0.06));
      if (seen) p.seen = { x: seen.x + p.x - cx, y: seen.y + p.y - cy, dx: p.dx, dy: p.dy };
      box.particles.push(p);
    }
  }
  if (flash) box.flashes.push({ x: cx, y: cy, t: box.t, way, seen });
  return true;
}

const clamp = (v: number) => Math.min(0.98, Math.max(0.02, v));

/** One step in a container this size, bouncing off the walls `keep` in. */
function move(q: Spot, step: number, room: Room, keep: number) {
  const mx = Math.min(0.45, keep / Math.max(20, room.w));
  const my = Math.min(0.45, keep / Math.max(20, room.h));
  q.x += (q.dx * step) / Math.max(20, room.w);
  q.y += (q.dy * step) / Math.max(20, room.h);
  if (q.x < mx) {
    q.x = mx;
    q.dx = Math.abs(q.dx);
  } else if (q.x > 1 - mx) {
    q.x = 1 - mx;
    q.dx = -Math.abs(q.dx);
  }
  if (q.y < my) {
    q.y = my;
    q.dy = Math.abs(q.dy);
  } else if (q.y > 1 - my) {
    q.y = 1 - my;
    q.dy = -Math.abs(q.dy);
  }
}

/**
 * Move the picture on: the particles by `dtReal` (they move at a steady pace
 * whatever the run's speed), the reactions by the model's `dtSim`.
 */
export function stepBox(box: ParticleBox, sim: EqSim, dtReal: number, dtSim: number, room: Room, enterFrom: "left" | "top" = "left", phone?: PhoneRoom) {
  const r = REACTIONS[sim.reaction];
  const s = sim.state;
  box.t += dtReal;
  // Reactions at the model's rates: as many forward and reverse a second as it has, per particle's worth.
  if (dtSim > 0) {
    const { rf, rr } = rates(r, s.n, s.V, rateConstants(r, s.T, s.catalyst));
    const per = PER_PARTICLE[sim.reaction];
    box.owedF += (rf * s.V * dtSim) / per;
    box.owedR += (rr * s.V * dtSim) / per;
  }
  let flashes = 0;
  const go = (way: Way) => react(box, way, flashes++ < FLASHES_PER_FRAME);
  // Alternate them, so at equilibrium the forward and reverse reactions take turns.
  while (box.owedF >= 1 || box.owedR >= 1) {
    if (box.owedF >= 1) {
      box.owedF--;
      if (!go("forward")) box.owedF = 0;
    }
    if (box.owedR >= 1) {
      box.owedR--;
      if (!go("reverse")) box.owedR = 0;
    }
  }
  // Then keep the numbers with the model: the first product decides how many reactions are owed either way.
  const target = targetCounts(sim.reaction, s.n);
  const count = (i: number) => box.particles.reduce((c, p) => c + (p.species === i ? 1 : 0), 0);
  const p = r.species.findIndex((x) => x.nu > 0);
  const b = r.species[p].nu;
  for (let guard = 0; guard < 400; guard++) {
    const err = count(p) - target[p];
    if (err < -b / 2) {
      if (!go("forward")) break;
    } else if (err > b / 2) {
      if (!go("reverse")) break;
    } else break;
  }
  // Anything added or taken away: particles come in at the syringe's nozzle (or poured in at the top) and leave at random.
  target.forEach((want, i) => {
    let have = count(i);
    while (have - want >= 2 || (want === 0 && have > 0)) {
      const of = box.particles.filter((q) => q.species === i);
      const gone = of[Math.floor(box.rand() * of.length)];
      box.particles = box.particles.filter((q) => q !== gone);
      have--;
    }
    while (want - have >= 2) {
      const q =
        enterFrom === "left"
          ? newParticle(box.rand, i, 0.02 + box.rand() * 0.06, 0.4 + box.rand() * 0.2)
          : newParticle(box.rand, i, 0.4 + box.rand() * 0.2, 0.02 + box.rand() * 0.06);
      if (enterFrom === "left") q.dx = Math.abs(q.dx);
      else q.dy = Math.abs(q.dy);
      box.particles.push(q);
      have++;
    }
  });
  // Moving: a steady pace, a little faster when hotter, bouncing off the walls a molecule's radius in.
  const pace = 60 * Math.sqrt(kelvin(s.T) / 298);
  for (const q of box.particles) {
    q.angle += q.spin * dtReal;
    move(q, pace * dtReal, room, MARGIN);
    if (!phone) continue;
    // Seen first at the same share of the space inside the walls; from then on it moves there by itself.
    const at = (v: number, was: number, now: number) => phone.keep / now + ((v - MARGIN / was) / (1 - (2 * MARGIN) / was)) * (1 - (2 * phone.keep) / now);
    q.seen ??= { x: at(q.x, room.w, phone.w), y: at(q.y, room.h, phone.h), dx: q.dx, dy: q.dy };
    move(q.seen, pace * dtReal, phone, phone.keep);
  }
  box.flashes = box.flashes.filter((f) => box.t - f.t < FLASH_LIFE);
}

/** How many of each species there are in the picture. */
export function counts(box: ParticleBox, species: number): number {
  return box.particles.filter((p) => p.species === species).length;
}
