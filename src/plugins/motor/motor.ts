// A DC motor: a coil in a magnetic field, fed from a battery through a
// split-ring commutator. The current in the coil's sides feels a force
// (F = BIL on each wire, N wires to a side); the two forces turn the coil; the
// commutator reverses the current every half turn, so the coil keeps turning
// the same way.
//
// Coordinates, as for the AC Generator: B points from the left pole to the
// right one, along +x when N is on the left; the axis is along z, towards the
// viewer at the commutator end; θ is the angle between B and the normal to the
// coil, measured anticlockwise as seen from that end. Side P sits at R·d from
// the axis, with d = (−sin θ, cos θ), and side Q opposite it.
//
// The motor is a real small one (a few thousand rpm), so back emf behaves as it
// does in a real motor; the picture is slowed down (SLOWS: 10 to 250 times) so
// the coil can be seen turning. Times and speeds in the readouts and graphs are
// the real ones.

export interface MotorParams {
  /** The battery's emf, V. */
  voltage: number;
  /** The coil's resistance, Ω. */
  resistance: number;
  /** The battery turned round. */
  reversed: boolean;
  /** Magnetic flux density, T. */
  field: number;
  /** The poles swapped: S on the left, N on the right. */
  swapped: boolean;
  turns: number;
  /** The square coil's side, m: each side in the field is this long, and this far from the other. */
  side: number;
  /** A load on the shaft, N·m, always against the turning. */
  load: number;
  /** Friction in the bearings and brushes, N·m. */
  friction: number;
  /** The coil's own emf (back emf) opposes the battery as it turns. */
  backEmf: boolean;
}

export const DEFAULT_PARAMS: MotorParams = {
  voltage: 6,
  resistance: 2,
  reversed: false,
  field: 0.2,
  swapped: false,
  turns: 50,
  side: 0.05,
  load: 0,
  friction: 0.002,
  backEmf: false,
};

export const LIMITS = {
  voltage: [0, 12],
  resistance: [0.5, 10],
  field: [0, 0.5],
  turns: [1, 100],
  side: [0.02, 0.1],
  load: [0, 0.05],
  friction: [0, 0.01],
} as const;

/** How many times slower than the motor the picture can run: the time scale. */
export const SLOWS = [10, 25, 50, 100, 250] as const;
export const DEFAULT_SLOW = 50;
/** How much of the run is kept to step back through, s (real time). */
export const KEEP = 20;
/** The rotor's moment of inertia, kg·m², and the drag that grows with speed, N·m per rad·s⁻¹. */
export const INERTIA = 4e-6;
export const DRAG = 1.1e-4;
/** The time step of the model, s (real time). */
export const STEP = 2e-5;

const TAU = 2 * Math.PI;

export function area(p: MotorParams): number {
  return p.side * p.side;
}

/** +1 when B points left to right (N on the left). */
export function fieldSign(p: MotorParams): number {
  return p.swapped ? -1 : 1;
}

/**
 * Which way the motor turns: −1 clockwise (θ decreasing) as seen from the
 * commutator end, +1 anticlockwise. Clockwise as first set up; reversing the
 * battery or swapping the poles turns it round, doing both doesn't.
 */
export function direction(p: MotorParams): number {
  return -(p.reversed ? -1 : 1) * fieldSign(p);
}

/**
 * The turning effect per ampere at this angle, N·m·A⁻¹, signed (anticlockwise
 * positive): torque = k·I. It is NBA|sin θ|: the commutator keeps its sign the
 * same, and it is zero when the coil's plane is perpendicular to the field.
 * The same k gives the back emf, k·ω.
 */
export function torquePerAmp(p: MotorParams, theta: number): number {
  return direction(p) * p.turns * p.field * area(p) * Math.abs(Math.sin(theta));
}

/** The back emf, V: k·ω, positive when it opposes the battery. Zero when switched off. */
export function backEmf(p: MotorParams, theta: number, omega: number): number {
  return p.backEmf ? torquePerAmp(p, theta) * omega : 0;
}

/** The current the battery drives, A (positive: the way the battery pushes it). */
export function current(p: MotorParams, theta: number, omega: number, on: boolean): number {
  if (!on || p.resistance <= 0) return 0;
  return (p.voltage - backEmf(p, theta, omega)) / p.resistance;
}

/** The force on one side of the coil, N: F = NBIL (its size). */
export function sideForce(p: MotorParams, i: number): number {
  return p.turns * p.field * Math.abs(i) * p.side;
}

/** The torque from the forces on the coil, N·m (anticlockwise positive). */
export function motorTorque(p: MotorParams, theta: number, i: number): number {
  return torquePerAmp(p, theta) * i;
}

/**
 * The current along side P, +1 towards the viewer (⊙) or −1 away (⊗), or 0.
 * It is set by the battery and the commutator, not by the field: the
 * commutator swaps the connection each time sin θ changes sign.
 */
export function sideCurrent(p: MotorParams, theta: number, i: number): number {
  if (i === 0) return 0;
  const s = Math.sin(theta);
  if (s === 0) return 0;
  return Math.sign(i) * (p.reversed ? -1 : 1) * Math.sign(s);
}

/** The force on side P, along +y (up) or −y: current along z × B along x. Side Q's is the opposite. */
export function forceOnP(p: MotorParams, theta: number, i: number): number {
  return sideCurrent(p, theta, i) * fieldSign(p) * sideForce(p, i);
}

export interface MotorState {
  /** Real time, s. */
  t: number;
  theta: number;
  /** rad·s⁻¹, anticlockwise positive. */
  omega: number;
}

/** The coil starts with its plane along the field (θ = 90°), where the torque is largest. */
export function startState(): MotorState {
  return { t: 0, theta: Math.PI / 2, omega: 0 };
}

/**
 * One step of dt (real) seconds: J dω/dt = torque − load − friction − drag·ω, the load and friction holding it still if
 * they can. The back emf and the drag grow with the speed, so they are taken at the end of the step: taken at its start,
 * a strong motor's would overshoot, and by more at every step.
 */
export function step(p: MotorParams, s: MotorState, on: boolean, dt = STEP): MotorState {
  const i = current(p, s.theta, s.omega, on);
  const tm = motorTorque(p, s.theta, i);
  const hold = p.load + p.friction;
  let omega: number;
  if (s.omega === 0 && Math.abs(tm) <= hold) {
    omega = 0;
  } else {
    const dir = s.omega !== 0 ? Math.sign(s.omega) : Math.sign(tm);
    const push = motorTorque(p, s.theta, current(p, s.theta, 0, on)) - dir * hold;
    // What the back emf takes off the torque for each rad·s⁻¹: k²/R.
    const brake = p.backEmf && on && p.resistance > 0 ? torquePerAmp(p, s.theta) ** 2 / p.resistance : 0;
    const h = dt / INERTIA;
    omega = (s.omega + h * push) / (1 + h * (brake + DRAG));
    // Load and friction can stop it, but not turn it back.
    if (Math.sign(omega) !== dir && Math.abs(tm) <= hold) omega = 0;
  }
  return { t: s.t + dt, theta: s.theta + omega * dt, omega };
}

/** The motor at one moment of its run: for the graphs, and to step back to. */
export interface Sample {
  t: number;
  theta: number;
  omega: number;
  rpm: number;
  current: number;
  torque: number;
}

/** The motor as it is in state s, as a sample. */
export function sampleOf(p: MotorParams, s: MotorState, on: boolean): Sample {
  const i = current(p, s.theta, s.omega, on);
  return { t: s.t, theta: s.theta, omega: s.omega, rpm: rpm(s.omega), current: i, torque: clockwise(motorTorque(p, s.theta, i)) };
}

/** The first sample at or after time t in a run's samples (in time order), or their length if none. */
export function sampleIndex(samples: Sample[], t: number): number {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t < t - 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The motor at time t, from a run's samples (in time order): between two
 * samples, the angle and the speed in proportion. Null outside the samples.
 */
export function stateAt(samples: Sample[], t: number): MotorState | null {
  if (!samples.length || t < samples[0].t - 1e-9 || t > samples[samples.length - 1].t + 1e-9) return null;
  const k = sampleIndex(samples, t);
  const b = samples[Math.min(k, samples.length - 1)];
  const a = samples[Math.max(0, k - 1)];
  if (b.t - a.t < 1e-12 || Math.abs(b.t - t) < 1e-12) return { t, theta: b.theta, omega: b.omega };
  const f = (t - a.t) / (b.t - a.t);
  return { t, theta: a.theta + (b.theta - a.theta) * f, omega: a.omega + (b.omega - a.omega) * f };
}

/** Run the motor on for dt (real) seconds, returning a sample about every `every` seconds for the graphs. */
export function run(p: MotorParams, s: MotorState, on: boolean, dt: number, every = 5e-4): { state: MotorState; samples: Sample[] } {
  const n = Math.max(1, Math.round(dt / STEP));
  const samples: Sample[] = [];
  let st = s;
  let next = Math.floor(s.t / every) * every + every;
  for (let k = 0; k < n; k++) {
    st = step(p, st, on, dt / n);
    if (st.t >= next) {
      next += every;
      samples.push(sampleOf(p, st, on));
    }
  }
  return { state: st, samples };
}

/** rad·s⁻¹ to revolutions a minute, clockwise positive as the papers turn it. */
export function rpm(omega: number): number {
  return (-omega * 60) / TAU;
}

/** A torque or turning sense counted clockwise positive (as seen from the commutator end). */
export function clockwise(v: number): number {
  return -v;
}

export function wrap(a: number): number {
  return ((a % TAU) + TAU) % TAU;
}

/**
 * The angle turned from the start, where the coil's plane lies along the field,
 * clockwise, 0–360°: 0° and 180° with the plane along the field (largest
 * torque), 90° and 270° with it perpendicular (no torque: the commutator swaps
 * over there).
 */
export function turnedDeg(theta: number): number {
  return (wrap(Math.PI / 2 - theta) * 180) / Math.PI;
}

/** θ for an angle turned, the other way round. */
export function thetaAt(turned: number): number {
  return Math.PI / 2 - (turned * Math.PI) / 180;
}

/** The torque (clockwise positive) at an angle turned, for the current I: with the split ring, and as it would be with slip rings. */
export function torqueCurve(p: MotorParams, turned: number, i: number): { split: number; slip: number } {
  const theta = thetaAt(turned);
  const split = clockwise(motorTorque(p, theta, i));
  // With slip rings the current in each side never swaps, so the torque follows sin θ and reverses each half turn.
  const slip = clockwise(direction(p) * p.turns * p.field * area(p) * Math.sin(theta) * i);
  return { split, slip };
}

export type Position = "parallel" | "perpendicular" | "between";

/** Where the coil's plane is relative to the field (within 4°). */
export function position(theta: number): Position {
  const d = turnedDeg(theta) % 180;
  if (d < 4 || d > 176) return "parallel";
  if (Math.abs(d - 90) < 4) return "perpendicular";
  return "between";
}

/** A number for the working, with a decimal comma: at most `dp` decimals, trailing zeros trimmed. */
export function fmt(n: number, dp = 3): string {
  if (!Number.isFinite(n)) return "—";
  const r = Number(n.toFixed(dp));
  return String(Object.is(r, -0) ? 0 : r).replace(".", ",").replace("-", "−");
}

export interface MemoStep {
  head: string;
  lines: string[];
}

/** True when the turning arrow and the working say clockwise, for the current i. */
export function turnsClockwise(p: MotorParams, omega: number, i: number): boolean {
  // A spinning coil: the way it is going, which after reversing isn't yet the way the forces turn it.
  return omega !== 0 ? omega < 0 : direction(p) * Math.sign(i) < 0;
}

/** The words under the picture: what the current and the forces are doing to the coil just now. */
export function motorNow(p: MotorParams, theta: number, omega: number, on: boolean, paused: boolean): string {
  const i = current(p, theta, omega, on);
  const dirWord = direction(p) < 0 ? "clockwise" : "anticlockwise";
  const sc = sideCurrent(p, theta, i);
  const fP = forceOnP(p, theta, i);
  let now: string;
  if (!on && omega === 0) now = "The switch is open: no current flows, so there is no force on the coil. Close the switch to start the motor.";
  else if (!on) now = "The switch is open: no current, no force. The coil runs on and slows down as friction stops it.";
  else if (p.voltage === 0 && i === 0) now = "The battery gives 0 V: no current flows, so there is no force on the coil. Raise the voltage.";
  else if (p.field === 0) now = "There is no magnetic field, so there is no force on the coil, however big the current. Raise the field.";
  else if (i < 0 && motorTorque(p, theta, i) * omega < 0) {
    // Its back emf is more than the battery gives (the voltage was lowered): the forces brake it.
    now =
      p.voltage === 0
        ? "The battery gives 0 V, but the turning coil's back emf still drives a current: the forces it makes slow the coil down."
        : "The coil turns so fast that its back emf is bigger than the battery's voltage: the current flows the other way, and the forces slow the coil down.";
  } else if (omega === 0 && position(theta) === "perpendicular" && Math.abs(motorTorque(p, theta, i)) <= p.load + p.friction)
    now = "The coil's plane is perpendicular to the field: the forces on P and Q line up through the axis and can't turn it (the dead spot). Start again puts it back along the field.";
  else if (omega === 0 && Math.abs(motorTorque(p, theta, i)) <= p.load + p.friction) now = "The load and friction are bigger than the turning effect: the motor stalls. Lower the load or raise the voltage.";
  else if (omega === 0) now = `The switch is closed and the current flows: the forces are about to turn the coil.${paused ? " Carry on to see it start." : ""}`;
  else if (Math.sign(omega) !== direction(p) && i > 0) {
    // Reversed while it spins. It can only start the other way if the turning effect, at its largest, beats load and friction.
    const restarts = Math.abs(motorTorque(p, Math.PI / 2, current(p, Math.PI / 2, 0, on))) > p.load + p.friction;
    now = `The current in side P is ${sc > 0 ? "out of" : "into"} the page, so the forces now turn the coil ${dirWord}, but it is still turning ${omega < 0 ? "clockwise" : "anticlockwise"}: it slows down ${restarts ? "first, then turns the other way" : "and stops, as the load and friction are bigger than the turning effect"}.`;
  } else {
    now = `The current in side P is ${sc > 0 ? "out of" : "into"} the page, so the force on P is ${fP > 0 ? "up" : "down"} and on Q ${fP > 0 ? "down" : "up"}: the coil turns ${dirWord}. Each half turn the split ring reverses the current, so it keeps turning the same way.`;
    if (p.backEmf) now += " As it speeds up, the turning coil induces a back emf that opposes the battery, so the current falls.";
  }
  return now;
}

/** Which way the coil turns, or why it doesn't, for the current i and the size of the turning effect. */
function directionLines(p: MotorParams, omega: number, i: number, torque: number): string[] {
  const way = `${turnsClockwise(p, omega, 1) ? "clockwise" : "anticlockwise"}, seen from the commutator end.`;
  if (i === 0 || p.field === 0) {
    const why = `There is no ${p.field === 0 ? "magnetic field" : "current"}, so there is no force on the coil`;
    return [omega === 0 ? `${why}: it doesn't turn.` : `${why}. It is still turning ${way}`];
  }
  const forces = "The forces on the two sides are equal and opposite (the currents in them are opposite)";
  if (omega === 0 && torque <= p.load + p.friction) return [`${forces}, but their turning effect isn't bigger than the load and friction: the coil doesn't turn.`];
  return [`${forces}, so they turn the coil.`, `It turns ${way}`];
}

/** The working, memo style, for the motor as it is at θ, ω. */
export function memo(p: MotorParams, theta: number, omega: number, on: boolean): MemoStep[] {
  const i = current(p, theta, omega, on);
  const eb = backEmf(p, theta, omega);
  const f = sideForce(p, i);
  const turned = turnedDeg(theta);
  const lever = p.side * Math.abs(Math.cos((turned * Math.PI) / 180));
  const tq = Math.abs(motorTorque(p, theta, i));
  const steps: MemoStep[] = [];
  if (!on) return [{ head: "Switch off", lines: ["No current flows, so there is no force on the coil."] }];
  steps.push({
    head: "Current",
    lines: p.backEmf
      ? [`I = (V − ε) / R`, `= (${fmt(p.voltage)} − ${fmt(eb, 2).startsWith("−") ? `(${fmt(eb, 2)})` : fmt(eb, 2)}) / ${fmt(p.resistance)}`, `= ${fmt(i, 2)} A`, `ε is the back emf the turning coil induces; it opposes the battery.`]
      : [`I = V / R`, `= ${fmt(p.voltage)} / ${fmt(p.resistance)}`, `= ${fmt(i, 2)} A`],
  });
  steps.push({
    head: "Force on each side",
    lines: [`F = NBIL`, `= ${fmt(p.turns)} × ${fmt(p.field)} × ${fmt(Math.abs(i), 2)} × ${fmt(p.side)}`, `= ${fmt(f, 3)} N`, `(BIL on each wire; N wires along each side)`],
  });
  steps.push({
    head: "Direction",
    lines: directionLines(p, omega, i, tq),
  });
  steps.push({
    head: "Turning effect",
    lines: [
      `The forces' lines are ${fmt(lever * 100, 2)} cm apart at ${fmt(turned, 0)}° (the side × cos of the angle turned).`,
      `torque = F × ${fmt(lever, 4)} = ${fmt(tq, 4)} N·m`,
      position(theta) === "perpendicular" ? (fmt(tq, 4) === "0" ? "The plane is perpendicular to the field: the forces line up and there is no turning effect." : "The plane is almost perpendicular to the field: the forces nearly line up, so the turning effect is small.") : "Largest when the plane lies along the field; zero when it is perpendicular.",
    ],
  });
  steps.push({
    head: "Split ring",
    lines: ["Each time the plane passes perpendicular to the field, the split ring reverses the current in the coil, so the forces swap and keep turning it the same way."],
  });
  return steps;
}
