import { formatFixed } from "../numbers";
import { Setup, Solute, equivalencePoints, indicatorById, isAcid, isBase } from "./chemistry";

/** How close to an equivalence point counts as at it: a drop (0,05 cm³), or a little more in a big titration. */
export function atTolerance(volume: number): number {
  return Math.max(0.05, volume * 0.002);
}

/** What the indicator shows at a pH: its acid colour, its base colour, or between the two. */
export function indicatorText(indicatorId: string | null, pH: number): string | null {
  if (!indicatorId || indicatorId === "universal") return null;
  const ind = indicatorById(indicatorId);
  if (!ind) return null;
  if (pH < ind.low) return `${ind.name} is ${ind.acidName}.`;
  if (pH > ind.high) return `${ind.name} is ${ind.baseName}.`;
  return `${ind.name} is changing colour: pH ${formatFixed(pH, 1)} is in its range.`;
}

/** Why the pH at the (last) equivalence point is what it is: whether the salt hydrolyses. */
function atEquivalenceWhy(acid: Solute, base: Solute): string {
  const strongAcid = acid.kind === "strong acid";
  const strongBase = base.kind === "strong base";
  if (strongAcid && strongBase) return "The salt formed does not hydrolyse, so the pH is 7.";
  if (!strongAcid && strongBase) return `The salt formed hydrolyses: the conjugate base of ${acid.formula} reacts with water to form OH⁻, so the pH is above 7.`;
  if (strongAcid && !strongBase) return `The salt formed hydrolyses: the conjugate acid of ${base.formula} reacts with water to form H₃O⁺, so the pH is below 7.`;
  return "Both are weak, so the pH here depends on how weak each one is.";
}

const ORDINAL = ["", "first", "second", "third"];

/**
 * One line on what is happening in the flask, for teacher mode: what is in excess, how the pH is changing, what
 * happens at the equivalence point and why its pH is what it is, and what the indicator shows. With the
 * equivalence hidden (an unknown concentration), only what the class can see: the indicator.
 */
export function titrationLine(setup: Setup, added: number, pH: number, indicatorId: string | null, reveal: boolean): string {
  const flask = setup.flask.solute;
  const burette = setup.burette.solute;
  const colour = indicatorText(indicatorId, pH);
  const withColour = (s: string) => (colour ? `${s} ${colour}` : s);
  const neutralising = (isAcid(flask) && isBase(burette)) || (isBase(flask) && isAcid(burette));
  if (!neutralising) return withColour(`${flask.formula} and ${burette.formula} are not an acid and a base, so there is no equivalence point.`);
  if (added < 1e-9) return withColour(`Only ${flask.formula} in the flask so far: pH ${formatFixed(pH, 2)}.`);
  if (!reveal) return colour ?? "Add an indicator to see the end point.";

  const acid = isAcid(flask) ? flask : burette;
  const base = isAcid(flask) ? burette : flask;
  const points = equivalencePoints(setup);
  const last = points[points.length - 1];
  const at = points.find((e) => Math.abs(added - e.volume) <= atTolerance(e.volume));
  if (at) {
    if (at.step < flask.equivalents) {
      const what = isAcid(flask) ? `each ${flask.formula} has given up ${at.step} H⁺` : `each ${flask.formula} has taken up ${at.step} H⁺`;
      return withColour(`The ${ORDINAL[at.step] ?? `${at.step}th`} equivalence point: ${what}.`);
    }
    return withColour(`The equivalence point: n(${acid.formula}) and n(${base.formula}) are exactly in the ratio of the balanced equation. ${atEquivalenceWhy(acid, base)}`);
  }
  if (added > last.volume) return withColour(`Past the equivalence point: ${burette.formula} is now in excess, so the pH levels off towards that of the ${burette.formula} solution.`);
  const next = points.find((e) => added < e.volume)!;
  if (next.step > 1) return withColour(`Past the ${ORDINAL[next.step - 1]} equivalence point: the next H⁺ of each ${acid.formula} is reacting now.`);
  if (next.volume - added <= 1) return withColour(`Nearly at the equivalence point: one drop now changes the pH sharply, so add drop by drop.`);
  return withColour(`${flask.formula} is in excess: all the ${burette.formula} added so far has reacted, so the pH changes slowly.`);
}
