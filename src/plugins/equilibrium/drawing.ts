// Drawing the equilibrium: the gases in a closed syringe (its plunger where
// the volume is) or the cobalt solution in a beaker in a water bath, with the
// particles as molecules and a flash where one reacts; then the two graphs
// the papers ask about, side by side — concentration against time and the
// forward and reverse rates against time — with each change marked by a
// dashed line and numbered.

import { formatFixed, formatNumber } from "../numbers";
import { niceScale } from "../scale";
import { INK, line, richText, text, widest } from "../shared/canvas";
import { Frame, drawAxes, frame, plot } from "../shared/graph";
import { COBALT, EqSim, REACTIONS, R_GAS, ReactionId, kelvin } from "./equilibrium";
import { FLASH_LIFE, MARGIN, ParticleBox, PhoneRoom, Room, Way, counts, PER_PARTICLE, CHLORIDE_PER_DOT } from "./particles";

export const SCENE_W = 1000;
export const SCENE_H = 400;
/** On a phone: a narrower, taller scene, in which the same writing comes out twice as big, with the key under the container. */
export const SMALL_SCENE_W = 480;
export const SMALL_SCENE_H = 570;
/** Where the two graphs go: side by side, or one above the other on a narrow screen (a phone). */
export interface GraphLayout {
  w: number;
  h: number;
  /** Each graph's plotting area: left, right, top, bottom. */
  conc: [number, number, number, number];
  rate: [number, number, number, number];
  /** The lines of the key to the numbered changes, along the bottom. */
  keyLines: number[];
}
export const WIDE_GRAPHS: GraphLayout = { w: 1000, h: 440, conc: [84, 408, 52, 354], rate: [596, 892, 52, 354], keyLines: [422] };
export const NARROW_GRAPHS: GraphLayout = { w: 480, h: 880, conc: [66, 366, 52, 356], rate: [66, 366, 456, 760], keyLines: [832, 856] };
/** Below this many CSS pixels across, the graphs go one above the other. */
export const NARROW_BELOW = 620;

const GREY = "#455a64";

export interface Look {
  /** Colours on screen; black on white for printing. */
  screen: boolean;
  /** On a phone: drawn in the small scene. */
  small?: boolean;
}

// ---------- where things are ----------

/** The syringe's barrel: its inside holds twice the starting volume. */
const BARREL = { x0: 90, x1: 770, y0: 70, y1: 290 };
/** The beaker: its inside holds 250 cm³ up to y0. */
const BEAKER = { x0: 390, x1: 610, y0: 46, y1: 316 };

/** Where the things stand in a scene. */
interface Places {
  barrel: Inside;
  beaker: Inside;
  /** The water bath round the beaker. */
  bath: Inside;
  /** The syringe's nozzle and its plunger's rod and handle. */
  nozzle: number;
  rod: number;
  handle: number;
  /** How far above the bottom of the container the thermometer's bulb is. */
  bulbUp: number;
  /** The particles' size. */
  gasScale: number;
  solutionScale: number;
}

const BIG: Places = { barrel: BARREL, beaker: BEAKER, bath: { x0: 210, x1: 790, y0: 128, y1: 336 }, nozzle: 30, rod: 190, handle: 62, bulbUp: 4, gasScale: 1, solutionScale: 1 };
// In the small scene the rod is short, so that a plunger drawn out to double the volume still fits.
const SMALL: Places = {
  barrel: { x0: 72, x1: 422, y0: 108, y1: 468 },
  beaker: { x0: 118, x1: 402, y0: 112, y1: 442 },
  bath: { x0: 62, x1: 476, y0: 192, y1: 476 },
  nozzle: 18,
  rod: 30,
  handle: 90,
  bulbUp: 36,
  gasScale: 0.9,
  solutionScale: 1.1,
};
const places = (small?: boolean) => (small ? SMALL : BIG);

export interface Inside {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The part of the container the particles are in: the gas up to the plunger, or the solution up to its surface. */
export function inside(sim: EqSim, small?: boolean): Inside {
  const { barrel: BARREL, beaker: BEAKER } = places(small);
  if (REACTIONS[sim.reaction].gas) {
    const x1 = BARREL.x0 + ((BARREL.x1 - BARREL.x0) * sim.state.V) / (2 * sim.v0);
    return { x0: BARREL.x0, x1, y0: BARREL.y0, y1: BARREL.y1 };
  }
  const y0 = BEAKER.y1 - ((BEAKER.y1 - BEAKER.y0) * sim.state.V) / COBALT.vMax;
  return { x0: BEAKER.x0, x1: BEAKER.x1, y0, y1: BEAKER.y1 };
}

export function roomOf(sim: EqSim): Room {
  const box = inside(sim);
  return { w: box.x1 - box.x0, h: box.y1 - box.y0 };
}

// ---------- the molecules ----------

type Element = "N" | "O" | "H" | "I" | "Copink" | "Coblue" | "Cl" | "W";
const ATOM: Record<Element, { r: number; fill: string; edge: string; print: string }> = {
  N: { r: 5.5, fill: "#3b6fd1", edge: "#1d3f86", print: "#fff" },
  O: { r: 5, fill: "#e0473d", edge: "#8e211a", print: "#666" },
  H: { r: 3.6, fill: "#f7f7f7", edge: "#7b8590", print: "#fff" },
  I: { r: 7.5, fill: "#7b3fa6", edge: "#45206a", print: "#aaa" },
  Copink: { r: 7, fill: "#e46b97", edge: "#9c2c55", print: "#fff" },
  Coblue: { r: 7, fill: "#2f5fd0", edge: "#173580", print: "#444" },
  Cl: { r: 3.2, fill: "#3fae4f", edge: "#1f6e2a", print: "#888" },
  W: { r: 2.4, fill: "#d6ecff", edge: "#6d8fae", print: "#fff" },
};

/** Each species' atoms, [x, y, element] about its centre. */
function shape(reaction: ReactionId, species: number): Array<[number, number, Element]> {
  const ring = (n: number, radius: number, el: Element, turn = 0): Array<[number, number, Element]> =>
    Array.from({ length: n }, (_, i) => [radius * Math.cos(turn + (2 * Math.PI * i) / n), radius * Math.sin(turn + (2 * Math.PI * i) / n), el]);
  switch (`${reaction}:${species}`) {
    case "n2o4:0":
      return [
        [-10, -6, "O"],
        [-10, 6, "O"],
        [10, -6, "O"],
        [10, 6, "O"],
        [-4, 0, "N"],
        [4, 0, "N"],
      ];
    case "n2o4:1":
      return [
        [-7, 5, "O"],
        [7, 5, "O"],
        [0, 0, "N"],
      ];
    case "hi:0":
    case "haber:1":
      return [
        [-3.4, 0, "H"],
        [3.4, 0, "H"],
      ];
    case "hi:1":
      return [
        [-5.8, 0, "I"],
        [5.8, 0, "I"],
      ];
    case "hi:2":
      return [
        [6.4, 0, "H"],
        [-1.5, 0, "I"],
      ];
    case "haber:0":
      return [
        [-4.6, 0, "N"],
        [4.6, 0, "N"],
      ];
    case "haber:2":
      return [...ring(3, 6.6, "H", -Math.PI / 2), [0, 0, "N"]];
    case "cobalt:0":
      return [...ring(6, 9, "W"), [0, 0, "Copink"]];
    case "cobalt:2":
      return [...ring(4, 8.4, "Cl", Math.PI / 4), [0, 0, "Coblue"]];
    default:
      return [[0, 0, "Cl"]];
  }
}

export function molecule(ctx: CanvasRenderingContext2D, reaction: ReactionId, species: number, x: number, y: number, angle: number, look: Look, scale = 1) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (const [ax, ay, el] of shape(reaction, species)) {
    const a = ATOM[el];
    ctx.beginPath();
    ctx.arc(x + (ax * c - ay * s) * scale, y + (ax * s + ay * c) * scale, a.r * scale, 0, Math.PI * 2);
    ctx.fillStyle = look.screen ? a.fill : a.print;
    ctx.fill();
    ctx.strokeStyle = look.screen ? a.edge : INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

const FLASH: Record<Way, string> = { forward: "#2e9d43", reverse: "#ef8a17" };

function flashRing(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, way: Way, look: Look) {
  ctx.strokeStyle = look.screen ? FLASH[way] : way === "forward" ? INK : "#888";
  ctx.lineWidth = 2.4;
  ctx.setLineDash(way === "forward" ? [] : [4, 3]);
  ctx.beginPath();
  ctx.arc(x, y, 10 + 14 * k, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

// ---------- the scene ----------

/** The colour of the gas or the solution: brown NO₂, purple iodine, pink to blue cobalt. */
function tint(sim: EqSim): string | null {
  const s = sim.state;
  const c = (i: number) => s.n[i] / s.V;
  if (sim.reaction === "n2o4") return `rgba(150, 78, 24, ${(0.78 * (1 - Math.exp(-c(1) / 0.04))).toFixed(3)})`;
  if (sim.reaction === "hi") return `rgba(123, 63, 166, ${(0.62 * (1 - Math.exp(-c(1) / 0.03))).toFixed(3)})`;
  if (sim.reaction === "cobalt") {
    const blue = s.n[2] / Math.max(1e-12, s.n[0] + s.n[2]);
    const mix = (a: number, b: number) => Math.round(a + (b - a) * blue);
    const strength = Math.min(1, Math.sqrt((s.n[0] + s.n[2]) / s.V / 0.1));
    return `rgba(${mix(236, 52)}, ${mix(118, 96)}, ${mix(160, 214)}, ${(0.62 * strength).toFixed(3)})`;
  }
  return null;
}

/** A thermometer at the left, filled to the temperature within the reaction's range. */
function thermometer(ctx: CanvasRenderingContext2D, sim: EqSim, look: Look) {
  const r = REACTIONS[sim.reaction];
  const at = places(look.small);
  // It stands as high as the syringe; on a phone, beside whichever container is there.
  const box = look.small && !r.gas ? at.beaker : at.barrel;
  const x = 30;
  const top = box.y0 + 4;
  const bulb = box.y1 - at.bulbUp;
  const k = (sim.state.T - r.tMin) / Math.max(1, r.tMax - r.tMin);
  const hot = look.screen ? `rgb(${Math.round(60 + 190 * k)}, 60, ${Math.round(200 - 160 * k)})` : "#555";
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(x - 6, top, 12, bulb - top, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hot;
  const level = bulb - 8 - (bulb - 8 - top - 8) * Math.max(0.04, k);
  ctx.fillRect(x - 3, level, 6, bulb - level);
  ctx.beginPath();
  ctx.arc(x, bulb + 6, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  text(ctx, `${formatNumber(sim.state.T, 0)} °C`, x, bulb + 32, "center", look.small ? 16 : 15, look.screen ? hot : INK, "700");
}

function syringe(ctx: CanvasRenderingContext2D, sim: EqSim, look: Look) {
  const room = inside(sim, look.small);
  const at = places(look.small);
  const { x0, x1, y0, y1 } = at.barrel;
  const mid = (y0 + y1) / 2;
  // The gas, tinted by its colour.
  ctx.fillStyle = look.screen ? "#f2f6fa" : "#fff";
  ctx.fillRect(room.x0, room.y0, room.x1 - room.x0, room.y1 - room.y0);
  const colour = look.screen ? tint(sim) : null;
  if (colour) {
    ctx.fillStyle = colour;
    ctx.fillRect(room.x0, room.y0, room.x1 - room.x0, room.y1 - room.y0);
  }
  // The barrel, with its scale.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  line(ctx, x0 - 2, y0 - 2, x1 + 12, y0 - 2);
  line(ctx, x0 - 2, y1 + 2, x1 + 12, y1 + 2);
  line(ctx, x0 - 2, y0 - 2, x0 - 2, mid - 12);
  line(ctx, x0 - 2, mid + 12, x0 - 2, y1 + 2);
  // The nozzle, sealed.
  ctx.lineWidth = 2;
  line(ctx, x0 - 2, mid - 12, x0 - at.nozzle, mid - 12);
  line(ctx, x0 - 2, mid + 12, x0 - at.nozzle, mid + 12);
  ctx.fillStyle = look.screen ? "#37474f" : "#555";
  ctx.fillRect(x0 - at.nozzle - 12, mid - 18, 14, 36);
  ctx.lineWidth = 1;
  ctx.strokeStyle = look.screen ? "#90a4ae" : "#999";
  for (let i = 1; i <= 8; i++) {
    const x = x0 + ((x1 - x0) * i) / 8;
    line(ctx, x, y0, x, y0 + (i % 2 ? 8 : 14));
  }
  // The volumes are written above the barrel, clear of the particles.
  const [markY, markSize] = look.small ? [y0 - 14, 15] : [y0 - 11, 12];
  const markInk = look.screen ? "#546e7a" : INK;
  text(ctx, "½V₀", x0 + (x1 - x0) / 4, markY, "center", markSize, markInk);
  text(ctx, "V₀", x0 + (x1 - x0) / 2, markY, "center", markSize, markInk);
  text(ctx, "2V₀", x1 - 4, markY, "right", markSize, markInk);
  // A catalyst on the floor.
  if (sim.state.catalyst) {
    ctx.fillStyle = look.screen ? "#5d4037" : "#444";
    for (let x = room.x0 + 8; x < room.x1 - 6; x += 14) ctx.fillRect(x, y1 - 7, 8, 6);
  }
  // The plunger: its seal at the gas's edge, the rod out to the right.
  const p = room.x1;
  ctx.fillStyle = look.screen ? "#455a64" : "#777";
  ctx.fillRect(p, y0 + 1, 16, y1 - y0 - 2);
  ctx.fillStyle = look.screen ? "#b0bec5" : "#ddd";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.fillRect(p + 16, mid - 10, at.rod, 20);
  ctx.strokeRect(p + 16, mid - 10, at.rod, 20);
  ctx.fillRect(p + 16 + at.rod, mid - at.handle, 10, 2 * at.handle);
  ctx.strokeRect(p + 16 + at.rod, mid - at.handle, 10, 2 * at.handle);
}

function beaker(ctx: CanvasRenderingContext2D, sim: EqSim, look: Look) {
  const room = inside(sim, look.small);
  const at = places(look.small);
  const { x0, x1, y0, y1 } = at.beaker;
  const T = sim.state.T;
  // The water bath: iced when cold, hot when hot.
  const bath = at.bath;
  ctx.fillStyle = look.screen ? (T >= 50 ? "#ffd9c7" : T <= 5 ? "#dff1ff" : "#e3f2fd") : "#fff";
  ctx.fillRect(bath.x0, bath.y0, bath.x1 - bath.x0, bath.y1 - bath.y0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bath.x0, bath.y0 - 24);
  ctx.lineTo(bath.x0, bath.y1);
  ctx.lineTo(bath.x1, bath.y1);
  ctx.lineTo(bath.x1, bath.y0 - 24);
  ctx.stroke();
  if (T <= 5) {
    ctx.fillStyle = look.screen ? "rgba(255, 255, 255, 0.9)" : "#fff";
    ctx.strokeStyle = look.screen ? "#90caf9" : "#777";
    ctx.lineWidth = 1.2;
    // In the small scene: beside the beaker, between its graduations.
    const ice = look.small
      ? [
          [68, 200],
          [90, 216],
          [414, 200],
          [444, 212],
        ]
      : [
          [240, 140],
          [300, 150],
          [700, 142],
          [745, 156],
          [655, 160],
        ];
    for (const [x, y] of ice) {
      ctx.fillRect(x, y, 26, 22);
      ctx.strokeRect(x, y, 26, 22);
    }
  }
  if (T >= 75) {
    ctx.strokeStyle = look.screen ? "#b0bec5" : "#999";
    ctx.lineWidth = 2;
    // In the small scene the steam is on the left only: the graduations are on the right.
    for (const x of look.small ? [76, 100] : [260, 320, 690, 750]) {
      ctx.beginPath();
      ctx.moveTo(x, bath.y0 - 10);
      ctx.bezierCurveTo(x - 8, bath.y0 - 24, x + 8, bath.y0 - 36, x, bath.y0 - 50);
      ctx.stroke();
    }
  }
  const bathWord = T <= 5 ? "ice water" : T >= 50 ? "hot water" : "water";
  text(ctx, `${bathWord} bath`, bath.x1 - 10, bath.y1 - 12, "right", look.small ? 16 : 14, look.screen ? GREY : INK, "700");
  // The solution, coloured by its cobalt.
  ctx.fillStyle = look.screen ? "#fff" : "#fff";
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  const colour = look.screen ? tint(sim) : null;
  if (colour) {
    ctx.fillStyle = colour;
    ctx.fillRect(room.x0, room.y0, room.x1 - room.x0, room.y1 - room.y0);
  }
  ctx.strokeStyle = look.screen ? "#5b6b7a" : INK;
  ctx.lineWidth = 1.2;
  line(ctx, room.x0, room.y0, room.x1, room.y0);
  // Silver chloride settles at the bottom, a little more for each lot of silver nitrate.
  const lots = sim.changes.filter((c) => c.change.kind === "agno3").length;
  if (lots) {
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = look.screen ? "#9e9e9e" : INK;
    ctx.lineWidth = 1;
    for (let i = 0; i < 26 * lots; i++) {
      const x = x0 + 8 + ((i * 37) % (x1 - x0 - 16));
      const y = y1 - 4 - ((i * 7) % (4 + 3 * lots));
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // The beaker, with its graduations.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0 - 2, y0 - 14);
  ctx.lineTo(x0 - 2, y1 + 2);
  ctx.lineTo(x1 + 2, y1 + 2);
  ctx.lineTo(x1 + 2, y0 - 14);
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let ml = 50; ml <= 250; ml += 50) {
    const y = y1 - ((y1 - y0) * ml) / 250;
    line(ctx, x1 - 16, y, x1, y);
    const mark = ml === 250 ? "250 cm³" : `${ml}`;
    // On a phone the numbers are outside the beaker, clear of the particles.
    if (look.small) text(ctx, mark, x1 + 8, y, "left", 15, look.screen ? "#455a64" : INK);
    else text(ctx, mark, x1 - 20, y, "right", 11, look.screen ? "#607d8b" : INK);
  }
}

/** The key along the bottom: each substance's particle, its formula and how many there are. */
function key(ctx: CanvasRenderingContext2D, sim: EqSim, box: ParticleBox, look: Look) {
  if (look.small) return smallKey(ctx, sim, box, look);
  const r = REACTIONS[sim.reaction];
  let x = 70;
  const y = 368;
  const colour = look.screen ? GREY : INK;
  r.species.forEach((s, i) => {
    molecule(ctx, sim.reaction, i, x, y, 0, look, 1.1);
    const w = richText(ctx, `${s.formula} ×${counts(box, i)}`, x + 22, y, "left", 14, colour, "700");
    x += 22 + w + 30;
  });
  flashRing(ctx, x + 6, y, 0.1, "forward", look);
  const wf = richText(ctx, "forward reaction", x + 26, y, "left", 13, colour);
  x += 26 + wf + 22;
  flashRing(ctx, x + 6, y, 0.1, "reverse", look);
  text(ctx, "reverse", x + 26, y, "left", 13, colour);
  text(ctx, eachParticle(sim), SCENE_W - 16, 392, "right", 12, look.screen ? "#78909c" : INK);
}

/** What one particle stands for. */
const eachParticle = (sim: EqSim) =>
  sim.reaction === "cobalt"
    ? `Each particle: ${formatNumber(PER_PARTICLE.cobalt * 1000, 1)} mmol; each green dot: ${formatNumber(CHLORIDE_PER_DOT * 1000, 0)} mmol Cl⁻`
    : `Each particle: ${formatNumber(PER_PARTICLE[sim.reaction], 3)} mol`;

/** The room in the small key for a drawing before its words: the widest, a molecule of N₂O₄, is 33 units across. */
const ICON = 38;

/** The key under the container on a phone: the substances in one row, the two flashes in the next, then the note. */
function smallKey(ctx: CanvasRenderingContext2D, sim: EqSim, box: ParticleBox, look: Look) {
  const colour = look.screen ? GREY : INK;
  const row = (y: number, entries: Array<{ words: string; bold: boolean; draw: (x: number) => void }>) => {
    const widths = entries.map((e) => {
      ctx.font = `${e.bold ? 700 : 400} 16px Arial, Helvetica, sans-serif`;
      return ICON + ctx.measureText(e.words).width;
    });
    const spare = SMALL_SCENE_W - 16 - widths.reduce((a, b) => a + b, 0);
    const gap = Math.min(28, spare / Math.max(1, entries.length - 1));
    let x = 8 + (spare - gap * (entries.length - 1)) / 2;
    entries.forEach((e, i) => {
      e.draw(x + ICON / 2 - 2);
      richText(ctx, e.words, x + ICON, y, "left", 16, colour, e.bold ? "700" : "400");
      x += widths[i] + gap;
    });
  };
  row(
    500,
    REACTIONS[sim.reaction].species.map((s, i) => ({ words: `${s.formula} ×${counts(box, i)}`, bold: true, draw: (x: number) => molecule(ctx, sim.reaction, i, x, 500, 0, look, 1.1) })),
  );
  row(
    530,
    (["forward", "reverse"] as Way[]).map((way) => ({ words: `${way} reaction`, bold: false, draw: (x: number) => flashRing(ctx, x, 530, 0.1, way, look) })),
  );
  text(ctx, eachParticle(sim), SMALL_SCENE_W / 2, 557, "center", 15, look.screen ? "#546e7a" : INK);
}

/** The writing above the container on a phone: what it is, its volume or catalyst and the clock, and the equation. */
function smallHeading(ctx: CanvasRenderingContext2D, sim: EqSim, look: Look) {
  const r = REACTIONS[sim.reaction];
  const colour = look.screen ? GREY : INK;
  const what = r.gas ? `A closed syringe: V = ${formatFixed(sim.state.V, 2)} dm³` : "A beaker of cobalt chloride solution";
  const second = r.gas ? (sim.state.catalyst ? "with a catalyst" : "") : `V = ${formatNumber(sim.state.V * 1000, 0)} cm³`;
  text(ctx, what, 8, 18, "left", 16, colour, "700");
  if (second) text(ctx, second, 8, 42, "left", 16, colour, "700");
  text(ctx, `t = ${formatFixed(sim.t, 1)} s`, SMALL_SCENE_W - 8, 42, "right", 16, colour);
  // An equation too long for one line is broken at its arrow.
  const lines = widest(ctx, [r.equation], 16) > SMALL_SCENE_W - 16 ? r.equation.replace(" ⇌ ", "\n⇌ ").split("\n") : [r.equation];
  lines.forEach((l, i) => text(ctx, l, SMALL_SCENE_W / 2, (lines.length > 1 ? 63 : 68) + 20 * i, "center", 16, colour));
}

/** The particles' size. */
const particleScale = (sim: EqSim, small?: boolean) => (REACTIONS[sim.reaction].gas ? places(small).gasScale : places(small).solutionScale);

/** The phone's container, for its particles to move in (stepBox); they keep a molecule's radius, as drawn, from its walls. */
export function phoneRoomOf(sim: EqSim): PhoneRoom {
  const box = inside(sim, true);
  return { w: box.x1 - box.x0, h: box.y1 - box.y0, keep: MARGIN * particleScale(sim, true) };
}

/** The container as it is now, with its particles and the key. */
export function drawScene(ctx: CanvasRenderingContext2D, sim: EqSim, box: ParticleBox, look: Look) {
  const r = REACTIONS[sim.reaction];
  ctx.lineCap = "round";
  if (r.gas) syringe(ctx, sim, look);
  else beaker(ctx, sim, look);
  thermometer(ctx, sim, look);
  const room = inside(sim, look.small);
  const w = room.x1 - room.x0;
  const h = room.y1 - room.y0;
  const scale = particleScale(sim, look.small);
  // On a phone a particle is where it is seen there.
  const at = (p: { x: number; y: number; seen?: { x: number; y: number } }): [number, number] => {
    const s = (look.small && p.seen) || p;
    return [room.x0 + s.x * w, room.y0 + s.y * h];
  };
  for (const p of box.particles) molecule(ctx, sim.reaction, p.species, ...at(p), p.angle, look, scale);
  for (const f of box.flashes) {
    const k = (box.t - f.t) / FLASH_LIFE;
    ctx.globalAlpha = Math.max(0, 1 - k);
    flashRing(ctx, ...at(f), k, f.way, look);
    ctx.globalAlpha = 1;
  }
  if (look.small) {
    smallHeading(ctx, sim, look);
    key(ctx, sim, box, look);
    return;
  }
  const heading = r.gas
    ? `A closed syringe: V = ${formatFixed(sim.state.V, 2)} dm³${sim.state.catalyst ? ", with a catalyst" : ""}`
    : "A beaker of cobalt chloride solution";
  text(ctx, heading, BARREL.x0, 26, "left", 16, look.screen ? GREY : INK, "700");
  // The beaker stands taller than the heading line: its volume goes underneath.
  if (!r.gas) text(ctx, `V = ${formatNumber(sim.state.V * 1000, 0)} cm³`, BARREL.x0, 50, "left", 16, look.screen ? GREY : INK, "700");
  text(ctx, r.equation, SCENE_W - 16, 26, "right", 15, look.screen ? GREY : INK);
  text(ctx, `t = ${formatFixed(sim.t, 1)} s`, SCENE_W - 16, 50, "right", 15, look.screen ? GREY : INK);
  key(ctx, sim, box, look);
}

// ---------- the graphs ----------

export interface GraphLook extends Look {
  values: boolean;
  /** Hide what each change was (question mode): the graphs are the question. */
  question: boolean;
}

/** Each species' line pattern, so lines that lie on top of each other (H₂ and I₂) both show. */
const DASHES = [[], [10, 6], [3, 4]];
const RATE = { forward: "#1e5aa8", reverse: "#d9822b" };

/** Labels at the lines' right-hand ends, nudged apart so they don't overlap. */
function endLabels(ctx: CanvasRenderingContext2D, f: Frame, labels: Array<{ text: string; y: number; colour: string }>) {
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  const gap = 17;
  for (let i = 1; i < sorted.length; i++) sorted[i].y = Math.max(sorted[i].y, sorted[i - 1].y + gap);
  // Keep them above the time axis.
  const floor = f.bottom - 10;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const limit = i === sorted.length - 1 ? floor : sorted[i + 1].y - gap;
    sorted[i].y = Math.min(sorted[i].y, limit);
  }
  for (const l of sorted) richText(ctx, l.text, f.right + 20, l.y, "left", 14, l.colour, "700");
}

/** Where each change's number goes: beside the one before if their lines are close, never over the numbers on the axis, and on a second row when the first is full. */
export function numberPlaces(f: Frame, wanted: number[], top: number): Array<[number, number]> {
  const last: number[] = [];
  return wanted.map((x) => {
    // Never past the right-hand edge: no row would have room for it there.
    const want = Math.min(Math.max(x, f.left + 11), f.right + 8);
    let row = 0;
    while (Math.max(want, (last[row] ?? -Infinity) + 20) > f.right + 8) row++;
    last[row] = Math.max(want, (last[row] ?? -Infinity) + 20);
    return [last[row], top + 20 * row];
  });
}

/** Each change's dashed line, and its number in a ring; on a phone the rings are drawn later, over the curves. */
function markers(ctx: CanvasRenderingContext2D, f: Frame, sim: EqSim, look: GraphLook, draw: "all" | "lines" | "numbers" = "all") {
  // Changes made at (nearly) the same time share a line: their numbers sit side by side.
  const groups: number[][] = [];
  sim.changes.forEach((c, i) => {
    const last = groups[groups.length - 1];
    if (last && f.X(c.t) - f.X(sim.changes[last[0]].t) < 20) last.push(i);
    else groups.push([i]);
  });
  const beside: number[] = [];
  for (const g of groups) {
    const half = ((g.length - 1) / 2) * 20;
    // Side by side round their line, or as far to the left as the graph's right-hand edge asks.
    const middle = Math.min(f.X(sim.changes[g[0]].t), f.right + 8 - half);
    g.forEach((i, j) => (beside[i] = middle - half + j * 20));
  }
  const at = look.small ? numberPlaces(f, sim.changes.map((c) => f.X(c.t)), f.top + 12) : numberPlaces(f, beside, f.top + 14);
  sim.changes.forEach((c, i) => {
    const x = f.X(c.t);
    const [cx, cy] = at[i];
    ctx.strokeStyle = look.screen ? "#78909c" : "#777";
    ctx.lineWidth = 1.3;
    if (draw !== "numbers") {
      ctx.setLineDash([6, 5]);
      line(ctx, x, f.bottom, x, f.top + 18);
      ctx.setLineDash([]);
    }
    if (draw === "lines") return;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, `${i + 1}`, cx, cy, "center", look.small ? 13 : 12, look.screen ? "#37474f" : INK, "700");
  });
}

/** Concentration against time and the forward and reverse rates against time: side by side, or stacked. */
export function drawGraphs(ctx: CanvasRenderingContext2D, sim: EqSim, look: GraphLook, layout: GraphLayout = WIDE_GRAPHS) {
  const r = REACTIONS[sim.reaction];
  const samples = sim.samples;
  const xs = niceScale(0, Math.max(20, sim.t), true, layout === WIDE_GRAPHS ? 6 : 5);
  const shown = r.species.map((_, i) => i).filter((i) => r.species[i].plotted);
  const colour = (i: number) => (look.screen ? r.species[i].colour : INK);
  const title = look.screen ? GREY : INK;

  // Concentration.
  let cMax = 0;
  for (const p of samples) for (const i of shown) cMax = Math.max(cMax, p.c[i]);
  const [cl, cr, ct, cb] = layout.conc;
  const cf = frame(cl, cr, ct, cb, xs, niceScale(0, Math.max(cMax * 1.05, 1e-6), true, 5));
  drawAxes(ctx, cf, { xLabel: "t (s)", yLabel: "c (mol·dm⁻³)", values: look.values, screen: look.screen });
  text(ctx, "Concentration against time", (cf.left + cf.right) / 2, ct - 34, "center", 15, title, "700");
  markers(ctx, cf, sim, look, look.small ? "lines" : "all");
  shown.forEach((i, k) => plot(ctx, cf, samples.map((p) => [p.t, p.c[i]] as [number, number]), colour(i), 2.6, DASHES[k % DASHES.length]));
  if (look.small) markers(ctx, cf, sim, look, "numbers");
  const last = samples[samples.length - 1];
  endLabels(
    ctx,
    cf,
    shown.map((i) => ({ text: r.species[i].formula, y: cf.Y(last.c[i]), colour: colour(i) })),
  );

  // Rates.
  let rMax = 0;
  for (const p of samples) rMax = Math.max(rMax, p.rf, p.rr);
  const [rl, rr, rt, rb] = layout.rate;
  const rf = frame(rl, rr, rt, rb, xs, niceScale(0, Math.max(rMax * 1.05, 1e-12), true, 5));
  // The rates' numbers would only be the model's illustrative time scale: the axis is unnumbered, as in the textbooks.
  drawAxes(ctx, rf, { xLabel: "t (s)", yLabel: "reaction rate", values: look.values, screen: look.screen, yTick: () => "" });
  text(ctx, "Reaction rate against time", (rf.left + rf.right) / 2, rt - 34, "center", 15, title, "700");
  markers(ctx, rf, sim, look, look.small ? "lines" : "all");
  plot(ctx, rf, samples.map((p) => [p.t, p.rf] as [number, number]), look.screen ? RATE.forward : INK, 2.6);
  plot(ctx, rf, samples.map((p) => [p.t, p.rr] as [number, number]), look.screen ? RATE.reverse : INK, 2.6, [10, 6]);
  if (look.small) markers(ctx, rf, sim, look, "numbers");
  endLabels(ctx, rf, [
    { text: "forward", y: rf.Y(last.rf), colour: look.screen ? RATE.forward : INK },
    { text: "reverse", y: rf.Y(last.rr), colour: look.screen ? RATE.reverse : INK },
  ]);

  // What each numbered line was: as many of the latest as fit on the key's lines.
  const colourKey = look.screen ? "#37474f" : INK;
  const x0 = cl;
  const room = layout.w - 2 * x0;
  const lines = layout.keyLines;
  if (!sim.changes.length) {
    const hint = layout === WIDE_GRAPHS ? ["Make a change while it runs: each one is marked here with a dashed line."] : ["Make a change while it runs:", "each one is marked here with a dashed line."];
    hint.forEach((h, k) => text(ctx, h, x0, lines[Math.min(k, lines.length - 1)], "left", 13, look.screen ? "#78909c" : INK));
    return;
  }
  const items = sim.changes.map((c, i) => `${i + 1}: ${look.question ? "?" : c.label} at ${formatFixed(c.t, 1)} s`);
  ctx.font = `400 13px Arial, Helvetica, sans-serif`;
  const gap = 26;
  const widths = items.map((it) => ctx.measureText(it).width);
  const ellipsis = ctx.measureText("…  ").width;
  // Lay out items[from…] in order, wrapping onto the next line; null if they don't fit.
  const fit = (from: number): Array<{ i: number; x: number; y: number }> | null => {
    const out: Array<{ i: number; x: number; y: number }> = [];
    let line = 0;
    let x = from > 0 ? ellipsis : 0;
    for (let i = from; i < items.length; i++) {
      if (x > 0 && x + widths[i] > room) {
        line++;
        x = 0;
      }
      if (line >= lines.length || widths[i] > room) return null;
      out.push({ i, x, y: lines[line] });
      x += widths[i] + gap;
    }
    return out;
  };
  let from = items.length - 1;
  let placed = fit(from) ?? [{ i: from, x: 0, y: lines[0] }];
  while (from > 0) {
    const more = fit(from - 1);
    if (!more) break;
    placed = more;
    from--;
  }
  if (from > 0) richText(ctx, "…  ", x0, lines[0], "left", 13, colourKey);
  for (const p of placed) richText(ctx, items[p.i], x0 + p.x, p.y, "left", 13, colourKey);
}

/** The gas pressure, kPa (ideal gas: p = nRT/V). */
export function pressure(sim: EqSim): number {
  const total = sim.state.n.reduce((a, b) => a + b, 0);
  return (total * R_GAS * kelvin(sim.state.T)) / (sim.state.V * 1e-3) / 1000;
}
