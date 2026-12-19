// The States tab: a solid, a liquid and a gas side by side, made of the same
// kind of particle, and the table that compares them.

import { Box, createBox, stepBox } from "./particles";

export type StateName = "solid" | "liquid" | "gas";

export const STATE_NAMES: StateName[] = ["solid", "liquid", "gas"];

/** Each box's inside, in scene units. */
export const STATE_BOX = { w: 260, h: 280, r: 11 };

/** The temperatures (K) the three are shown at: water as ice, water and steam. */
export const STATE_KELVIN: Record<StateName, number> = { solid: 258, liquid: 298, gas: 383 };

export interface States {
  boxes: Record<StateName, Box>;
  squash: boolean;
}

export function createStates(seed: number): States {
  const shape = { w: STATE_BOX.w, h: STATE_BOX.h, r: STATE_BOX.r, cols: 8, rows: 6 };
  return {
    boxes: {
      solid: createBox(shape, "solid", STATE_KELVIN.solid, seed),
      liquid: createBox(shape, "liquid", STATE_KELVIN.liquid, seed + 1),
      // A gas's particles are far apart: fewer of them in a box this size.
      gas: createBox(shape, "gas", STATE_KELVIN.gas, seed + 2, 12),
    },
    squash: false,
  };
}

/**
 * Press the lids down (Try to squash them), or let them back up. Each lid comes down onto what is in its box and
 * pushes: the gas squashes to half its height; the solid and the liquid can't be squashed, so their lids stop on them.
 */
export function setSquash(st: States, on: boolean): void {
  st.squash = on;
  for (const name of STATE_NAMES) st.boxes[name].lidTarget = on ? (name === "gas" ? STATE_BOX.h / 2 : STATE_BOX.h) : 0;
}

export function stepStates(st: States, dt: number): void {
  for (const name of STATE_NAMES) stepBox(st.boxes[name], dt);
}

/** The table in the notes: how the three compare. */
export const STATE_TABLE: Array<{ row: string; solid: string; liquid: string; gas: string }> = [
  { row: "Arrangement", solid: "A regular pattern", liquid: "Jumbled (random)", gas: "Random" },
  { row: "Spacing", solid: "Very close together", liquid: "Close together", gas: "Far apart" },
  { row: "Movement", solid: "Vibrate about fixed places", liquid: "Move around, sliding past each other", gas: "Move fast, in all directions, in straight lines" },
  { row: "Forces between the particles", solid: "Strong", liquid: "Weaker", gas: "Very weak" },
  { row: "Shape", solid: "Keeps its shape", liquid: "Takes the shape of its container", gas: "Fills its container" },
  { row: "Volume", solid: "Fixed", liquid: "Fixed", gas: "Fills the container" },
  { row: "Flows?", solid: "No", liquid: "Yes", gas: "Yes" },
  { row: "Can be squashed?", solid: "No", liquid: "Hardly at all", gas: "Yes, easily" },
];
