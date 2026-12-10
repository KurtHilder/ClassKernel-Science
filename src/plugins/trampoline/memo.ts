// The working a memo would show: the sign convention, the child's bounce,
// then the teddy from the moment it is let go — its velocity then (the
// child's), free fall at g, up to its highest point and down to the mat with
// the equations of motion, what the child does meanwhile, and the teddy's
// bounce. Values to two decimals with the decimal comma, in the chosen sign
// convention, but the moment it is let go to the millisecond, as the Time
// readout gives it; g = 9,8 m·s⁻², as on the data sheet.

import type { MemoStep } from "../shared/SimControls";
import { formatFixed, formatNumber } from "../numbers";
import { G, MAT_K, Plan, TrampParams, nextChildContact } from "./trampoline";

export type Positive = "up" | "down";

/** Two decimals with the decimal comma and a true minus sign. */
export const n2 = (v: number) => formatFixed(Math.abs(v) < 5e-10 ? 0 : v, 2).replace(/^-/, "−");
/** A given value as typed: up to three decimals, trailing zeros dropped. */
const g = (v: number) => formatNumber(v, 3).replace(/^-/, "−");
/** A worked value, bracketed when negative so it can follow a + or a −. */
const nb = (v: number) => (n2(v).startsWith("−") ? `(${n2(v)})` : n2(v));

/** "upwards", "downwards" or "at rest", from an up-positive value. */
export function direction(v: number): string {
  if (Math.abs(v) < 5e-3) return "at rest";
  return v > 0 ? "upwards" : "downwards";
}

export function memo(p: TrampParams, pl: Plan, positive: Positive): MemoStep[] {
  const sg = positive === "up" ? 1 : -1;
  const a = -sg * G;
  // g as the data sheet gives it, 9,8, with its sign.
  const aText = `${a < 0 ? "−" : ""}9,8`;
  const c = pl.cycle;
  const H = p.bounceHeight;
  const steps: MemoStep[] = [];

  steps.push({
    head: "Sign convention",
    lines: [
      `${positive === "up" ? "Upwards" : "Downwards"} is positive, so a = ${aText} m·s⁻² (g = 9,8 m·s⁻² downwards).`,
      "Positions are measured from the mat at rest (0 m) to the child's feet and to the base of the teddy.",
    ],
  });

  // ---------- the child ----------
  const bounce = [
    `Leaving the mat and rising ${g(H)} m to the top, where v_f = 0: v_f² = v_i² + 2aΔx → 0 = v_i² + 2(${aText})(${n2(sg * H)})`,
    `v_i = ${n2(sg * c.v0)} m·s⁻¹: the child leaves the mat at ${n2(c.v0)} m·s⁻¹ and lands on it again at the same speed.`,
    `Time in the air: v_f = v_i + aΔt → ${nb(-sg * c.v0)} = ${n2(sg * c.v0)} + (${aText})Δt → Δt = ${n2(c.flight)} s (${n2(c.flight / 2)} s up, ${n2(c.flight / 2)} s down).`,
  ];
  steps.push({ head: "The child's bounce", lines: bounce });

  const r = pl.release;
  const path = pl.teddy;
  if (!r || !path) {
    steps.push({ head: "Letting go", lines: ["Press Let go of the teddy while it runs (or pause first, to choose the moment): the teddy's motion is worked out here."] });
    steps.push(childOnMat(p, pl, sg));
    return steps;
  }

  // ---------- letting go ----------
  const where =
    Math.abs(r.childY) < 5e-3
      ? `the child's feet are level with the mat (0 m), so the teddy's base is ${g(pl.hold)} m above it.`
      : r.childY > 0
      ? `the child's feet are ${n2(r.childY)} m above the mat, so the teddy's base is ${n2(r.childY)} + ${g(pl.hold)} = ${n2(r.y)} m above it.`
      : `the mat is pushed down and the child's feet are ${n2(-r.childY)} m below its rest level, so the teddy's base is ${n2(r.childY)} + ${g(pl.hold)} = ${n2(r.y)} m above it.`;
  const vWhy = Math.abs(r.v) < 5e-3 ? (r.childOnMat ? " (the child is at the lowest point, momentarily at rest)" : " (the top of the bounce)") : ` (${direction(r.v)})`;
  steps.push({
    head: "Letting go",
    lines: [
      `At t = ${formatFixed(r.t, 3)} s ${where}`,
      `Letting go takes away the force of the hands, not the velocity: the teddy starts with the child's velocity, v_i = ${n2(sg * r.v)} m·s⁻¹${vWhy}.`,
    ],
  });

  const first = path.landings[0];
  if (r.y < 0) {
    steps.push({ head: "In the mat", lines: ["The teddy is let go in the dip of the mat, so it is already on the mat: the mat pushes it straight back up."] });
  } else {
    steps.push({
      head: "Free fall",
      lines: [
        `From then on the only force on the teddy is its weight (air resistance ignored): it is a projectile, with a = ${aText} m·s⁻² — going up, at the top and coming down.`,
        `Its mass (${g(p.teddyMass)} kg) makes no difference: anything let go here falls the same way.`,
      ],
    });

    let t = r.t;
    if (r.v > 5e-3) {
      const up = r.v / G;
      const rise = (r.v * r.v) / (2 * G);
      steps.push({
        head: "Up to its highest point",
        lines: [
          `v_f = v_i + aΔt → 0 = ${n2(sg * r.v)} + (${aText})Δt → Δt = ${n2(up)} s`,
          `v_f² = v_i² + 2aΔx → 0 = (${n2(sg * r.v)})² + 2(${aText})Δx → Δx = ${n2(sg * rise)} m`,
          `It still moves up after it is let go: its base reaches ${n2(r.y + rise)} m above the mat at t = ${n2(t + up)} s, then falls.`,
        ],
      });
    }

    const vf = -Math.sqrt(r.v * r.v + 2 * G * r.y);
    const dt = (vf - r.v) / -G;
    t = r.t + dt;
    steps.push({
      head: "Down to the mat",
      lines: [
        `From where it was let go to the mat: Δx = ${n2(-sg * r.y)} m`,
        `v_f² = v_i² + 2aΔx = (${n2(sg * r.v)})² + 2(${aText})(${n2(-sg * r.y)}) = ${n2(vf * vf)} → v_f = ${n2(sg * vf)} m·s⁻¹ (moving downwards)`,
        `v_f = v_i + aΔt → Δt = (v_f − v_i)/a = (${n2(sg * vf)} − ${nb(sg * r.v)})/(${aText}) = ${n2(dt)} s after letting go, at t = ${n2(t)} s.`,
        `It hits the mat at a speed of ${n2(-vf)} m·s⁻¹.`,
      ],
    });
  }

  // ---------- the child, meanwhile ----------
  const meanwhile: string[] = [];
  if (r.childOnMat) {
    meanwhile.push(
      `The child is on the mat when the teddy is let go: the mat pushes the child up (its force is greater than the weight), but nothing holds the teddy up any more.`,
      `On the v–t graph the child's line climbs while the teddy's falls in a straight line with gradient ${aText} m·s⁻².`,
    );
  } else {
    const [touch] = nextChildContact(c, r.t - 1e-9);
    if (touch - r.t < 5e-3) meanwhile.push("The child's feet touch the mat just as the teddy is let go: from that moment the mat pushes the child, but not the teddy.");
    else
      meanwhile.push(
        `Until the child's feet touch the mat at t = ${n2(touch)} s the child has the same velocity and the same acceleration as the teddy, so the teddy stays ${g(pl.hold)} m above the child's feet and their v–t graphs lie on top of each other.`,
      );
    meanwhile.push(p.mat === "springy" ? "On the mat the child is pushed back up, but the teddy carries on falling: they part." : "There the child bounces straight back up, but the teddy carries on falling: they part.");
  }
  steps.push({ head: "The child, meanwhile", lines: meanwhile });

  // ---------- the teddy's bounce ----------
  if (first) {
    const lines: string[] = [];
    if (first.speedOut > 0) {
      const rise = (first.speedOut * first.speedOut) / (2 * G);
      lines.push(
        `It leaves the mat at ${n2(first.speedOut)} m·s⁻¹, ${formatFixed(first.speedOut / first.speedIn, 2)} of the speed it hit it with: the soft teddy squashes, turning kinetic energy into heat and sound.`,
        `v_f² = v_i² + 2aΔx → 0 = (${n2(sg * first.speedOut)})² + 2(${aText})Δx → Δx = ${n2(sg * rise)} m: it bounces ${n2(rise)} m high.`,
        `Each bounce is lower, and it lies still on the mat from t = ${n2(path.restAt)} s.`,
      );
    } else lines.push(`It doesn't bounce: it lies still on the mat from t = ${n2(path.restAt)} s.`);
    steps.push({ head: "The teddy's bounce", lines });
  }
  steps.push(childOnMat(p, pl, sg));
  return steps;
}

/** The child on the mat: how long, how far it sinks, the average acceleration and the mat's greatest force. */
function childOnMat(p: TrampParams, pl: Plan, sg: number): MemoStep {
  const c = pl.cycle;
  const onMat: string[] = [];
  if (p.mat === "springy") {
    const avg = (2 * c.v0) / c.contact;
    const weight = p.childMass * G;
    onMat.push(
      `On the mat for ${n2(c.contact)} s: the child sinks ${n2(c.maxSqueeze)} m and is pushed back up, leaving at the speed it arrived with.`,
      `Δv = v_f − v_i = ${n2(sg * c.v0)} − ${nb(-sg * c.v0)} = ${n2(sg * 2 * c.v0)} m·s⁻¹ in ${n2(c.contact)} s: an average acceleration of ${n2(sg * avg)} m·s⁻² (upwards) while on the mat.`,
      `The mat pushes hardest at the bottom: F = ks = (${formatNumber(MAT_K, 0)})(${n2(c.maxSqueeze)}) = ${formatNumber(c.maxForce, 0)} N, ${formatFixed(c.maxForce / weight, 1)} times the child's weight (${formatNumber(weight, 0)} N).`,
    );
  } else {
    onMat.push(`The bounce is taken as instantaneous: the velocity changes from ${n2(-sg * c.v0)} to ${n2(sg * c.v0)} m·s⁻¹ at once, a vertical line on the v–t graph.`);
  }
  return { head: "The child on the mat", lines: onMat };
}
